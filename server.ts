import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { smtpConfigured, baseUrl, sendMail, verificationEmail, resetEmail } from "./email";
import {
  ZODIAC_SIGNS,
  ZodiacsError,
  getSignHoroscope,
  getSkyNow,
  getPersonalDay,
  getNatalChart,
  resolveBirthplace,
  type BirthInput,
} from "./zodiacs";
import { smsConfigured, normalizePhone, sendSms, generateSmsCode } from "./sms";
import { computeDueReminders, type ReminderSettings } from "./src/lib/reminders";
import { answerLocalSnoopster, type LocalSnoopsterContext } from "./src/lib/localSnoopster";
import {
  worldCatalog,
  sanitizeWallPost,
  sanitizeDmMessage,
  defaultWorldSync,
  type WorldSyncRecord,
} from "./src/lib/worldContract";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "1mb" }));
// 1mb (raised from the 100kb default, Nov 27, 2026): profile + buddy
// pictures travel inside the user record as dataURLs, and a 512px buddy
// photo alone can exceed 100kb — the old limit silently 413'd the sync,
// which is how a buddy photo could live only on the phone and vanish.

// CORS: the Capacitor webview (capacitor://localhost) and any static hosting
// are cross-origin to this server. Auth uses Bearer tokens (not cookies), so
// a wildcard origin is safe here.
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-AI-Consent");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ================= DATA MODEL (v2: multi-user) =================
// Every personal collection is namespaced per user inside `users[userId]`.
// `contentPacks` and `qrTokens` stay global (packs are shared, QR tokens are
// single-use across the whole prototype). Sessions are server-side records.

const DATA_FILE = process.env.DATA_FILE || path.join(process.cwd(), "khaos_os_data.json");

interface AccountUser {
  id: string;
  username: string;      // display form — required for EVERY account, every signup method
  usernameKey: string;   // lowercase, uniqueness-checked
  passwordHash: string;  // "scrypt$N$r$p$salt$hash" — empty means locked, can never log in
  /** scrypt hash of "recovery:<CODE>" — the plaintext code is NEVER stored. Empty = no recovery available. */
  recoveryHash: string;
  /** Email auth / OAuth linking. */
  email?: string;
  emailVerified?: boolean;
  /** Phone auth (E.164) + verification. Powers phone login recovery and friend discovery. */
  phone?: string;
  phoneVerified?: boolean;
  /** Date of birth ("YYYY-MM-DD") — collected at signup, server-verified 18+.
      Sensitive personal data: NEVER returned in any API response, NEVER logged. */
  dob?: string;
  googleId?: string;
  facebookId?: string;
  /** ISO timestamps of username changes — 3 lifetime max. */
  usernameHistory?: string[];
  created_at: string;
}

interface EmailTokenRecord {
  accountId: string;
  kind: "verify" | "reset";
  email: string;
  expires_at: string;
}

interface PhoneCodeRecord {
  accountId: string;
  kind: "verify" | "reset";
  phone: string;
  /** scrypt hash of the 6-digit code — the plaintext is never stored. */
  codeHash: string;
  expires_at: string;
  attempts: number;
}

interface SessionRecord {
  userId: string;
  created_at: string;
  expires_at: string;
}

interface UserData {
  user: any;
  dailyEntries: Record<string, any>;
  personalitySnapshots: any[];
  goals: any[];
  antiGoals: any[];
  flightDebriefs: Record<string, any>;
  moneyMaps: Record<string, any>;
  khaosPoints: any[];
  flightCrew: any[];
  /** pack/product id -> grant record. expires_at null = lifetime (pre-expiry QR grants). */
  userEntitlements: Record<string, { unlocked_at: string; expires_at: string | null }>;
  /**
   * Ask Snoopster conversation history — per-user, stored in this server-side
   * data file only. Locked: users never touch the file, and the ONLY way
   * to delete it is DELETE /api/snoopster/history from inside the app.
   */
  snoopsterHistory?: SnoopsterTurn[];
}

/** One Ask Snoopster turn: what the user said + what the local engine answered. */
interface SnoopsterTurn {
  at: string;
  user: string;
  snoopster: string;
}

/** Turns kept per user in the data file (pruned oldest-first on save). */
const SNOOPSTER_HISTORY_MAX_STORED = 100;
/** Turns passed to the engine as context on each new message. */
const SNOOPSTER_CONTEXT_TURNS = 20;

/** Validate + cap stored Snoopster history; bad or missing data becomes []. */
function sanitizeSnoopsterHistory(input: any): SnoopsterTurn[] {
  if (!Array.isArray(input)) return [];
  const out: SnoopsterTurn[] = [];
  for (const t of input) {
    // Accept the current `snoopster` field and the pre-rename `mei` field.
    const reply = t && typeof t === "object"
      ? (typeof t.snoopster === "string" ? t.snoopster : typeof t.mei === "string" ? t.mei : null)
      : null;
    if (t && typeof t === "object" && typeof t.user === "string" && reply !== null) {
      out.push({
        at: typeof t.at === "string" ? t.at : new Date().toISOString(),
        user: t.user.slice(0, 4000),
        snoopster: reply.slice(0, 4000),
      });
    }
  }
  return out.slice(-SNOOPSTER_HISTORY_MAX_STORED);
}

interface ExpansionProduct {
  product_id: string;
  title: string;
  blurb: string;
  price: number;
  days: number;
  kind: "theme" | "holiday" | "zodiac" | "wedding" | "intent";
  link_url?: string;
  link_label?: string;
}

const ZODIAC_SIGNS = [
  "aries", "taurus", "gemini", "cancer", "leo", "virgo",
  "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces",
];

const EXPANSION_PRODUCTS: ExpansionProduct[] = [
  {
    product_id: "monthly-theme",
    title: "Monthly Khaos Theme",
    blurb: "A fresh khaos theme every month. New prompts, new energy.",
    // Monthly digital add-ons are $1 before taxes/fees (Amber, 2026-10-29).
    // Yearly Zodiac ($5) and Wedding ($10) are NOT in this $1 scope.
    price: 1,
    days: 30,
    kind: "theme",
  },
  {
    product_id: "holiday-special",
    title: "Holiday Special",
    blurb: "Seasonal spreads and rituals for the current holiday.",
    price: 1,
    days: 30,
    kind: "holiday",
  },
  {
    // Intent viewer add-on (staged, 2026-11-01): $1/month before taxes/fees.
    // It must show ONLY another person's intent/action alignment % — never
    // the full assessment. There is NO endpoint for it yet, and no
    // owner-consent bypass: owner consent is still undecided, so this
    // product is listed for pricing only and must stay gated until that
    // decision is made. Do not grant or render it from this entry alone.
    product_id: "intent-viewer",
    title: "Intent Viewer",
    blurb: "See another person's intent/action alignment % only — never their full assessment. Owner consent still required and undecided.",
    price: 1,
    days: 30,
    kind: "intent",
  },
  ...ZODIAC_SIGNS.map((sign) => ({
    product_id: `zodiac-${sign}`,
    title: `${sign.charAt(0).toUpperCase() + sign.slice(1)} Expansion`,
    blurb: `A full year of ${sign.charAt(0).toUpperCase() + sign.slice(1)}-flavored prompts and spreads.`,
    price: 5,
    days: 365,
    kind: "zodiac" as const,
  })),
  {
    product_id: "wedding",
    title: "Wedding Expansion",
    blurb: "The full 365-day Becoming an Off*Script Bride arc, in-app. Includes the Wedding Party HQ connector — shareable HQ pages for all 7 wedding-party roles.",
    price: 10,
    days: 365,
    kind: "wedding" as const,
    link_url: "https://muse.ai/s/maid-of-honor-duties-xmz6awpxfxbkwi",
    link_label: "Open Wedding Party HQ",
  },
];

/** True when the user holds a live (unexpired) entitlement for a pack/product. */
function entitlementActive(
  ud: { userEntitlements?: Record<string, { expires_at: string | null }> },
  packId: string,
): boolean {
  const e = ud.userEntitlements?.[packId];
  if (!e) return false;
  if (!e.expires_at) return true; // lifetime (pre-expiry QR grants)
  return Date.parse(e.expires_at) > Date.now();
}

interface WallReply {
  id: string;
  userId: string;
  username: string;
  text: string;
  created_at: string;
}

interface WallPost {
  id: string;
  userId: string;
  username: string;
  text: string;
  created_at: string;
  replies: WallReply[];
  reactions: Record<string, string[]>;
  pinned: boolean;
  pinned_at: string | null;
}

interface AppNotification {
  id: string;
  userId: string;
  actorId: string;
  kind: "reply" | "reaction" | "dm" | "room" | "friend_request";
  text: string;
  refId: string | null;
  created_at: string;
  read: boolean;
}

interface DmMessage {
  id: string;
  fromId: string;
  fromUsername: string;
  toId: string;
  toUsername: string;
  text: string;
  created_at: string;
}

interface Room {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  created_at: string;
}

interface RoomMessage {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  text: string;
  created_at: string;
}

/** A mutual friend connection. Stored as two rows (a→b and b→a) so
 *  "list my friends" is a single filter. IDs only — usernames resolve
 *  from accounts at read time, so renames never go stale. */
interface Friendship {
  userId: string;
  friendId: string;
  created_at: string;
}

/** A pending friend request. Status moves pending → accepted | declined.
 *  fromUsername is denormalized (like wall/DM copies) so the pending list
 *  renders without a join; the username-change handler keeps it in sync. */
interface FriendRequest {
  id: string;
  fromId: string;
  fromUsername: string;
  toId: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
}

interface DataStore {
  version: 2;
  accounts: AccountUser[];
  sessions: Record<string, SessionRecord>;
  users: Record<string, UserData>;
  contentPacks: Record<string, any>;
  qrTokens: Record<string, any>;
  /** Shared community wall — visible to every registered user on this instance. */
  wallPosts: WallPost[];
  /** One-to-one direct messages across all users. */
  dmMessages: DmMessage[];
  /** Read watermarks: userId -> partnerId -> ISO timestamp. */
  dmRead: Record<string, Record<string, string>>;
  /** Email verification / password-reset tokens, keyed by sha256(token). */
  emailTokens: Record<string, EmailTokenRecord>;
  /** Phone verification / SMS recovery codes, keyed by sha256(phone + kind). */
  phoneCodes: Record<string, PhoneCodeRecord>;
  /** scrypt hash of the developer-mode password (empty = not set). */
  devPasswordHash?: string;
  /** In-app notifications, newest last. */
  notifications: AppNotification[];
  /** Group rooms (channels). */
  rooms: Room[];
  /** Room messages across all rooms. */
  roomMessages: RoomMessage[];
  /** Mutual friend connections (two rows per friendship, one each way). */
  friendships: Friendship[];
  /** Friend requests, pending + decided. */
  friendRequests: FriendRequest[];
  /** Community FAQ board — users ask, admins answer. */
  faqQuestions: FaqQuestion[];
  /** Field presence: userId -> last region heartbeat (region-level only, never coordinates). */
  fieldPresence: Record<string, FieldPresence>;
  /** Active Field game sessions: userId -> session. While active, nearby players are hidden. */
  fieldGames: Record<string, FieldGameSession>;
  /**
   * World-link opt-in, per user (staged 2026-11-01, NOT live).
   * Presence here never means a sync is running: sync is off by default,
   * opt-in per user, reversible, and Wall-only. DMs are never in this map
   * and are never synced. See src/lib/worldContract.ts.
   */
  worldSync?: Record<string, WorldSyncRecord>;
}

interface FieldPresence {
  userId: string;
  regionId: string;
  /** ms timestamp of last heartbeat */
  at: number;
  visible: boolean;
}

interface FieldGameSession {
  userId: string;
  gameId: string;
  kind: string;
  startedAt: number;
}

interface FaqQuestion {
  id: string;
  question: string;
  asker_id: string;
  asker_name: string;
  answer: string | null;
  answered_by: string | null;
  created_at: string;
  answered_at: string | null;
}

const defaultContentPacks: Record<string, any> = {
  planner_2027_core: {
    pack_id: "planner_2027_core",
    title: "Off*Script 2027 Core Planner",
    assets_url: "/packs/planner-2027-core"
  }
};

const defaultQrTokens: Record<string, any> = {
  "PACK-DEMO-2027": {
    token_id: "PACK-DEMO-2027",
    pack_id: "planner_2027_core",
    is_redeemed: false,
    redeemed_by_user_id: null,
    redeemed_at: null
  }
};

function freshUserData(userId: string, username: string): UserData {
  const now = new Date().toISOString();
  return {
    user: {
      id: userId,
      khaos_name: username,
      word_of_the_year: "UNTAMED",
      slogan: "Boredom=Death",
      khaos_mantra: "",
      what_done_pretending: "",
      what_ready_to_admit: "",
      relationship_with_khaos: "",
      permission_granted: "",
      birthday: "",
      birth_time: "",
      birthplace: "",
      horoscope_tone: "nice",
      onboarding_seen: false,
      reminder_daily_enabled: false,
      reminder_daily_time: "20:00",
      reminder_weekly_enabled: false,
      reminder_weekly_day: 0,
      reminder_weekly_time: "18:00",
      created_at: now,
      core_values: {
        autonomy: 5, honesty: 5, creativity: 5, presence: 5,
        resilience: 5, playfulness: 5, rest: 5, discipline: 5
      }
    },
    dailyEntries: {},
    personalitySnapshots: [],
    goals: [],
    antiGoals: [],
    flightDebriefs: {},
    moneyMaps: {},
    khaosPoints: [],
    flightCrew: [],
    userEntitlements: {},
    snoopsterHistory: []
  };
}

// Make sure an imported/restored namespace has every collection present.
function normalizeUserData(input: any): UserData {
  const d = input && typeof input === "object" ? input : {};
  let entitlements: Record<string, { unlocked_at: string; expires_at: string | null }> = {};
  if (Array.isArray(d.userEntitlements)) {
    // Migrate the old string[] shape: lifetime grants (pre-expiry QR packs).
    for (const x of d.userEntitlements) {
      if (typeof x === "string") entitlements[x] = { unlocked_at: "", expires_at: null };
    }
  } else if (d.userEntitlements && typeof d.userEntitlements === "object") {
    for (const [k, v] of Object.entries<any>(d.userEntitlements)) {
      if (v && typeof v === "object" && typeof v.unlocked_at === "string") {
        entitlements[k] = { unlocked_at: v.unlocked_at, expires_at: typeof v.expires_at === "string" ? v.expires_at : null };
      } else if (typeof v === "string") {
        // Tolerate the pre-accounts backup shape (map of userId -> packIds).
        entitlements[v] = { unlocked_at: "", expires_at: null };
      }
    }
  }
  const userObj = d.user && typeof d.user === "object" ? d.user : freshUserData("unknown", "operator").user;
  // Migrate the chaos -> khaos rename for stored profiles.
  if (!userObj.khaos_name && typeof userObj.chaos_name === "string") userObj.khaos_name = userObj.chaos_name;
  const khaosPoints = Array.isArray(d.khaosPoints) ? d.khaosPoints : (Array.isArray(d.chaosPoints) ? d.chaosPoints : []);
  return {
    user: userObj,
    dailyEntries: d.dailyEntries && typeof d.dailyEntries === "object" ? d.dailyEntries : {},
    personalitySnapshots: Array.isArray(d.personalitySnapshots) ? d.personalitySnapshots : [],
    goals: Array.isArray(d.goals) ? d.goals : [],
    antiGoals: Array.isArray(d.antiGoals) ? d.antiGoals : [],
    flightDebriefs: d.flightDebriefs && typeof d.flightDebriefs === "object" ? d.flightDebriefs : {},
    moneyMaps: d.moneyMaps && typeof d.moneyMaps === "object" ? d.moneyMaps : {},
    khaosPoints,
    flightCrew: Array.isArray(d.flightCrew) ? d.flightCrew : [],
    userEntitlements: entitlements,
    snoopsterHistory: sanitizeSnoopsterHistory(d.snoopsterHistory ?? d.meiHistory)
  };
}

function freshStore(): DataStore {
  return {
    version: 2,
    accounts: [],
    sessions: {},
    users: {},
    contentPacks: JSON.parse(JSON.stringify(defaultContentPacks)),
    qrTokens: JSON.parse(JSON.stringify(defaultQrTokens)),
    wallPosts: [],
    fieldPresence: {},
    fieldGames: {},
    worldSync: {},
    dmMessages: [],
    dmRead: {},
    emailTokens: {},
    phoneCodes: {},
    notifications: [],
    rooms: [],
    roomMessages: [],
    friendships: [],
    friendRequests: [],
    faqQuestions: []
  };
}

// Pre-accounts prototype data is archived — never destroyed, never handed to a
// new account. It lives under the locked "legacy" user, which has no password
// hash and can never log in.
function migrateLegacyFile(old: any): DataStore {
  const now = new Date().toISOString();
  const legacyUserData = normalizeUserData(old);
  if (old && old.userEntitlements && typeof old.userEntitlements === "object" && !Array.isArray(old.userEntitlements)) {
    const oldUserId = old.user?.id;
    const packs = (old.userEntitlements[oldUserId] || []) as string[];
    for (const x of packs.filter((x) => typeof x === "string")) {
      legacyUserData.userEntitlements[x] = { unlocked_at: "", expires_at: null };
    }
  }
  const store = freshStore();
  store.accounts.push({
    id: "legacy",
    username: "legacy",
    usernameKey: "legacy",
    passwordHash: "",
    recoveryHash: "",
    created_at: now
  });
  store.users["legacy"] = legacyUserData;
  if (old && typeof old === "object") {
    if (old.contentPacks && typeof old.contentPacks === "object") store.contentPacks = old.contentPacks;
    if (old.qrTokens && typeof old.qrTokens === "object") store.qrTokens = old.qrTokens;
  }
  return store;
}

function loadData(): DataStore {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
      if (parsed && parsed.version === 2 && parsed.users && parsed.accounts) {
        const store = parsed as DataStore;
        if (!store.sessions) store.sessions = {};
        if (!store.contentPacks) store.contentPacks = JSON.parse(JSON.stringify(defaultContentPacks));
        if (!store.qrTokens) store.qrTokens = JSON.parse(JSON.stringify(defaultQrTokens));
        if (!Array.isArray(store.wallPosts)) store.wallPosts = [];
        if (!Array.isArray(store.dmMessages)) store.dmMessages = [];
        if (!store.dmRead || typeof store.dmRead !== "object") store.dmRead = {};
        if (!store.emailTokens || typeof store.emailTokens !== "object") store.emailTokens = {};
        if (!store.phoneCodes || typeof store.phoneCodes !== "object") store.phoneCodes = {};
        if (!Array.isArray(store.notifications)) store.notifications = [];
        if (!Array.isArray(store.rooms)) store.rooms = [];
        if (!Array.isArray(store.roomMessages)) store.roomMessages = [];
        if (!Array.isArray((store as any).friendships)) (store as any).friendships = [];
        if (!Array.isArray((store as any).friendRequests)) (store as any).friendRequests = [];
        if (!Array.isArray(store.faqQuestions)) store.faqQuestions = [];
        if (!store.fieldPresence || typeof store.fieldPresence !== "object") store.fieldPresence = {};
        if (!store.fieldGames || typeof store.fieldGames !== "object") store.fieldGames = {};
        if (!store.worldSync || typeof store.worldSync !== "object") store.worldSync = {};
        for (const id of Object.keys(store.users)) {
          const u = (store.users as any)[id];
          if (u && typeof u === "object") {
            u.snoopsterHistory = sanitizeSnoopsterHistory(u.snoopsterHistory ?? u.meiHistory);
            delete u.meiHistory;
          }
        }
        for (const a of store.accounts) if (typeof a.recoveryHash !== "string") a.recoveryHash = "";
        return store;
      }
      if (parsed && typeof parsed === "object") {
        console.log("Migrating pre-accounts data file to per-user store (archived under locked 'legacy' user).");
        const migrated = migrateLegacyFile(parsed);
        saveData(migrated);
        return migrated;
      }
    }
  } catch (e) {
    console.error("Error reading data file, starting fresh", e);
  }
  return freshStore();
}

function saveData(data: DataStore) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (e) {
    console.error("Error saving data file", e);
  }
}

let db = loadData();

// Snoopster in DMs (Amber, Nov 28, 2026): a bot account so users can DM him.
// Not a login — no password hash, nobody can sign in as him. Created at boot
// if absent; excluded from directory search (he shows up as a pinned thread
// in the Inbox instead).
function ensureSnoopsterAccount(): void {
  if (!db.accounts.some((a) => a.id === "snoopster")) {
    db.accounts.push({
      id: "snoopster",
      username: "Snoopster",
      usernameKey: "snoopster",
      passwordHash: "",
      recoveryHash: "",
      created_at: new Date().toISOString(),
    });
    saveData(db);
  }
}
ensureSnoopsterAccount();

// ================= AUTH =================

const SCRYPT_N = 16384, SCRYPT_R = 8, SCRYPT_P = 1;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 }).toString("hex");
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  try {
    if (!stored) return false;
    const parts = stored.split("$");
    if (parts[0] !== "scrypt" || parts.length !== 6) return false;
    const n = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
    const salt = parts[4], expected = parts[5];
    if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expected) return false;
    const derived = crypto.scryptSync(password, salt, 64, { N: n, r: r, p: p, maxmem: 64 * 1024 * 1024 }).toString("hex");
    const a = Buffer.from(derived, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// ---------- Password recovery via one-time-shown recovery codes ----------
// No email in this system, so: at registration the server mints a code
// (4 groups of 4 unambiguous chars), stores ONLY its scrypt hash, and shows
// the plaintext exactly once. Recovery rotates the code every time it is used.

const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

function generateRecoveryCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let grp = "";
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) grp += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    groups.push(grp);
  }
  return groups.join("-");
}

function normalizeRecoveryCode(code: string): string {
  return String(code || "").trim().toUpperCase().replace(/\s+/g, "");
}

function hashRecoveryCode(code: string): string {
  return hashPassword(`recovery:${normalizeRecoveryCode(code)}`);
}

function verifyRecoveryCode(code: string, stored: string): boolean {
  if (!stored) return false;
  return verifyPassword(`recovery:${normalizeRecoveryCode(code)}`, stored);
}

// Blunt-force throttle: 10 recovery attempts per email per 15 minutes.
const recoveryAttempts = new Map<string, { count: number; windowStart: number }>();
function recoveryAllowed(emailKey: string): boolean {
  const now = Date.now();
  const rec = recoveryAttempts.get(emailKey);
  if (!rec || now - rec.windowStart > 15 * 60 * 1000) {
    recoveryAttempts.set(emailKey, { count: 1, windowStart: now });
    return true;
  }
  if (rec.count >= 10) return false;
  rec.count += 1;
  return true;
}

// ---------- Usernames: required for every account, every signup method ----------
function usernameTaken(key: string, exceptId?: string): boolean {
  return db.accounts.some((a) => a.usernameKey === key && a.id !== exceptId);
}

/** Friendly alternatives when a name is taken — all guaranteed available. */
function suggestUsernames(base: string, exceptId?: string): string[] {
  const clean = base.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 18) || "khaos";
  const candidates = [
    `${clean}_${crypto.randomBytes(2).toString("hex")}`,
    `${clean}-2027`,
    `the_real_${clean}`.slice(0, 24),
    `${clean}_unhinged`.slice(0, 24),
  ];
  return candidates.filter((c) => validUsername(c) && !usernameTaken(c, exceptId)).slice(0, 3);
}

function usernameError(username: string, exceptId?: string): { error: string; suggestions?: string[] } | null {
  const name = username.trim();
  if (!validUsername(name)) {
    return { error: "Usernames are 3–24 characters: letters, numbers, _ or -. No spaces, no drama." };
  }
  if (usernameTaken(name.toLowerCase(), exceptId)) {
    return { error: `“${name}” is taken. Great minds, etc.`, suggestions: suggestUsernames(name, exceptId) };
  }
  return null;
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString("hex"); // 256-bit
  const now = Date.now();
  db.sessions[token] = {
    userId,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + SESSION_TTL_MS).toISOString()
  };
  saveData(db);
  return token;
}

function getSessionUserId(token: string): string | null {
  const s = db.sessions[token];
  if (!s) return null;
  if (Date.now() > Date.parse(s.expires_at)) {
    delete db.sessions[token];
    saveData(db);
    return null;
  }
  return s.userId;
}

type AuthedRequest = express.Request & { userId: string; ud: UserData };

// Admins can answer/delete FAQ board questions. Comma-separated usernames
// via ADMIN_USERNAMES env (matched case-insensitively).
function isAdminUsername(username: string | undefined): boolean {
  if (!username) return false;
  const raw = process.env.ADMIN_USERNAMES || "";
  return raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(username.toLowerCase());
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  if (!isAdminUsername(acct?.username)) {
    return res.status(403).json({ error: "Admins only." });
  }
  next();
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = String(req.headers.authorization || "");
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    return res.status(401).json({ error: "Login required.", code: "AUTH_REQUIRED" });
  }
  const userId = getSessionUserId(token);
  if (!userId || !db.users[userId]) {
    return res.status(401).json({ error: "Session expired. Please log in again.", code: "SESSION_EXPIRED" });
  }
  (req as AuthedRequest).userId = userId;
  (req as AuthedRequest).ud = db.users[userId];
  // Email verification is NOT a login/use gate (Amber, Nov 27, 2026):
  // accounts can log in and use the API without verifying. Verification
  // emails are still sent at signup and the verify endpoints still work;
  // emailVerified is tracked but no longer blocks anything.
  next();
}

function validUsername(u: string): boolean {
  return /^[A-Za-z0-9_-]{3,24}$/.test(u);
}

// ---------- Public auth routes ----------
// Sign-in takes an email OR a username (2026-10-21 — username sign-in
// re-added, reversing the 2026-10-17 email-only change). The identifier is
// matched against account emails first, then against usernameKey; usernames
// are unique at signup, so they're safe login identifiers. Both
// /api/auth/login and /api/auth/email/login share this handler. Signup is
// unchanged: an email is still required (verification + recovery depend on
// it) and the username is chosen there.
//
// Failed-login throttle, mirroring the recovery-code throttle above: max 10
// FAILED attempts per (identifier + IP) per 15 minutes, then 429. Successful
// logins never count, and a success clears the identifier's failure record.
const loginAttempts = new Map<string, { count: number; windowStart: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

function loginThrottleKey(identifier: string, req: any): string {
  const ip = String(req.ip || req.socket?.remoteAddress || "");
  return `${identifier}|${ip}`;
}

function loginThrottled(identifier: string, req: any): boolean {
  const rec = loginAttempts.get(loginThrottleKey(identifier, req));
  if (!rec || Date.now() - rec.windowStart > LOGIN_WINDOW_MS) return false;
  return rec.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(identifier: string, req: any) {
  const key = loginThrottleKey(identifier, req);
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now - rec.windowStart > LOGIN_WINDOW_MS) {
    loginAttempts.set(key, { count: 1, windowStart: now });
  } else {
    rec.count += 1;
  }
}

// Generic per-IP attempt throttle for the public auth endpoints that create
// accounts or send email (register / forgot-password / resend-verification).
// Same window shape as the login throttle — max N attempts per (path + IP)
// per 15 minutes, then 429. The abuse here is volume from one source
// (signup spam, reset-email bombing), not credential guessing against one
// account, so every attempt counts rather than only failures.
const ipAttempts = new Map<string, { count: number; windowStart: number }>();
const IP_WINDOW_MS = 15 * 60 * 1000;

function ipThrottled(req: any, max: number): boolean {
  const ip = String(req.ip || req.socket?.remoteAddress || "");
  const key = `${req.path}|${ip}`;
  const now = Date.now();
  const rec = ipAttempts.get(key);
  if (!rec || now - rec.windowStart > IP_WINDOW_MS) {
    ipAttempts.set(key, { count: 1, windowStart: now });
    return false;
  }
  if (rec.count >= max) return true;
  rec.count += 1;
  return false;
}

function handleLogin(req: any, res: any) {
  const identifier = String(req.body?.identifier || req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!identifier) {
    return res.status(400).json({ error: "Enter your email or username." });
  }
  if (loginThrottled(identifier, req)) {
    return res.status(429).json({ error: "Too many attempts — try again later." });
  }
  const acct =
    db.accounts.find((a) => (a.email || "").toLowerCase() === identifier) ||
    db.accounts.find((a) => a.usernameKey === identifier);
  // One generic message: never reveal whether the account exists.
  if (!acct || !verifyPassword(password, acct.passwordHash)) {
    recordLoginFailure(identifier, req);
    return res.status(401).json({ error: "Wrong email or password." });
  }
  // No email-verification gate on login (Amber, Nov 27, 2026): unverified
  // accounts can log in. Verification emails are still sent at signup.
  loginAttempts.delete(loginThrottleKey(identifier, req));
  if (!db.users[acct.id]) db.users[acct.id] = freshUserData(acct.id, acct.username);
  const token = createSession(acct.id);
  saveData(db);
  // Include the account email on the user object (Amber, Nov 27, 2026):
  // the email lives on the account record, not the stored user profile,
  // so a bare login response left user.email empty and Settings showed
  // "No email on this account." /api/auth/me already does this.
  res.json({ token, user: { ...db.users[acct.id].user, email: acct.email || null, emailVerified: !!acct.emailVerified } });
}

app.post("/api/auth/login", handleLogin);
app.post("/api/auth/email/login", handleLogin);

app.post("/api/auth/logout", requireAuth, (req, res) => {
  const header = String(req.headers.authorization || "");
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (token && db.sessions[token]) {
    delete db.sessions[token];
    saveData(db);
  }
  res.json({ success: true });
});

// Password recovery: email + recovery code -> set a new password, rotate the code.
// Rate-limited per email; responses stay generic so emails can't be probed.
// (Email reset links are the primary recovery path; this is the fallback.)
app.post("/api/auth/recover", (req, res) => {
  const emailKey = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.recoveryCode || "");
  const newPassword = String(req.body?.newPassword || "");
  if (!recoveryAllowed(emailKey || "blank")) {
    return res.status(429).json({ error: "Too many attempts. Cool off for a bit and try again." });
  }
  const acct = db.accounts.find((a) => (a.email || "").toLowerCase() === emailKey);
  if (!acct || !verifyRecoveryCode(code, acct.recoveryHash)) {
    return res.status(401).json({ error: "That didn't verify. Check the email and recovery code and try again." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: "New password must be at least 8 characters. Pick a good one." });
  }
  acct.passwordHash = hashPassword(newPassword);
  const newCode = generateRecoveryCode();
  acct.recoveryHash = hashRecoveryCode(newCode);
  // A password change kills every session — log in again everywhere.
  for (const [tok, s] of Object.entries(db.sessions)) {
    if (s.userId === acct.id) delete db.sessions[tok];
  }
  recoveryAttempts.delete(emailKey);
  saveData(db);
  res.json({ success: true, recoveryCode: newCode });
});

// Logged-in rotation: mint a fresh recovery code, shown exactly once.
app.post("/api/auth/recovery-code/rotate", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  if (!acct) return res.status(404).json({ error: "Account not found." });
  const newCode = generateRecoveryCode();
  acct.recoveryHash = hashRecoveryCode(newCode);
  saveData(db);
  res.json({ recoveryCode: newCode });
});

// ================= OAUTH (Google / Facebook) + EMAIL AUTH =================
// Local email/password + recovery codes keep working regardless.
// Linking rule: an OAuth login whose verified email matches an existing
// email account links to that account; otherwise a new account is created
// (after the mandatory choose-your-username step).

interface OAuthProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

function oauthConfig(provider: "google" | "facebook"): OAuthProviderConfig | null {
  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID || "";
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
    if (!clientId || !clientSecret) return null;
    return {
      clientId,
      clientSecret,
      redirectUri: process.env.GOOGLE_REDIRECT_URI || `${baseUrl()}/api/auth/oauth/google/callback`,
    };
  }
  // Facebook login removed for now (Amber, Nov 27, 2026). Restore by deleting
  // this early return — the credentials stay in Railway, so it comes back as-is.
  return null;
  const clientId = process.env.FACEBOOK_APP_ID || "";
  const clientSecret = process.env.FACEBOOK_APP_SECRET || "";
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: process.env.FACEBOOK_REDIRECT_URI || `${baseUrl()}/api/auth/oauth/facebook/callback`,
  };
}

// Public capability flags so the UI hides what isn't configured.
app.get("/api/auth/config", (_req, res) => {
  res.json({
    google: !!oauthConfig("google"),
    facebook: !!oauthConfig("facebook"),
    email: true,
    smtp: smtpConfigured(),
  });
});

// Data-deletion instructions (Meta App Review / Live mode requirement).
// Users email lifeosoffscript@gmail.com with subject "Delete my data".
app.get("/data-deletion", (_req, res) => {
  res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Data Deletion — Off*Script Life OS</title></head><body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;color:#1c1917"><h1>Request data deletion</h1><p>To request deletion of your Off*Script Life OS account and all associated data, email <a href="mailto:lifeosoffscript@gmail.com?subject=Delete%20my%20data">lifeosoffscript@gmail.com</a> with the subject line <strong>"Delete my data"</strong> and the username of the account.</p><p>We delete the account and all associated entries, messages, and settings within 30 days and confirm by reply email.</p></body></html>`);
});

// Short-lived CSRF states and pending OAuth signups (single-process prototype).
const oauthStates = new Map<string, { provider: string; createdAt: number }>();
const oauthPending = new Map<string, {
  provider: string; providerId: string; email: string | null;
  emailVerified: boolean; displayName: string | null; createdAt: number;
}>();

app.get("/api/auth/oauth/:provider", (req, res) => {
  const provider = req.params.provider;
  if (provider !== "google" && provider !== "facebook") return res.status(404).send("Unknown provider.");
  const cfg = oauthConfig(provider);
  if (!cfg) return res.status(503).send(`${provider} login is not configured on this instance yet.`);
  const state = crypto.randomBytes(16).toString("hex");
  oauthStates.set(state, { provider, createdAt: Date.now() });
  if (process.env.OAUTH_DEV_STUB === "1") {
    // Dev/test only: skip the real provider, bounce straight to the callback.
    return res.redirect(`${cfg.redirectUri}?code=devstub&state=${state}`);
  }
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: provider === "google" ? "openid email profile" : "email,public_profile",
    state,
  });
  const url = provider === "google"
    ? `https://accounts.google.com/o/oauth2/v2/auth?${params}`
    : `https://www.facebook.com/v18.0/dialog/oauth?${params}`;
  res.redirect(url);
});

interface OAuthProfile {
  providerId: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
}

async function fetchOAuthProfile(provider: string, cfg: OAuthProviderConfig, code: string): Promise<OAuthProfile> {
  if (process.env.OAUTH_DEV_STUB === "1" && code === "devstub") {
    return {
      providerId: `devstub-${provider}-123`,
      email: `stub-${provider}@example.com`,
      emailVerified: true,
      displayName: `Stub ${provider}`,
    };
  }
  const tokenUrl = provider === "google"
    ? "https://oauth2.googleapis.com/token"
    : "https://graph.facebook.com/v18.0/oauth/access_token";
  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) throw new Error("Token exchange failed.");
  const tok = (await tokenRes.json()) as any;
  const accessToken = tok.access_token;
  if (!accessToken) throw new Error("No access token returned.");
  if (provider === "google") {
    const me = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!me.ok) throw new Error("Could not fetch Google profile.");
    const p = (await me.json()) as any;
    return {
      providerId: String(p.sub),
      email: p.email || null,
      emailVerified: !!p.email_verified,
      displayName: p.name || null,
    };
  }
  const me = await fetch(
    `https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(accessToken)}`
  );
  if (!me.ok) throw new Error("Could not fetch Facebook profile.");
  const p = (await me.json()) as any;
  return {
    providerId: String(p.id),
    email: p.email || null,
    emailVerified: !!p.email,
    displayName: p.name || null,
  };
}

app.get("/api/auth/oauth/:provider/callback", async (req, res) => {
  const provider = req.params.provider;
  try {
    if (provider !== "google" && provider !== "facebook") return res.status(404).send("Unknown provider.");
    const cfg = oauthConfig(provider);
    if (!cfg) return res.status(503).send("OAuth is not configured on this instance.");
    const { code, state } = req.query as Record<string, string>;
    const st = state ? oauthStates.get(state) : undefined;
    if (state) oauthStates.delete(state);
    if (!st || st.provider !== provider || Date.now() - st.createdAt > 10 * 60 * 1000) {
      return res.status(400).send(authPage("That login expired.", "OAuth sessions last 10 minutes. Hit the button again."));
    }
    if (!code) return res.status(400).send(authPage("Login cancelled.", "The provider didn't send us back a code. Try again whenever."));
    const profile = await fetchOAuthProfile(provider, cfg, code);

    // 1) Provider id already linked -> straight in.
    let acct = db.accounts.find((a) =>
      provider === "google" ? a.googleId === profile.providerId : a.facebookId === profile.providerId
    );
    // 2) Verified email matches an existing email account -> link it, straight in.
    if (!acct && profile.email && profile.emailVerified) {
      const key = profile.email.toLowerCase();
      acct = db.accounts.find((a) => (a.email || "").toLowerCase() === key);
      if (acct) {
        if (provider === "google") acct.googleId = profile.providerId;
        else acct.facebookId = profile.providerId;
        acct.emailVerified = true;
      }
    }
    if (acct) {
      if (!db.users[acct.id]) db.users[acct.id] = freshUserData(acct.id, acct.username);
      const token = createSession(acct.id);
      saveData(db);
      return res.redirect(`${baseUrl()}/#oauth=${token}`);
    }
    // 3) Brand new human: park the verified profile. No account exists until
    // they choose a username — the app forces that step next.
    const pendingKey = crypto.randomBytes(24).toString("hex");
    oauthPending.set(pendingKey, {
      provider,
      providerId: profile.providerId,
      email: profile.email,
      emailVerified: profile.emailVerified,
      displayName: profile.displayName,
      createdAt: Date.now(),
    });
    saveData(db);
    return res.redirect(`${baseUrl()}/#oauth_pending=${pendingKey}&provider=${provider}`);
  } catch (e: any) {
    return res.status(500).send(authPage("OAuth hiccup.", `Something broke talking to the provider: ${e?.message || e}`));
  }
});

// Finalize an OAuth signup: the mandatory choose-your-username step.
app.post("/api/auth/oauth/complete", (req, res) => {
  const pendingKey = String(req.body?.pendingKey || "");
  const pend = oauthPending.get(pendingKey);
  if (!pend || Date.now() - pend.createdAt > 15 * 60 * 1000) {
    if (pend) oauthPending.delete(pendingKey);
    return res.status(400).json({ error: "That signup session expired. Hit the provider button again." });
  }
  const err = usernameError(String(req.body?.username || ""));
  if (err) return res.status(409).json(err); // keep the pending session so they can retry a suggestion
  // 18+ age gate: no account without a DOB proving 18+ (server-enforced).
  // Kept before the pending-session delete so a failed DOB can be retried.
  const dobCheck = validAdultDob(req.body?.dob ?? req.body?.birthday);
  if ("error" in dobCheck) return res.status(400).json({ error: dobCheck.error });
  oauthPending.delete(pendingKey);
  const username = String(req.body.username).trim();

  // Re-check email linking at completion time (it may have been registered meanwhile).
  let acct: AccountUser | undefined;
  if (pend.email && pend.emailVerified) {
    const key = pend.email.toLowerCase();
    acct = db.accounts.find((a) => (a.email || "").toLowerCase() === key);
  }
  if (acct) {
    // Linked to an existing account mid-flow — it already has a username.
    if (pend.provider === "google") acct.googleId = pend.providerId;
    else acct.facebookId = pend.providerId;
    if (!db.users[acct.id]) db.users[acct.id] = freshUserData(acct.id, acct.username);
    const token = createSession(acct.id);
    saveData(db);
    return res.json({ token, user: db.users[acct.id].user });
  }

  const id = `user_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();
  const recoveryCode = generateRecoveryCode();
  acct = {
    id,
    username,
    usernameKey: username.toLowerCase(),
    passwordHash: "", // OAuth-only until a password is set via recovery
    recoveryHash: hashRecoveryCode(recoveryCode),
    email: pend.email || undefined,
    emailVerified: pend.emailVerified || undefined,
    dob: dobCheck.dob,
    created_at: now,
  };
  if (pend.provider === "google") acct.googleId = pend.providerId;
  else acct.facebookId = pend.providerId;
  db.accounts.push(acct);
  db.users[id] = freshUserData(id, username);
  befriendAmberOnSignup(id); // Amber is every new user's first friend.
  saveData(db);
  const token = createSession(id);
  res.json({ token, user: db.users[id].user, recoveryCode });
});

// ---------- Email auth ----------

function validEmail(e: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
}

function issueEmailToken(accountId: string, kind: "verify" | "reset", email: string, ttlMs: number): string {
  const token = crypto.randomBytes(32).toString("hex");
  const key = crypto.createHash("sha256").update(token).digest("hex");
  db.emailTokens[key] = { accountId, kind, email, expires_at: new Date(Date.now() + ttlMs).toISOString() };
  saveData(db);
  return token;
}

function consumeEmailToken(token: string, kind: "verify" | "reset"): EmailTokenRecord | null {
  const key = crypto.createHash("sha256").update(String(token || "")).digest("hex");
  const rec = db.emailTokens[key];
  if (!rec || rec.kind !== kind) return null;
  delete db.emailTokens[key];
  if (Date.now() > Date.parse(rec.expires_at)) {
    saveData(db);
    return null;
  }
  saveData(db);
  return rec;
}

function authPage(title: string, body: string, ok = false): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — Off*Script</title></head>
<body style="font-family:Georgia,serif;background:#faf5eb;color:#1c1917;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px">
<div style="max-width:480px;background:#fffdfa;border:2px solid #1c1917;border-radius:16px;padding:32px;text-align:center">
<div style="font-size:32px">${ok ? "✅" : "⚠️"}</div>
<h1 style="font-size:20px">${title}</h1><p style="font-size:14px;line-height:1.6">${body}</p>
<p><a href="${baseUrl()}/" style="color:#e11d48;font-weight:bold">Back to the app →</a></p>
</div></body></html>`;
}

function resetFormPage(token: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Set a new password — Off*Script</title></head>
<body style="font-family:Georgia,serif;background:#faf5eb;color:#1c1917;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px">
<div style="max-width:440px;width:100%;background:#fffdfa;border:2px solid #1c1917;border-radius:16px;padding:32px">
<div style="font-size:32px;text-align:center">⚡</div>
<h1 style="font-size:20px;text-align:center">Set a new password</h1>
<form method="POST" action="/api/auth/email/reset">
<input type="hidden" name="token" value="${token}">
<label style="display:block;font-size:12px;font-weight:bold;margin:12px 0 4px">New password (8+ characters)</label>
<input type="password" name="newPassword" required minlength="8" style="width:100%;padding:10px;border:1px solid #d6d3d1;border-radius:10px;box-sizing:border-box">
<button type="submit" style="width:100%;margin-top:16px;background:#e11d48;color:#fff;border:none;padding:12px;border-radius:12px;font-weight:bold;cursor:pointer">Set new password</button>
</form></div></body></html>`;
}

// ---------- 18+ age gate (2026-11-24, Amber's call) ----------
// Nobody under 18 can create an account. The DOB is collected at signup
// (email + OAuth), validated SERVER-side on every account-creation path,
// and stored on the account record. It is sensitive personal data: it is
// NEVER returned in any API response and NEVER logged. The front-end
// AdultConsent.isAdult() mirrors this check for instant feedback only —
// the server is the enforcement. Existing accounts without a DOB on file
// are NOT blocked (new signups only); backfilling them is a separate call.
const ADULT_AGE = 18;

/** Strict YYYY-MM-DD parse: rejects malformed strings and impossible dates (e.g. 2026-02-30). */
function parseDob(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

/** Whole-years age on the given day, accounting for month/day (not just year). */
function ageOn(dob: Date, on: Date): number {
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const m = on.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

/**
 * Returns the normalized "YYYY-MM-DD" DOB when it proves the signer is 18+,
 * else an error message for the client. Missing / invalid / future / under-18
 * are all rejected — there is no signup without a DOB.
 */
function validAdultDob(value: unknown, today = new Date()): { dob: string } | { error: string } {
  const parsed = parseDob(value);
  if (!parsed) return { error: "Birthday is required at signup — this app is 18+ only." };
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (parsed.getTime() > todayUtc.getTime()) return { error: "That birthday is in the future. Try again." };
  if (ageOn(parsed, todayUtc) < ADULT_AGE) return { error: "You must be 18 or older to create an account." };
  return { dob: parsed.toISOString().slice(0, 10) };
}

// Email is mandatory at signup (2026-10-14). The legacy username-only
// /api/auth/register route runs the same email-required handler as
// /api/auth/email/register, so old clients get a clear 400 ("That doesn't
// look like an email address.") instead of a silent 404 or a
// username-only account. Password recovery goes through email reset.
async function handleEmailRegister(req: any, res: any) {
  // Signup-spam throttle: max 10 registration attempts per IP per 15 min.
  if (ipThrottled(req, 10)) {
    return res.status(429).json({ error: "Too many attempts — try again later." });
  }
  const email = String(req.body?.email || "").trim().toLowerCase();
  const username = String(req.body?.username || "");
  const password = String(req.body?.password || "");
  if (!validEmail(email)) return res.status(400).json({ error: "That doesn't look like an email address." });
  const uErr = usernameError(username);
  if (uErr) return res.status(uErr.suggestions ? 409 : 400).json(uErr);
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  // 18+ age gate: no account without a DOB proving 18+ (server-enforced).
  const dobCheck = validAdultDob(req.body?.dob ?? req.body?.birthday);
  if ("error" in dobCheck) return res.status(400).json({ error: dobCheck.error });
  if (db.accounts.some((a) => (a.email || "").toLowerCase() === email)) {
    return res.status(409).json({ error: "That email is already registered. Try logging in — or the forgot-password flow." });
  }
  const name = username.trim();
  const id = `user_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();
  const recoveryCode = generateRecoveryCode();
  const smtp = smtpConfigured();
  const acct: AccountUser = {
    id,
    username: name,
    usernameKey: name.toLowerCase(),
    passwordHash: hashPassword(password),
    recoveryHash: hashRecoveryCode(recoveryCode),
    email,
    emailVerified: smtp ? false : true,
    dob: dobCheck.dob,
    created_at: now,
  };
  db.accounts.push(acct);
  db.users[id] = freshUserData(id, name);
  befriendAmberOnSignup(id); // Amber is every new user's first friend.
  // OS-001: fire-and-forget. Signup must never block on SMTP — the old
  // `await sendMail(...)` hung the whole request when the mail server
  // stalled. The verification token is issued first, so the email still
  // goes out; failures are logged only. `emailed` means "queued", not
  // "confirmed delivered" (no UI reads it today).
  let emailed = false;
  if (smtp) {
    const token = issueEmailToken(id, "verify", email, 24 * 3600 * 1000);
    sendMail(verificationEmail(email, `${baseUrl()}/api/auth/email/verify?token=${token}`)).catch((e: any) => {
      console.warn("Verification email failed to send:", e?.message);
    });
    emailed = true;
  } else {
    console.warn(`[auth] SMTP unconfigured — email verification skipped for ${email} (auto-verified).`);
  }
  const token = createSession(id);
  saveData(db);
  res.json({ token, user: { ...db.users[id].user, email: acct.email || null, emailVerified: !!acct.emailVerified }, recoveryCode, emailVerified: acct.emailVerified, verificationEmailed: emailed });
}

app.post("/api/auth/register", handleEmailRegister);
app.post("/api/auth/email/register", handleEmailRegister);

// (Login lives in handleLogin, registered above for both
// /api/auth/login and /api/auth/email/login.)

app.get("/api/auth/email/verify", (req, res) => {
  const rec = consumeEmailToken(String(req.query.token || ""), "verify");
  if (!rec) {
    return res.status(400).send(authPage("Link's no good.", "That verification link is invalid or expired. Request a fresh one from inside the app."));
  }
  const acct = db.accounts.find((a) => a.id === rec.accountId);
  if (!acct) return res.status(400).send(authPage("Account's gone.", "The account for that link doesn't exist anymore."));
  acct.emailVerified = true;
  saveData(db);
  res.send(authPage("Email verified. You're official.", "Head back to the app and carry on being unhinged.", true));
});

app.post("/api/auth/email/resend-verification", requireAuth, async (req, res) => {
  // Verification-email throttle: max 5 resends per IP per 15 min.
  if (ipThrottled(req, 5)) {
    return res.status(429).json({ error: "Too many attempts — try again later." });
  }
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  if (!acct?.email) return res.status(400).json({ error: "No email on this account." });
  if (acct.emailVerified) return res.json({ already: true });
  if (!smtpConfigured()) return res.status(503).json({ error: "Email sending isn't configured on this instance." });
  const token = issueEmailToken(acct.id, "verify", acct.email, 24 * 3600 * 1000);
  try {
    await sendMail(verificationEmail(acct.email, `${baseUrl()}/api/auth/email/verify?token=${token}`));
  } catch (e: any) {
    console.warn("Verification email failed:", e?.message);
    return res.status(503).json({ error: "Email sending failed — try again in a bit." });
  }
  res.json({ sent: true });
});

app.post("/api/auth/email/forgot", async (req, res) => {
  // Reset-email throttle: max 5 requests per IP per 15 min, so the flow
  // can't be used to bomb an inbox. Response stays generic either way.
  if (ipThrottled(req, 5)) {
    return res.status(429).json({ error: "Too many attempts — try again later." });
  }
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!smtpConfigured()) {
    return res.json({
      fallback: "recovery-code",
      message: "Email sending isn't configured on this instance — use your recovery code instead (log in screen → Forgot password?).",
    });
  }
  // Same response either way so email addresses can't be probed.
  const acct = db.accounts.find((a) => (a.email || "").toLowerCase() === email);
  if (acct?.email) {
    const token = issueEmailToken(acct.id, "reset", acct.email, 3600 * 1000);
    try {
      await sendMail(resetEmail(acct.email, `${baseUrl()}/api/auth/email/reset?token=${token}`));
    } catch (e: any) {
      console.warn("Reset email failed:", e?.message);
    }
  }
  res.json({ sent: true, message: "If that email is registered, a reset link is on its way. Check your inbox (and the spam dungeon)." });
});

app.get("/api/auth/email/reset", (req, res) => {
  const token = String(req.query.token || "");
  const key = crypto.createHash("sha256").update(token).digest("hex");
  const rec = db.emailTokens[key];
  const valid = rec && rec.kind === "reset" && Date.now() <= Date.parse(rec.expires_at);
  if (!valid) return res.status(400).send(authPage("Link's no good.", "That reset link is invalid or expired. Request a fresh one."));
  res.send(resetFormPage(token));
});

app.post("/api/auth/email/reset", express.urlencoded({ extended: false }), (req, res) => {
  const rec = consumeEmailToken(String(req.body?.token || ""), "reset");
  const newPassword = String(req.body?.newPassword || "");
  if (!rec) return res.status(400).send(authPage("Link's no good.", "That reset link is invalid or already used."));
  if (newPassword.length < 8) {
    return res.status(400).send(authPage("Too short.", "Password must be at least 8 characters. Hit back and try again."));
  }
  const acct = db.accounts.find((a) => a.id === rec.accountId);
  if (!acct) return res.status(400).send(authPage("Account's gone.", "The account for that link doesn't exist anymore."));
  acct.passwordHash = hashPassword(newPassword);
  // Clicking a reset link sent to the account's email proves ownership — verify it.
  acct.emailVerified = true;
  const newCode = generateRecoveryCode();
  acct.recoveryHash = hashRecoveryCode(newCode);
  for (const [tok, s] of Object.entries(db.sessions)) {
    if (s.userId === acct.id) delete db.sessions[tok];
  }
  saveData(db);
  res.send(authPage(
    "Password reset. Fresh start.",
    "Log in with the new password. Your recovery code was also rotated — grab a fresh one from Identity Base → Account Safety.",
    true
  ));
});

/**
 * Public verification-email resend for locked-out users: prove the password,
 * get a fresh verification link. Unblocks accounts stuck behind the
 * email-verification gate with no session.
 */
app.post("/api/auth/email/request-verification", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const acct = db.accounts.find((a) => (a.email || "").toLowerCase() === email);
  if (!acct || !verifyPassword(password, acct.passwordHash)) {
    return res.status(401).json({ error: "Wrong email or password." });
  }
  if (acct.emailVerified) return res.json({ already: true });
  if (!smtpConfigured()) return res.status(503).json({ error: "Email sending isn't configured on this instance." });
  const token = issueEmailToken(acct.id, "verify", acct.email!, 24 * 3600 * 1000);
  try {
    await sendMail(verificationEmail(acct.email!, `${baseUrl()}/api/auth/email/verify?token=${token}`));
  } catch (e: any) {
    return res.status(502).json({ error: "Couldn't send the email. Try again in a bit." });
  }
  res.json({ sent: true });
});

// ---------- Phone verification + SMS recovery + friend discovery ----------

function phoneCodeKey(phone: string, kind: "verify" | "reset"): string {
  return crypto.createHash("sha256").update(`${phone}:${kind}`).digest("hex");
}

function issuePhoneCode(accountId: string, kind: "verify" | "reset", phone: string): string {
  const code = generateSmsCode();
  db.phoneCodes[phoneCodeKey(phone, kind)] = {
    accountId,
    kind,
    phone,
    codeHash: hashPassword(`sms:${code}`),
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    attempts: 0,
  };
  saveData(db);
  return code;
}

function verifyPhoneCode(phone: string, kind: "verify" | "reset", code: string): PhoneCodeRecord | null {
  const key = phoneCodeKey(phone, kind);
  const rec = db.phoneCodes[key];
  if (!rec) return null;
  if (Date.now() > Date.parse(rec.expires_at)) {
    delete db.phoneCodes[key];
    saveData(db);
    return null;
  }
  rec.attempts++;
  if (rec.attempts > 5) {
    delete db.phoneCodes[key];
    saveData(db);
    return null;
  }
  if (!verifyPassword(`sms:${code.trim()}`, rec.codeHash)) {
    saveData(db);
    return null;
  }
  delete db.phoneCodes[key];
  saveData(db);
  return rec;
}

/** Developer-mode password gate: hash storage lives on the store; only admins may set it. */
app.get("/api/auth/dev/status", requireAuth, (_req, res) => {
  res.json({ passwordSet: !!db.devPasswordHash });
});

/** Set (or change) the developer-mode password. Admin only. */
app.post("/api/admin/dev-password", requireAuth, requireAdmin, (req, res) => {
  const password = String(req.body?.password || "");
  if (password.length < 8) return res.status(400).json({ error: "Dev password must be at least 8 characters." });
  db.devPasswordHash = hashPassword(`dev:${password}`);
  saveData(db);
  res.json({ ok: true });
});

/**
 * NUCLEAR OPTION — wipe every account and all user-generated data,
 * returning the store to a fresh-install state. Admin only, and it
 * requires the literal body { confirm: "WIPE" } so it can never fire
 * from a stray or forged request shape. Catalog config (content packs,
 * QR tokens, dev password) is NOT user data and is left untouched.
 * Every session dies with the accounts — including the admin's own.
 */
app.post("/api/admin/wipe-all", requireAuth, requireAdmin, (req, res) => {
  if (String(req.body?.confirm || "") !== "WIPE") {
    return res.status(400).json({ error: "Wipe requires { confirm: \"WIPE\" } in the request body. Nothing was deleted." });
  }
  const accountCount = db.accounts.length;
  db.accounts = [];
  db.sessions = {};
  db.users = {};
  db.wallPosts = [];
  db.dmMessages = [];
  db.dmRead = {};
  db.emailTokens = {};
  db.phoneCodes = {};
  db.notifications = [];
  db.rooms = [];
  db.roomMessages = [];
  db.friendships = [];
  db.friendRequests = [];
  db.faqQuestions = [];
  db.fieldPresence = {};
  db.fieldGames = {};
  saveData(db);
  console.log(`[admin] WIPE-ALL executed: ${accountCount} account(s) and all user-generated data deleted at ${new Date().toISOString()}.`);
  res.json({ ok: true });
});

/** Unlock the developer section. Any logged-in user may try — only the password opens it. */
app.post("/api/auth/dev-unlock", requireAuth, (req, res) => {
  const password = String(req.body?.password || "");
  if (!db.devPasswordHash) return res.status(400).json({ error: "No dev password is set yet — an admin needs to create one." });
  if (!verifyPassword(`dev:${password}`, db.devPasswordHash)) {
    return res.status(403).json({ error: "Wrong dev password." });
  }
  res.json({ ok: true });
});

/** Phone status for the logged-in account (drives the settings UI). */
app.get("/api/auth/phone/status", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  res.json({ phone: acct?.phone || null, phoneVerified: !!acct?.phoneVerified, smsLive: smsConfigured() });
});

/** Attach (or change) the phone number on the logged-in account and text a verification code. */
app.post("/api/auth/phone/request-code", requireAuth, async (req, res) => {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  if (!acct) return res.status(404).json({ error: "Account not found." });
  const phone = normalizePhone(String(req.body?.phone || ""));
  if (!phone) return res.status(400).json({ error: "That doesn't look like a phone number. Try 10 digits." });
  // One verified number per account; don't let two accounts claim the same number.
  const taken = db.accounts.find((a) => a.id !== acct.id && a.phone === phone && a.phoneVerified);
  if (taken) return res.status(409).json({ error: "That number is already verified on another account." });
  acct.phone = phone;
  acct.phoneVerified = false;
  const code = issuePhoneCode(acct.id, "verify", phone);
  try {
    await sendSms(phone, `[Off*Script] Your verification code is ${code}. It expires in 10 minutes.`);
  } catch (e: any) {
    console.warn("Phone verification SMS failed:", e?.message);
    return res.status(502).json({ error: "Couldn't send the text. Check the number and try again." });
  }
  res.json({ sent: true, smsLive: smsConfigured() });
});

/** Confirm the 6-digit code; marks the number verified. */
app.post("/api/auth/phone/verify", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  if (!acct?.phone) return res.status(400).json({ error: "No phone number on this account yet." });
  const rec = verifyPhoneCode(acct.phone, "verify", String(req.body?.code || ""));
  if (!rec || rec.accountId !== acct.id) {
    return res.status(400).json({ error: "Wrong or expired code. Request a fresh one." });
  }
  acct.phoneVerified = true;
  saveData(db);
  res.json({ verified: true });
});

/** Start password recovery via SMS. Same generic response either way — numbers can't be probed. */
app.post("/api/auth/phone/forgot", async (req, res) => {
  const phone = normalizePhone(String(req.body?.phone || ""));
  const acct = phone ? db.accounts.find((a) => a.phone === phone && a.phoneVerified) : undefined;
  if (acct?.phone) {
    const code = issuePhoneCode(acct.id, "reset", acct.phone);
    try {
      await sendSms(acct.phone, `[Off*Script] Password reset code: ${code}. Expires in 10 minutes. Didn't ask? Ignore it.`);
    } catch (e: any) {
      console.warn("Phone reset SMS failed:", e?.message);
    }
  }
  res.json({ sent: true, message: "If that number is verified on an account, a reset code is on its way." });
});

/** Complete password recovery via SMS code. Rotates password + recovery code, kills sessions. */
app.post("/api/auth/phone/reset", (req, res) => {
  const phone = normalizePhone(String(req.body?.phone || ""));
  const code = String(req.body?.code || "");
  const newPassword = String(req.body?.newPassword || "");
  if (!phone) return res.status(400).json({ error: "That doesn't look like a phone number." });
  if (newPassword.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  const rec = verifyPhoneCode(phone, "reset", code);
  if (!rec) return res.status(400).json({ error: "Wrong or expired code." });
  const acct = db.accounts.find((a) => a.id === rec.accountId);
  if (!acct) return res.status(400).json({ error: "Account's gone." });
  acct.passwordHash = hashPassword(newPassword);
  // Completing an SMS reset proves phone ownership — verify it.
  acct.phoneVerified = true;
  const newCode = generateRecoveryCode();
  acct.recoveryHash = hashRecoveryCode(newCode);
  for (const [tok, s] of Object.entries(db.sessions)) {
    if (s.userId === acct.id) delete db.sessions[tok];
  }
  saveData(db);
  res.json({ ok: true, message: "Password reset. Log in with the new one — your recovery code was rotated too." });
});

/**
 * Friends: friendships + requests.
 *
 * Amber's account is resolved server-side only, from env — never hardcoded,
 * never sent to the client. Precedence: AMBER_USER_ID wins, then
 * AMBER_EMAIL, then AMBER_USERNAME (case-insensitive, same pattern as
 * ADMIN_USERNAMES). If none is set, the Amber features are inert: no
 * auto-add, and requests to Amber answer 503. Set exactly one of them in
 * the deploy env.
 *
 * AMBER_EMAIL matches by VERIFIED email only — never an unverified
 * account. Otherwise anyone could squat the identity post-wipe by
 * registering with her email before she does.
 *
 * Deployment (Amber, Oct 17): use AMBER_EMAIL=snoopsmommy420@gmail.com,
 * set POST-WIPE only — after the wipe she recreates her account, then
 * the env value goes in. Nothing is set or assumed before the wipe.
 */
function resolveAmberAccountId(): string | null {
  const byId = (process.env.AMBER_USER_ID || "").trim();
  if (byId) {
    const acct = db.accounts.find((a) => a.id === byId);
    if (acct) return acct.id;
  }
  const byEmail = (process.env.AMBER_EMAIL || "").trim().toLowerCase();
  if (byEmail) {
    // Verified email only — see the comment above.
    const acct = db.accounts.find(
      (a) => (a.email || "").toLowerCase() === byEmail && a.emailVerified === true
    );
    if (acct) return acct.id;
  }
  const byName = (process.env.AMBER_USERNAME || "").trim().toLowerCase();
  if (byName) {
    const acct = db.accounts.find((a) => a.usernameKey === byName);
    if (acct) return acct.id;
  }
  return null;
}

function areFriends(a: string, b: string): boolean {
  return (db.friendships || []).some((f) => f.userId === a && f.friendId === b);
}

/** Idempotent: creates both-direction rows if neither exists yet. */
function addFriendship(a: string, b: string): void {
  if (a === b || areFriends(a, b)) return;
  const now = new Date().toISOString();
  db.friendships.push(
    { userId: a, friendId: b, created_at: now },
    { userId: b, friendId: a, created_at: now }
  );
}

const AMBER_WELCOME_DM =
  "Welcome to the Khaos Krew! I'm Amber — your first friend here. Say hi anytime. 💫";

/** Seeds the new user's DM list with Amber: a welcome DM from her, in the
 *  same shape as a normal DM, plus the bell notification a DM carries.
 *  This only creates an outbound message from Amber — it does not change
 *  how inbound DMs work (DMs have no accept step in this app). */
function sendAmberWelcomeDm(userId: string, amberId: string): void {
  const amber = db.accounts.find((a) => a.id === amberId);
  if (!amber) return;
  const existing = (db.dmMessages || []).some(
    (m) => (m.fromId === amberId && m.toId === userId) || (m.fromId === userId && m.toId === amberId)
  );
  if (existing) return;
  const msg: DmMessage = {
    id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    fromId: amberId,
    fromUsername: amber.username,
    toId: userId,
    toUsername: db.accounts.find((a) => a.id === userId)?.username || "unknown",
    text: AMBER_WELCOME_DM,
    created_at: new Date().toISOString(),
  };
  db.dmMessages.push(msg);
  notifyUser(userId, amberId, "dm", `${amber.username} sent you a DM.`, msg.id);
}

/** Auto-add: every brand-new account gets Amber as its first friend.
 *  Never throws — a missing/unresolvable Amber account must not break signup. */
function befriendAmberOnSignup(newUserId: string): void {
  try {
    const amberId = resolveAmberAccountId();
    if (!amberId || amberId === newUserId) return;
    addFriendship(newUserId, amberId);
    sendAmberWelcomeDm(newUserId, amberId);
  } catch (e: any) {
    console.warn("[friends] auto-add failed:", e?.message);
  }
}

/** Shared request-creation guardrails: duplicates return the existing
 *  pending request, already-friends returns the friendship instead. */
function createFriendRequest(fromId: string, toId: string):
  | { kind: "created"; request: FriendRequest }
  | { kind: "duplicate"; request: FriendRequest }
  | { kind: "already_friends" } {
  if (areFriends(fromId, toId)) return { kind: "already_friends" };
  const existing = (db.friendRequests || []).find(
    (r) => r.fromId === fromId && r.toId === toId && r.status === "pending"
  );
  if (existing) return { kind: "duplicate", request: existing };
  const from = db.accounts.find((a) => a.id === fromId);
  const request: FriendRequest = {
    id: `fr_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    fromId,
    fromUsername: from?.username || "unknown",
    toId,
    status: "pending",
    created_at: new Date().toISOString(),
  };
  db.friendRequests.push(request);
  notifyUser(toId, fromId, "friend_request", `${request.fromUsername} sent you a friend request.`, request.id);
  return { kind: "created", request };
}

/**
 * Friend discovery via phone numbers — privacy-preserving.
 * Client hashes each contact's normalized E.164 with SHA-256 and sends only
 * the hashes. The server compares against hashes of verified numbers and
 * returns matches (id + username). Raw numbers never leave the device.
 */
app.post("/api/friends/discover", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const hashes = req.body?.hashes;
  if (!Array.isArray(hashes) || hashes.length === 0 || hashes.length > 500) {
    return res.status(400).json({ error: "Send 1–500 contact hashes." });
  }
  const wanted = new Set(hashes.filter((h) => typeof h === "string" && /^[0-9a-f]{64}$/i.test(h)).map((h: string) => h.toLowerCase()));
  const matches: { id: string; username: string }[] = [];
  for (const a of db.accounts) {
    if (a.id === ar.userId || !a.phone || !a.phoneVerified) continue;
    const h = crypto.createHash("sha256").update(a.phone).digest("hex");
    if (wanted.has(h)) matches.push({ id: a.id, username: a.username });
  }
  res.json({ matches });
});

// ---------- Friends: requests + list ----------

app.post("/api/friends/requests", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const toId = String(req.body?.toId || "");
  if (!toId) return res.status(400).json({ error: "Say who the request is for." });
  if (toId === ar.userId) return res.status(400).json({ error: "You're already your own best friend." });
  const target = db.accounts.find((a) => a.id === toId && a.id !== "legacy");
  if (!target) return res.status(404).json({ error: "That user doesn't exist." });
  const out = createFriendRequest(ar.userId, toId);
  if (out.kind === "already_friends") return res.json({ alreadyFriends: true });
  if (out.kind === "duplicate") return res.json({ request: out.request, duplicate: true });
  saveData(db);
  res.status(201).json({ request: out.request });
});

// Send a friend request to Amber — no ID or discovery needed. The request
// lands in her pending list; it is never auto-accepted.
app.post("/api/friends/requests/amber", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const amberId = resolveAmberAccountId();
  if (!amberId) {
    return res.status(503).json({ error: "Amber's friend requests aren't set up on this server yet." });
  }
  if (amberId === ar.userId) return res.status(400).json({ error: "You're already your own best friend." });
  const out = createFriendRequest(ar.userId, amberId);
  if (out.kind === "already_friends") return res.json({ alreadyFriends: true });
  if (out.kind === "duplicate") return res.json({ request: out.request, duplicate: true });
  saveData(db);
  res.status(201).json({ request: out.request });
});

app.get("/api/friends/requests", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const all = db.friendRequests || [];
  res.json({
    incoming: all.filter((r) => r.toId === ar.userId && r.status === "pending"),
    outgoing: all.filter((r) => r.fromId === ar.userId && r.status === "pending"),
  });
});

app.post("/api/friends/requests/:id/accept", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const r = (db.friendRequests || []).find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: "No such friend request." });
  if (r.toId !== ar.userId) return res.status(403).json({ error: "That request isn't yours to answer." });
  if (r.status !== "pending") return res.status(409).json({ error: `That request is already ${r.status}.` });
  r.status = "accepted";
  addFriendship(r.fromId, r.toId);
  const accepter = db.accounts.find((a) => a.id === ar.userId);
  notifyUser(r.fromId, ar.userId, "friend_request", `${accepter?.username || "Someone"} accepted your friend request.`, r.id);
  saveData(db);
  res.json({ request: r });
});

app.post("/api/friends/requests/:id/decline", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const r = (db.friendRequests || []).find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: "No such friend request." });
  if (r.toId !== ar.userId) return res.status(403).json({ error: "That request isn't yours to answer." });
  if (r.status !== "pending") return res.status(409).json({ error: `That request is already ${r.status}.` });
  r.status = "declined";
  saveData(db);
  res.json({ request: r });
});

app.get("/api/friends", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const ids = (db.friendships || []).filter((f) => f.userId === ar.userId).map((f) => f.friendId);
  res.json(
    ids
      .map((id) => {
        const a = db.accounts.find((x) => x.id === id);
        return { id, username: a?.username || "unknown" };
      })
      .sort((x, y) => x.username.localeCompare(y.username))
  );
});

// ---------- Username changes (logged in) ----------
app.post("/api/auth/username", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  if (!acct) return res.status(404).json({ error: "Account not found." });
  const now = Date.now();
  const history = acct.usernameHistory || [];
  if (history.length >= 3) {
    return res.status(429).json({ error: "Whoa — 3 username changes is the lifetime limit. That name's permanent now." });
  }
  const err = usernameError(String(req.body?.username || ""), acct.id);
  if (err) return res.status(err.suggestions ? 409 : 400).json(err);
  const username = String(req.body.username).trim();
  const oldUsername = acct.username;
  acct.username = username;
  acct.usernameKey = username.toLowerCase();
  acct.usernameHistory = [...history, new Date(now).toISOString()];
  // The username is what's displayed everywhere — update denormalized copies.
  for (const p of db.wallPosts || []) if (p.userId === acct.id) p.username = username;
  for (const m of db.dmMessages || []) {
    if (m.fromId === acct.id) m.fromUsername = username;
    if (m.toId === acct.id) m.toUsername = username;
  }
  for (const r of db.friendRequests || []) if (r.fromId === acct.id) r.fromUsername = username;
  // If the profile display name was still the old username (or blank), follow the rename
  // so the header/profile show the new name immediately. A custom display name is left alone.
  const profile = db.users[acct.id]?.user;
  if (profile && (!profile.khaos_name || profile.khaos_name === oldUsername)) {
    profile.khaos_name = username;
  }
  saveData(db);
  res.json({ username, khaosName: db.users[acct.id]?.user?.khaos_name || username });
});

// ---------- Health check (public) ----------
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// Strip protected fields so PATCH bodies can't overwrite record identity.
function sanitizePatch(body: any): Record<string, any> {
  const { id, created_at, awarded_at, ...rest } = body || {};
  return rest;
}

// ================= API ROUTES (all require auth unless noted) =================

app.get("/api/auth/me", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const acct = db.accounts.find((a) => a.id === ar.userId);
  res.json({ ...ar.ud.user, email: acct?.email || null, emailVerified: !!acct?.emailVerified, is_admin: isAdminUsername(acct?.username) });
});

// ---- App self-update check (sideloaded APKs) ----
// OS-003: was a hardcoded constant pointing at an old debug APK. Now
// overridable via env so a release never ships stale pointers:
// LATEST_APK_VERSION_CODE / LATEST_APK_URL. Fallbacks keep today's behavior.
const LATEST_APK_VERSION_CODE = Number(process.env.LATEST_APK_VERSION_CODE || "6");
const LATEST_APK_URL =
  process.env.LATEST_APK_URL ||
  "https://github.com/jbsboutiquems/off-script-life-os/releases/latest/download/OffScript-LifeOS-latest.apk";

app.get("/api/app-version", (_req, res) => {
  res.json({ versionCode: LATEST_APK_VERSION_CODE, url: LATEST_APK_URL });
});
// ---- Cosmic Corner live sky (Zodiacs, Amber Dec 14, 2026) ----
// Server-side proxy to the hosted Zodiacs MCP (no key). The client never
// talks to zodiacs.org directly. Sign horoscopes carry no personal data.
// Personal readings require explicit consent in the request body; birth
// details are forwarded for one calculation, never stored, never logged.
const ZONE_RE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,3}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function validDateString(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim() : "";
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

function validZone(value: unknown, fallback = "America/Chicago"): string | null {
  if (value === undefined || value === null || value === "") return fallback;
  const s = typeof value === "string" ? value.trim() : "";
  if (!ZONE_RE.test(s) || s.length > 64) return null;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: s });
  } catch {
    return null;
  }
  return s;
}

function zodiacsFail(res: express.Response, err: unknown) {
  if (err instanceof ZodiacsError) return res.status(err.status).json({ error: err.message });
  return res.status(502).json({ error: "Leia's sky line is quiet right now. Try again in a bit." });
}

/** Parse + validate opt-in birth input. Returns null after sending 400. */
function parseBirthInput(req: express.Request, res: express.Response): BirthInput | null {
  const body = req.body || {};
  if (body.consent !== true) {
    res.status(400).json({ error: "Leia needs your explicit yes before birth details leave this app." });
    return null;
  }
  const birthDate = validDateString(body.birthDate);
  if (!birthDate) {
    res.status(400).json({ error: "Birth date needs to be a real YYYY-MM-DD date." });
    return null;
  }
  // App is 18+; never forward a minor's birth details to a third party.
  const ageMs = Date.now() - new Date(`${birthDate}T12:00:00Z`).getTime();
  if (ageMs < 18 * 365.25 * 24 * 60 * 60 * 1000) {
    res.status(400).json({ error: "Personal sky readings are for adults only." });
    return null;
  }
  const input: BirthInput = { birthDate };
  if (body.time !== undefined && body.time !== null && body.time !== "") {
    if (typeof body.time !== "string" || !TIME_RE.test(body.time)) {
      res.status(400).json({ error: "Birth time needs to be HH:MM, or left blank." });
      return null;
    }
    input.time = body.time;
  }
  if (body.zone !== undefined && body.zone !== null && body.zone !== "") {
    const zone = validZone(body.zone, "");
    if (!zone) {
      res.status(400).json({ error: "That birthplace time zone does not look right." });
      return null;
    }
    input.zone = zone;
  }
  if (input.time && !input.zone && !body.place) {
    res.status(400).json({ error: "A birth time needs its birthplace (or time zone) to mean anything." });
    return null;
  }
  const lat = body.latitude, lon = body.longitude;
  if (lat !== undefined || lon !== undefined) {
    if (typeof lat !== "number" || typeof lon !== "number" || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: "Birthplace coordinates do not look right." });
      return null;
    }
    input.latitude = Math.round(lat * 100) / 100;
    input.longitude = Math.round(lon * 100) / 100;
  }
  if (body.place !== undefined && body.place !== null && body.place !== "") {
    const place = typeof body.place === "string" ? body.place.trim() : "";
    // City/region only — reject anything that smells like a street address.
    if (!place || place.length > 80 || /\d/.test(place) || /[<>{}[\]\\`]/.test(place)) {
      res.status(400).json({ error: "Birthplace should be a town or city name, not a street address." });
      return null;
    }
    input.place = place;
  }
  return input;
}

// QA Dec 18: sign horoscopes carry no personal data, so they are public —
// requiring auth made Leia's live sky fail for every /try visitor (401).
// Personal readings + natal chart below stay behind requireAuth + consent.
app.get("/api/horoscope", async (req, res) => {
  const sign = String(req.query.sign || "").toLowerCase();
  if (!(ZODIAC_SIGNS as readonly string[]).includes(sign)) {
    return res.status(400).json({ error: "Pick a sign first — Leia does not guess." });
  }
  const date = validDateString(req.query.date) || new Date().toISOString().slice(0, 10);
  const zone = validZone(req.query.zone);
  if (!zone) return res.status(400).json({ error: "That time zone does not look right." });
  const focus = ["general", "love", "career"].includes(String(req.query.focus))
    ? (String(req.query.focus) as "general" | "love" | "career")
    : "general";
  const period = req.query.period === "week" ? "week" : "day";
  try {
    const data = await getSignHoroscope({ sign: sign as (typeof ZODIAC_SIGNS)[number], date, zone, focus, period });
    res.json({ source: "zodiacs.org", entertainment: true, data });
  } catch (err) {
    zodiacsFail(res, err);
  }
});

app.get("/api/horoscope/sky", async (req, res) => {
  const zone = validZone(req.query.zone);
  if (!zone) return res.status(400).json({ error: "That time zone does not look right." });
  try {
    const data = await getSkyNow(zone);
    res.json({ source: "zodiacs.org", entertainment: true, data });
  } catch (err) {
    zodiacsFail(res, err);
  }
});

app.post("/api/horoscope/personal", requireAuth, async (req, res) => {
  const input = parseBirthInput(req, res);
  if (!input) return;
  const date = validDateString(req.body?.date) || new Date().toISOString().slice(0, 10);
  const currentZone = validZone(req.body?.currentZone);
  if (!currentZone) return res.status(400).json({ error: "That time zone does not look right." });
  try {
    const resolved = await resolveBirthplace(input);
    const data = await getPersonalDay({ ...resolved, date, currentZone });
    res.json({ source: "zodiacs.org", entertainment: true, stored: false, data });
  } catch (err) {
    zodiacsFail(res, err);
  }
});

app.post("/api/horoscope/chart", requireAuth, async (req, res) => {
  const input = parseBirthInput(req, res);
  if (!input) return;
  try {
    const data = await getNatalChart(input);
    res.json({ source: "zodiacs.org", entertainment: true, stored: false, data });
  } catch (err) {
    zodiacsFail(res, err);
  }
});

app.get("/api/faq", requireAuth, (_req, res) => {
  const list = [...(db.faqQuestions || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(list);
});

app.post("/api/faq/ask", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const question = String(req.body?.question || "").trim();
  if (!question) return res.status(400).json({ error: "Question can't be empty." });
  if (question.length > 500) return res.status(400).json({ error: "Keep it under 500 characters." });
  const acct = db.accounts.find((a) => a.id === ar.userId);
  const q: FaqQuestion = {
    id: "faq_" + crypto.randomBytes(8).toString("hex"),
    question,
    asker_id: ar.userId,
    asker_name: acct?.username || "someone",
    answer: null,
    answered_by: null,
    created_at: new Date().toISOString(),
    answered_at: null
  };
  db.faqQuestions.push(q);
  saveData(db);
  res.json(q);
});

app.post("/api/faq/answer", requireAuth, requireAdmin, (req, res) => {
  const ar = req as AuthedRequest;
  const id = String(req.body?.id || "");
  const answer = String(req.body?.answer || "").trim();
  const q = db.faqQuestions.find((x) => x.id === id);
  if (!q) return res.status(404).json({ error: "Question not found." });
  if (!answer) return res.status(400).json({ error: "Answer can't be empty." });
  const acct = db.accounts.find((a) => a.id === ar.userId);
  q.answer = answer;
  q.answered_by = acct?.username || "team";
  q.answered_at = new Date().toISOString();
  saveData(db);
  res.json(q);
});

app.delete("/api/faq/:id", requireAuth, requireAdmin, (req, res) => {
  const idx = db.faqQuestions.findIndex((x) => x.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: "Question not found." });
  db.faqQuestions.splice(idx, 1);
  saveData(db);
  res.json({ ok: true });
});

// Content packs are shared and read-only.
app.get("/api/content-packs", requireAuth, (_req, res) => {
  res.json(Object.values(db.contentPacks || {}));
});

app.get("/api/entitlements", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const grants = ar.ud.userEntitlements || {};
  const redeemedAt: Record<string, string> = {};
  for (const t of Object.values<any>(db.qrTokens || {})) {
    if (t.redeemed_by_user_id === ar.userId && t.pack_id) redeemedAt[t.pack_id] = t.redeemed_at || "";
  }
  const entitlements = Object.keys(grants)
    .map((packId) => {
      const pack = db.contentPacks?.[packId];
      const g = grants[packId];
      const expired = !!g.expires_at && Date.parse(g.expires_at) <= Date.now();
      const daysLeft = g.expires_at
        ? Math.max(0, Math.ceil((Date.parse(g.expires_at) - Date.now()) / 86400000))
        : null;
      return {
        user_id: ar.userId,
        pack_id: packId,
        unlocked_at: g.unlocked_at || redeemedAt[packId] || "",
        expires_at: g.expires_at,
        expired,
        days_left: daysLeft,
        title: pack?.title || packId,
        assets_url: pack?.assets_url || null,
      };
    });
  res.json(entitlements);
});

// ---------- Expansion shop: priced, expiring content ----------

app.get("/api/expansions", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const grants = ar.ud.userEntitlements || {};
  res.json(EXPANSION_PRODUCTS.map((p) => {
    const g = grants[p.product_id];
    const expired = !!g?.expires_at && Date.parse(g.expires_at) <= Date.now();
    return {
      ...p,
      owned: !!g && !expired,
      expired: !!g && expired,
      expires_at: g?.expires_at || null,
      days_left: g?.expires_at
        ? Math.max(0, Math.ceil((Date.parse(g.expires_at) - Date.now()) / 86400000))
        : null,
    };
  }));
});

app.post("/api/expansions/purchase", requireAuth, (req, res) => {
  const productId = String(req.body?.product_id || "");
  const product = EXPANSION_PRODUCTS.find((p) => p.product_id === productId);
  if (!product) return res.status(404).json({ error: "That expansion doesn't exist." });
  // Payments are not wired yet (no Stripe / Google Play Billing).
  // Do NOT grant entitlements here until a purchase token can be verified
  // server-side. Granting without payment is a revenue hole (found 2026-10-10).
  return res.status(503).json({
    error: "Purchases aren't available yet — check back soon.",
    success: false,
  });
});

app.post("/api/redeem-token", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const userId = ar.userId;
  const tokenId = String(req.body?.tokenId || "").trim().toUpperCase();
  if (!tokenId) {
    return res.status(400).json({ success: false, error: "A QR token is required." });
  }

  const token = db.qrTokens?.[tokenId];
  if (!token) {
    return res.status(404).json({ success: false, error: "Invalid QR code." });
  }
  if (token.is_redeemed) {
    return res.status(400).json({ success: false, error: "This QR code has already been claimed." });
  }

  const pack = db.contentPacks?.[token.pack_id];
  if (!pack) {
    return res.status(500).json({ success: false, error: "This QR code points to an unavailable content pack." });
  }

  // This synchronous check-and-write is atomic within the current single-process prototype.
  // Production must replace it with a database transaction / conditional UPDATE.
  token.is_redeemed = true;
  token.redeemed_by_user_id = userId;
  token.redeemed_at = new Date().toISOString();
  ar.ud.userEntitlements = ar.ud.userEntitlements || {};
  if (!ar.ud.userEntitlements[pack.pack_id]) {
    ar.ud.userEntitlements[pack.pack_id] = { unlocked_at: token.redeemed_at, expires_at: null };
  }
  saveData(db);

  return res.json({ success: true, packId: pack.pack_id, title: pack.title });
});

// User profile
app.get("/api/user", requireAuth, (req, res) => {
  res.json((req as AuthedRequest).ud.user);
});

app.post("/api/user", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id, created_at, ...safe } = req.body || {};
  ar.ud.user = { ...ar.ud.user, ...safe, updated_at: new Date().toISOString() };
  saveData(db);
  res.json(ar.ud.user);
});

// Goals
app.get("/api/goals", requireAuth, (req, res) => {
  res.json((req as AuthedRequest).ud.goals || []);
});

app.post("/api/goals", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if ((ar.ud.goals || []).length >= 6) {
    return res.status(400).json({ error: "Strict maximum of 6 goals allowed in the Big 6 Os!" });
  }
  const newGoal = {
    id: `goal_${Date.now()}`,
    title: req.body.title || "Untitled Goal",
    quarter: req.body.quarter || "Q1",
    why_statement: req.body.why_statement || "",
    success_metric: req.body.success_metric || "",
    first_step: req.body.first_step || "",
    is_completed: false,
    created_at: new Date().toISOString()
  };
  ar.ud.goals.push(newGoal);
  saveData(db);
  res.json(newGoal);
});

app.patch("/api/goals/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id } = req.params;
  const index = ar.ud.goals.findIndex((g: any) => g.id === id);
  if (index === -1) return res.status(404).json({ error: "Goal not found" });
  ar.ud.goals[index] = { ...ar.ud.goals[index], ...sanitizePatch(req.body) };
  saveData(db);
  res.json(ar.ud.goals[index]);
});

app.delete("/api/goals/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id } = req.params;
  const before = (ar.ud.goals || []).length;
  ar.ud.goals = ar.ud.goals.filter((g: any) => g.id !== id);
  if (ar.ud.goals.length === before) return res.status(404).json({ error: "Goal not found" });
  saveData(db);
  res.json({ success: true });
});

// Anti-Goals
app.get("/api/anti-goals", requireAuth, (req, res) => {
  res.json((req as AuthedRequest).ud.antiGoals || []);
});

app.post("/api/anti-goals", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const newAntiGoal = {
    id: `antigoal_${Date.now()}`,
    title: req.body.title || "Untitled Anti-Goal",
    category: req.body.category || "Boundary",
    why_stopped: req.body.why_stopped || "",
    is_completed: Boolean(req.body.is_completed),
    created_at: new Date().toISOString()
  };
  ar.ud.antiGoals.push(newAntiGoal);
  saveData(db);
  res.json(newAntiGoal);
});

app.patch("/api/anti-goals/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id } = req.params;
  const index = ar.ud.antiGoals.findIndex((ag: any) => ag.id === id);
  if (index === -1) return res.status(404).json({ error: "Anti-goal not found" });
  ar.ud.antiGoals[index] = { ...ar.ud.antiGoals[index], ...sanitizePatch(req.body) };
  saveData(db);
  res.json(ar.ud.antiGoals[index]);
});

app.delete("/api/anti-goals/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id } = req.params;
  const before = ar.ud.antiGoals.length;
  ar.ud.antiGoals = ar.ud.antiGoals.filter((ag: any) => ag.id !== id);
  if (ar.ud.antiGoals.length === before) return res.status(404).json({ error: "Anti-goal not found" });
  saveData(db);
  res.json({ success: true });
});

// Khaos Points ledger
const KHAOS_POINT_VALUES: Record<string, number> = {
  daily_log: 10,
  micro_dare: 15,
  weekly_debrief: 25,
  antigoal_quashed: 30,
  goal_completed: 50,
  diagnostic_run: 5,
  share_fired: 5
};

app.get("/api/points", requireAuth, (req, res) => {
  res.json((req as AuthedRequest).ud.khaosPoints || []);
});

app.post("/api/points/award", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const action = String(req.body?.action || "").trim();
  const ref = String(req.body?.ref || "").trim();
  const label = String(req.body?.label || action).trim();
  if (!action || !KHAOS_POINT_VALUES[action]) {
    return res.status(400).json({ error: "Unknown point action." });
  }
  // Dedupe: one award per action+ref so refreshes and double-saves don't farm points.
  const dedupeRef = ref || `${action}:${new Date().toISOString().split("T")[0]}`;
  const existing = ar.ud.khaosPoints.find((p: any) => p.ref === dedupeRef && p.action === action);
  const total = () => ar.ud.khaosPoints.reduce((s: number, p: any) => s + p.points, 0);
  if (existing) {
    return res.json({ entry: existing, total: total(), duplicate: true });
  }
  const entry = {
    id: `pts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    action,
    points: KHAOS_POINT_VALUES[action],
    ref: dedupeRef,
    label,
    awarded_at: new Date().toISOString()
  };
  ar.ud.khaosPoints.push(entry);
  saveData(db);
  res.json({ entry, total: total(), duplicate: false });
});

// Flight Crew contacts
app.get("/api/flight-crew", requireAuth, (req, res) => {
  res.json((req as AuthedRequest).ud.flightCrew || []);
});

app.post("/api/flight-crew", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Contact name is required." });
  const contact = {
    id: `crew_${Date.now()}`,
    name,
    role: String(req.body?.role || "Co-conspirator"),
    notes: String(req.body?.notes || ""),
    created_at: new Date().toISOString()
  };
  ar.ud.flightCrew.push(contact);
  saveData(db);
  res.json(contact);
});

app.patch("/api/flight-crew/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id } = req.params;
  const index = ar.ud.flightCrew.findIndex((c: any) => c.id === id);
  if (index === -1) return res.status(404).json({ error: "Contact not found" });
  const updates = sanitizePatch(req.body);
  if (updates.name !== undefined) {
    updates.name = String(updates.name).trim();
    if (!updates.name) return res.status(400).json({ error: "Contact name cannot be blank." });
  }
  if (updates.role !== undefined) updates.role = String(updates.role);
  if (updates.notes !== undefined) updates.notes = String(updates.notes);
  ar.ud.flightCrew[index] = { ...ar.ud.flightCrew[index], ...updates };
  saveData(db);
  res.json(ar.ud.flightCrew[index]);
});

app.delete("/api/flight-crew/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const { id } = req.params;
  const before = ar.ud.flightCrew.length;
  ar.ud.flightCrew = ar.ud.flightCrew.filter((c: any) => c.id !== id);
  if (ar.ud.flightCrew.length === before) return res.status(404).json({ error: "Contact not found" });
  saveData(db);
  res.json({ success: true });
});

// Full backup export / import (used by Google Drive backup).
// Backups are per-user: you export and restore your own namespace only.
app.get("/api/backup/export", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  res.json({
    exported_at: new Date().toISOString(),
    app: "off-script-life-os",
    user_id: ar.userId,
    data: ar.ud
  });
});

app.post("/api/backup/import", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const payload = req.body?.data || req.body;
  if (!payload || typeof payload !== "object" || !payload.user) {
    return res.status(400).json({ error: "That file doesn't look like an Off*Script backup." });
  }
  db.users[ar.userId] = normalizeUserData(payload);
  // An imported backup can never change who you are: force the profile's
  // internal id back to the authenticated account.
  db.users[ar.userId].user.id = ar.userId;
  saveData(db);
  res.json({ success: true, restored_at: new Date().toISOString() });
});

// ---------- Reminders: per-user settings, server-side due computation ----------
// Settings live on the profile (reminder_* fields). The server computes
// due-ness on its own clock — for a self-hosted prototype that clock is the
// deployer's machine. True push notifications need a deployer's push setup;
// this endpoint powers the in-app bell/door badge instead.
app.get("/api/reminders/due", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const u = ar.ud.user || {};
  const settings: ReminderSettings = {
    dailyEnabled: !!u.reminder_daily_enabled,
    dailyTime: typeof u.reminder_daily_time === "string" ? u.reminder_daily_time : "20:00",
    weeklyEnabled: !!u.reminder_weekly_enabled,
    weeklyDay: Number.isInteger(u.reminder_weekly_day) ? u.reminder_weekly_day : 0,
    weeklyTime: typeof u.reminder_weekly_time === "string" ? u.reminder_weekly_time : "18:00",
  };
  const entryDates = Object.keys(ar.ud.dailyEntries || {});
  const debriefWeeks = Object.values(ar.ud.flightDebriefs || {})
    .map((d: any) => Number(d.week_number))
    .filter(Number.isFinite);
  const due = computeDueReminders(settings, entryDates, debriefWeeks, new Date());
  res.json({ due, settings, server_time: new Date().toISOString() });
});

// ---------- The Khaos Wall: shared community board ----------
// Visible to every registered user on this instance. No moderation queue in
// this prototype — fine for a private/friends deployment, not for public.
const WALL_MAX = 500;

app.get("/api/wall", requireAuth, (_req, res) => {
  const posts = [...(db.wallPosts || [])]
    .map((p) => ({
      ...p,
      replies: Array.isArray(p.replies) ? p.replies : [],
      reactions: p.reactions && typeof p.reactions === "object" ? p.reactions : {},
      pinned: !!p.pinned,
      pinned_at: p.pinned_at || null,
    }))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.pinned && b.pinned) return (b.pinned_at || "").localeCompare(a.pinned_at || "");
      return b.created_at.localeCompare(a.created_at);
    })
    .slice(0, 200);
  res.json(posts);
});

app.post("/api/wall", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Empty screams echo nowhere. Write something first." });
  if (text.length > WALL_MAX) {
    return res.status(400).json({ error: `Keep it under ${WALL_MAX} characters. Scream concisely.` });
  }
  const acct = db.accounts.find((a) => a.id === ar.userId);
  const post: WallPost = {
    id: `wall_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    userId: ar.userId,
    username: acct?.username || "anonymous",
    text,
    created_at: new Date().toISOString(),
    replies: [],
    reactions: {},
    pinned: false,
    pinned_at: null,
  };
  db.wallPosts = db.wallPosts || [];
  db.wallPosts.push(post);
  saveData(db);
  res.json(post);
});

app.delete("/api/wall/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const idx = (db.wallPosts || []).findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "That post is gone. The void ate it." });
  if (db.wallPosts[idx].userId !== ar.userId) {
    return res.status(403).json({ error: "That's not your scream to unscream." });
  }
  db.wallPosts.splice(idx, 1);
  saveData(db);
  res.json({ success: true });
});

// ---------- Wall: replies ----------

app.post("/api/wall/:id/replies", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Empty replies echo nowhere." });
  if (text.length > WALL_MAX) {
    return res.status(400).json({ error: `Keep it under ${WALL_MAX} characters.` });
  }
  const post = (db.wallPosts || []).find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "That post is gone. The void ate it." });
  const acct = db.accounts.find((a) => a.id === ar.userId);
  const reply: WallReply = {
    id: `wreply_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    userId: ar.userId,
    username: acct?.username || "anonymous",
    text,
    created_at: new Date().toISOString(),
  };
  post.replies = Array.isArray(post.replies) ? post.replies : [];
  post.replies.push(reply);
  notifyUser(post.userId, ar.userId, "reply", `${reply.username} replied to your wall post.`, post.id);
  saveData(db);
  res.json(reply);
});

app.delete("/api/wall/:id/replies/:replyId", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const post = (db.wallPosts || []).find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "That post is gone." });
  const idx = (post.replies || []).findIndex((r) => r.id === req.params.replyId);
  if (idx === -1) return res.status(404).json({ error: "That reply is gone." });
  if (post.replies[idx].userId !== ar.userId) {
    return res.status(403).json({ error: "That's not your reply to unsay." });
  }
  post.replies.splice(idx, 1);
  saveData(db);
  res.json({ success: true });
});

// ---------- Wall: reactions ----------

const ALLOWED_REACTIONS = ["❤️", "🔥", "😂", "😮", "👏", "💀"];

app.post("/api/wall/:id/reactions", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const emoji = String(req.body?.emoji || "");
  if (!ALLOWED_REACTIONS.includes(emoji)) return res.status(400).json({ error: "That reaction isn't on the menu." });
  const post = (db.wallPosts || []).find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "That post is gone." });
  post.reactions = post.reactions && typeof post.reactions === "object" ? post.reactions : {};
  const reactors = post.reactions[emoji] || [];
  const at = reactors.indexOf(ar.userId);
  if (at === -1) {
    reactors.push(ar.userId);
    const acct = db.accounts.find((a) => a.id === ar.userId);
    notifyUser(post.userId, ar.userId, "reaction", `${acct?.username || "Someone"} reacted ${emoji} to your wall post.`, post.id);
  } else {
    reactors.splice(at, 1);
  }
  if (reactors.length === 0) delete post.reactions[emoji];
  else post.reactions[emoji] = reactors;
  saveData(db);
  res.json({ reactions: post.reactions });
});

// ---------- Notifications ----------

/** Record an in-app notification. No-op when the actor is the recipient. */
function notifyUser(
  recipientId: string,
  actorId: string,
  kind: AppNotification["kind"],
  text: string,
  refId: string | null,
): void {
  if (!recipientId || recipientId === actorId) return;
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifications.push({
    id: `notif_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    userId: recipientId,
    actorId,
    kind,
    text,
    refId,
    created_at: new Date().toISOString(),
    read: false,
  });
  // Keep the log bounded.
  if (db.notifications.length > 2000) {
    db.notifications = db.notifications.slice(-2000);
  }
}

app.get("/api/notifications", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const items = (Array.isArray(db.notifications) ? db.notifications : [])
    .filter((n) => n.userId === ar.userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 50);
  res.json({ items, unread: items.filter((n) => !n.read).length });
});

app.post("/api/notifications/read", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  for (const n of db.notifications || []) {
    if (n.userId === ar.userId) n.read = true;
  }
  saveData(db);
  res.json({ success: true });
});

// ---------- Wall: pin (post owner only) ----------

app.post("/api/wall/:id/pin", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const post = (db.wallPosts || []).find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "That post is gone." });
  if (post.userId !== ar.userId) {
    return res.status(403).json({ error: "Only the screamer can pin their scream." });
  }
  post.pinned = !post.pinned;
  post.pinned_at = post.pinned ? new Date().toISOString() : null;
  saveData(db);
  res.json({ pinned: post.pinned });
});

// ---------- Inbox: one-to-one DMs ----------
const DM_MAX = 2000;

function inboxThreads(userId: string) {
  const msgs = (db.dmMessages || []).filter((m) => m.fromId === userId || m.toId === userId);
  const byPartner = new Map<string, DmMessage[]>();
  for (const m of msgs) {
    const partnerId = m.fromId === userId ? m.toId : m.fromId;
    if (!byPartner.has(partnerId)) byPartner.set(partnerId, []);
    byPartner.get(partnerId)!.push(m);
  }
  const out = [];
  for (const [partnerId, list] of byPartner) {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const last = list[list.length - 1];
    const watermark = (db.dmRead[userId] && db.dmRead[userId][partnerId]) || "";
    const unread = list.filter((m) => m.fromId === partnerId && m.created_at > watermark).length;
    const acct = db.accounts.find((a) => a.id === partnerId);
    const partnerUsername = acct?.username || (last.fromId === partnerId ? last.fromUsername : last.toUsername);
    out.push({
      partnerId,
      partnerUsername,
      lastText: last.text,
      lastAt: last.created_at,
      lastFromMe: last.fromId === userId,
      unread,
    });
  }
  out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return out;
}

// User directory: usernames only — no emails exist for local accounts, and we
// don't leak them for email accounts either.
app.get("/api/users/directory", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const q = String(req.query.q || "").trim().toLowerCase();
  // Search-only directory (2026-10-10): no query → no results.
  // Returning the full user list to any authenticated user is a
  // bulk-enumeration hole. DM discovery now works via search.
  if (q.length < 2) return res.json([]);
  res.json(
    db.accounts
      .filter((a) => {
        if (a.id === ar.userId || a.id === "legacy" || a.id === "snoopster") return false;
        if (!a.username.toLowerCase().includes(q)) return false;
        // Only real, usable accounts: password set, or OAuth/email linked.
        return a.passwordHash !== "" || !!a.googleId || !!a.facebookId || !!a.email;
      })
      .map((a) => ({ id: a.id, username: a.username }))
      .sort((x, y) => x.username.localeCompare(y.username))
      .slice(0, 20)
  );
});

/**
 * Public account count (2026-11-06, staged for Amber's review — user-count
 * display on the app Dashboard and the website homepage).
 * Returns ONLY { accountCount } — no auth, no usernames, emails, ids, or
 * password data. A full user list is deliberately not exposed:
 * /api/users/directory is search-only by design (2026-10-10
 * bulk-enumeration block).
 * NOTE: the count is registered accounts in the app's current in-memory
 * session until a volume is attached — it can reset on restart, so it is
 * a live count, not a permanent total.
 */
app.get("/api/public/stats", (_req, res) => {
  res.json({ accountCount: db.accounts.length });
});

// Free December signup (Amber, Nov 29, 2026): the Vercel signup page posts the
// visitor's email here. Mode "record" just captures the lead; mode "email"
// also sends the December PDF download link via the app's Gmail sender.
// Public by design (it's a lead magnet), so it has its own rate limits:
// max 10 requests per IP per hour, max 1 email per address per hour.
const freeDecHits = new Map<string, number[]>();
const freeDecSent = new Map<string, number>();
function freeDecAllowed(ip: string, email: string, mode: string): boolean {
  const now = Date.now();
  const hits = (freeDecHits.get(ip) || []).filter((t) => now - t < 3600_000);
  if (hits.length >= 10) return false;
  hits.push(now);
  freeDecHits.set(ip, hits);
  if (mode === "email") {
    const last = freeDecSent.get(email.toLowerCase()) || 0;
    if (now - last < 3600_000) return false;
    freeDecSent.set(email.toLowerCase(), now);
  }
  return true;
}
app.post("/api/free-december/email", express.json(), async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const mode = String(req.body?.mode || "");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: "email_required" });
  }
  if (mode !== "record" && mode !== "email") {
    return res.status(400).json({ ok: false, error: "mode_required" });
  }
  const ip = String(req.ip || req.socket?.remoteAddress || "unknown");
  if (!freeDecAllowed(ip, email, mode)) {
    return res.status(429).json({ ok: false, error: "rate_limited" });
  }
  // Record the lead.
  const leads = ((db as any).freeDecemberLeads ??= []) as Array<{ email: string; mode: string; at: string }>;
  if (!leads.some((l) => l.email === email)) {
    leads.push({ email, mode, at: new Date().toISOString() });
    saveData(db);
  }
  if (mode === "email") {
    const link = "https://lifeosoffscript.vercel.app/downloads/december-2026-standalone.pdf";
    try {
      await sendMail({
        to: email,
        subject: "Your free December 2026 planner — Life OS: Off*Script",
        text: `Hi,\n\nHere is your free December 2026 planner — The Art of Ending Well.\n\nDownload it here: ${link}\n\nWord: FINISH. Theme: RECKLESS. 31 days to finish the year on purpose.\n\nWhen you're ready, January 2027 is $15 at https://lifeosoffscript.myshopify.com\n\nBoredom = Death.\n— Amber, Life OS: Off*Script`,
        html: `<p>Hi,</p><p>Here is your free December 2026 planner — <strong>The Art of Ending Well</strong>.</p><p><a href="${link}">Download December 2026 (PDF)</a></p><p>Word: FINISH. Theme: RECKLESS. 31 days to finish the year on purpose.</p><p>When you're ready, January 2027 is $15 at <a href="https://lifeosoffscript.myshopify.com">lifeosoffscript.myshopify.com</a></p><p>Boredom = Death.<br>— Amber, Life OS: Off*Script</p>`,
      });
    } catch (e) {
      console.error("[free-december] send failed", e);
      return res.status(502).json({ ok: false, error: "send_failed" });
    }
  }
  return res.json({ ok: true });
});

/**
 * Admin-only account count (2026-11-01, staged for Amber's review).
 * Returns ONLY a count — no usernames, emails, ids, or password data.
 * A full user list is deliberately not exposed: /api/users/directory is
 * search-only by design (2026-10-10 bulk-enumeration block).
 */
app.get("/api/admin/stats", requireAuth, requireAdmin, (_req, res) => {
  res.json({ accountCount: db.accounts.length });
});

app.delete("/api/admin/users/:username", requireAuth, requireAdmin, (req, res) => {
  const ar = req as AuthedRequest;
  const target = String(req.params.username || "").toLowerCase();
  const idx = db.accounts.findIndex((a) => a.username.toLowerCase() === target);
  if (idx < 0) return res.status(404).json({ error: "No such user." });
  const victim = db.accounts[idx];
  if (victim.id === ar.userId) {
    return res.status(400).json({ error: "You can't delete your own admin account." });
  }
  const victimId = victim.id;
  // Remove the account and its private data blob.
  db.accounts.splice(idx, 1);
  delete db.users[victimId];
  // Kill their sessions.
  for (const sid of Object.keys(db.sessions)) {
    if (db.sessions[sid]?.userId === victimId) delete db.sessions[sid];
  }
  // Scrub shared collections.
  db.wallPosts = db.wallPosts.filter((p) => p.userId !== victimId);
  db.dmMessages = db.dmMessages.filter((m) => m.fromId !== victimId && m.toId !== victimId);
  delete db.dmRead[victimId];
  for (const uid of Object.keys(db.dmRead)) delete db.dmRead[uid]?.[victimId];
  db.notifications = db.notifications.filter((n) => n.userId !== victimId);
  db.roomMessages = db.roomMessages.filter((m) => m.userId !== victimId);
  const ownedRoomIds = new Set(db.rooms.filter((r) => r.ownerId === victimId).map((r) => r.id));
  db.rooms = db.rooms
    .filter((r) => !ownedRoomIds.has(r.id))
    .map((r) => ({ ...r, memberIds: r.memberIds.filter((id) => id !== victimId) }));
  db.roomMessages = db.roomMessages.filter((m) => !ownedRoomIds.has(m.roomId));
  db.faqQuestions = db.faqQuestions.filter((q) => q.asker_id !== victimId);
  db.friendships = (db.friendships || []).filter((f) => f.userId !== victimId && f.friendId !== victimId);
  db.friendRequests = (db.friendRequests || []).filter((r) => r.fromId !== victimId && r.toId !== victimId);
  delete db.fieldPresence[victimId];
  delete db.fieldGames[victimId];
  saveData(db);
  res.json({ success: true, username: victim.username });
});

app.get("/api/inbox/threads", requireAuth, (req, res) => {
  res.json(inboxThreads((req as AuthedRequest).userId));
});

app.get("/api/inbox/threads/:partnerId", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const partnerId = req.params.partnerId;
  const messages = (db.dmMessages || [])
    .filter(
      (m) =>
        (m.fromId === ar.userId && m.toId === partnerId) ||
        (m.fromId === partnerId && m.toId === ar.userId)
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  // Reading marks the thread read.
  if (!db.dmRead[ar.userId]) db.dmRead[ar.userId] = {};
  db.dmRead[ar.userId][partnerId] = new Date().toISOString();
  saveData(db);
  const acct = db.accounts.find((a) => a.id === partnerId);
  res.json({
    partner: { id: partnerId, username: acct?.username || "unknown" },
    messages,
  });
});

app.post("/api/inbox/messages", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const toId = String(req.body?.toId || "");
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Can't send an empty message. The void has standards." });
  if (text.length > DM_MAX) {
    return res.status(400).json({ error: `Keep it under ${DM_MAX} characters. Write a letter, not a novel.` });
  }
  if (toId === ar.userId) return res.status(400).json({ error: "DMing yourself is just journaling. The flight log is that way." });
  const recipient = db.accounts.find((a) => a.id === toId && a.id !== "legacy");
  if (!recipient) return res.status(404).json({ error: "That user doesn't exist." });
  const sender = db.accounts.find((a) => a.id === ar.userId);
  const msg: DmMessage = {
    id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    fromId: ar.userId,
    fromUsername: sender?.username || "anonymous",
    toId,
    toUsername: recipient.username,
    text,
    created_at: new Date().toISOString(),
  };
  db.dmMessages = db.dmMessages || [];
  db.dmMessages.push(msg);
  notifyUser(toId, ar.userId, "dm", `${msg.fromUsername} sent you a DM.`, msg.id);
  // Snoopster in DMs (Amber, Nov 28, 2026): DMing Snoopster gets an auto-reply
  // from the same local engine as Ask Snoopster — same intents, same memory
  // (the turn lands in the user's snoopsterHistory). Same AI-consent gate as
  // /api/snoopster/chat: no consent → no auto-reply. A reply failure never
  // fails the user's send; the reply arrives on the next poll, like any DM.
  if (toId === "snoopster" && aiConsentGranted(req)) {
    try {
      const { reply } = answerLocalSnoopster(text, buildLocalSnoopsterContext(ar.ud));
      const replyMsg: DmMessage = {
        id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
        fromId: "snoopster",
        fromUsername: "Snoopster",
        toId: ar.userId,
        toUsername: sender?.username || "anonymous",
        text: reply,
        created_at: new Date().toISOString(),
      };
      db.dmMessages.push(replyMsg);
      const history = Array.isArray(ar.ud.snoopsterHistory) ? ar.ud.snoopsterHistory : (ar.ud.snoopsterHistory = []);
      history.push({ at: new Date().toISOString(), user: text, snoopster: reply });
      if (history.length > SNOOPSTER_HISTORY_MAX_STORED) history.splice(0, history.length - SNOOPSTER_HISTORY_MAX_STORED);
    } catch (e) {
      console.error("[snoopster-dm] auto-reply failed", e);
    }
  }
  saveData(db);
  res.json(msg);
});

app.delete("/api/inbox/messages/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const idx = (db.dmMessages || []).findIndex((m) => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Message not found." });
  // Snoopster in DMs (Amber, Nov 28, 2026): you can also delete Snoopster's
  // replies inside his own DM thread.
  const isSnoopsterReply = db.dmMessages[idx].fromId === "snoopster" && db.dmMessages[idx].toId === ar.userId;
  if (db.dmMessages[idx].fromId !== ar.userId && !isSnoopsterReply) {
    return res.status(403).json({ error: "You can only delete messages you sent." });
  }
  db.dmMessages.splice(idx, 1);
  saveData(db);
  res.json({ success: true });
});

// ---------- Group rooms ----------

function getRoom(id: string): Room | undefined {
  return (db.rooms || []).find((r) => r.id === id);
}

function isRoomMember(room: Room, userId: string): boolean {
  return room.memberIds.includes(userId);
}

app.get("/api/rooms", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const rooms = (db.rooms || [])
    .filter((r) => isRoomMember(r, ar.userId))
    .map((r) => ({
      ...r,
      memberCount: r.memberIds.length,
      lastAt: [...(db.roomMessages || [])]
        .filter((m) => m.roomId === r.id)
        .map((m) => m.created_at)
        .sort()
        .pop() || r.created_at,
    }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  res.json(rooms);
});

app.post("/api/rooms", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const name = String(req.body?.name || "").trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: "A room needs a name." });
  const description = String(req.body?.description || "").trim().slice(0, 280);
  const room: Room = {
    id: `room_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    name,
    description,
    ownerId: ar.userId,
    memberIds: [ar.userId],
    created_at: new Date().toISOString(),
  };
  db.rooms = db.rooms || [];
  db.rooms.push(room);
  saveData(db);
  res.json(room);
});

app.post("/api/rooms/:id/join", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: "That room doesn't exist." });
  if (!isRoomMember(room, ar.userId)) {
    room.memberIds.push(ar.userId);
    saveData(db);
  }
  res.json({ success: true });
});

app.post("/api/rooms/:id/leave", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: "That room doesn't exist." });
  room.memberIds = room.memberIds.filter((id) => id !== ar.userId);
  saveData(db);
  res.json({ success: true });
});

app.delete("/api/rooms/:id", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const idx = (db.rooms || []).findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "That room doesn't exist." });
  if (db.rooms[idx].ownerId !== ar.userId) {
    return res.status(403).json({ error: "Only the room's founder can demolish it." });
  }
  const roomId = db.rooms[idx].id;
  db.rooms.splice(idx, 1);
  db.roomMessages = (db.roomMessages || []).filter((m) => m.roomId !== roomId);
  saveData(db);
  res.json({ success: true });
});

app.get("/api/rooms/:id/messages", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: "That room doesn't exist." });
  if (!isRoomMember(room, ar.userId)) return res.status(403).json({ error: "You're not in this room." });
  const messages = (db.roomMessages || [])
    .filter((m) => m.roomId === room.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .slice(-200);
  res.json({ room, messages });
});

app.post("/api/rooms/:id/messages", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: "That room doesn't exist." });
  if (!isRoomMember(room, ar.userId)) return res.status(403).json({ error: "You're not in this room." });
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Empty messages echo nowhere." });
  if (text.length > DM_MAX) return res.status(400).json({ error: `Keep it under ${DM_MAX} characters.` });
  const acct = db.accounts.find((a) => a.id === ar.userId);
  const msg: RoomMessage = {
    id: `rmsg_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    roomId: room.id,
    userId: ar.userId,
    username: acct?.username || "anonymous",
    text,
    created_at: new Date().toISOString(),
  };
  db.roomMessages = db.roomMessages || [];
  db.roomMessages.push(msg);
  for (const memberId of room.memberIds) {
    notifyUser(memberId, ar.userId, "room", `${msg.username} in ${room.name}: ${text.slice(0, 80)}`, room.id);
  }
  saveData(db);
  res.json(msg);
});

// Daily entries
app.get("/api/entries", requireAuth, (req, res) => {
  res.json(Object.values((req as AuthedRequest).ud.dailyEntries));
});

app.get("/api/entries/:date", requireAuth, (req, res) => {
  const entry = (req as AuthedRequest).ud.dailyEntries[req.params.date];
  if (!entry) {
    return res.json(null);
  }
  res.json(entry);
});

app.post("/api/entries", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const date = req.body.entry_date || new Date().toISOString().split("T")[0];
  const existing = ar.ud.dailyEntries[date] || {};
  const updated = {
    ...existing,
    ...req.body,
    id: existing.id || `entry_${date}`,
    entry_date: date,
    updated_at: new Date().toISOString()
  };
  ar.ud.dailyEntries[date] = updated;
  saveData(db);
  res.json(updated);
});

// Snapshots
app.get("/api/snapshots", requireAuth, (req, res) => {
  res.json((req as AuthedRequest).ud.personalitySnapshots || []);
});

// Weekly Flight Debriefs
app.get("/api/flight-debriefs", requireAuth, (req, res) => {
  res.json(Object.values((req as AuthedRequest).ud.flightDebriefs || {}));
});

app.post("/api/flight-debriefs", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const weekNum = String(req.body.week_number || 1);
  const debrief = {
    id: `debrief_w${weekNum}`,
    week_number: Number(weekNum),
    ...req.body,
    updated_at: new Date().toISOString()
  };
  ar.ud.flightDebriefs[weekNum] = debrief;
  saveData(db);
  res.json(debrief);
});

// Monthly Money Map
app.get("/api/money-maps/all", requireAuth, (req, res) => {
  res.json(Object.values((req as AuthedRequest).ud.moneyMaps || {}));
});

app.get("/api/money-maps/:yearMonth", requireAuth, (req, res) => {
  const key = req.params.yearMonth; // "2027-01"
  res.json((req as AuthedRequest).ud.moneyMaps[key] || null);
});

app.post("/api/money-maps", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  const key = `${req.body.year || 2027}-${String(req.body.month || 1).padStart(2, '0')}`;
  const map = {
    id: `mm_${key}`,
    ...req.body,
    updated_at: new Date().toISOString()
  };
  ar.ud.moneyMaps[key] = map;
  saveData(db);
  res.json(map);
});

// ================= FIELD PRESENCE + NEARBY PLAYERS =================
// Region-level presence only — exact coordinates never leave the device.
// Presence heartbeats expire after 15 minutes. While a user has an active
// Field game session, nearby players are hidden from them.

const FIELD_PRESENCE_TTL_MS = 15 * 60_000;

function pruneFieldPresence(): void {
  const now = Date.now();
  let changed = false;
  for (const [uid, p] of Object.entries(db.fieldPresence)) {
    if (!p || typeof p.at !== "number" || now - p.at > FIELD_PRESENCE_TTL_MS) {
      delete db.fieldPresence[uid];
      changed = true;
    }
  }
  if (changed) saveData(db);
}

function fieldUsernameFor(userId: string): string {
  const a = db.accounts.find((x) => x.id === userId);
  return a ? a.username : "unknown";
}

app.post("/api/field/presence", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const regionId = String(req.body?.regionId || "").slice(0, 64);
  const visible = req.body?.visible !== false;
  if (!regionId) return res.status(400).json({ error: "regionId required." });
  db.fieldPresence[userId] = { userId, regionId, at: Date.now(), visible };
  saveData(db);
  res.json({ ok: true });
});

app.get("/api/field/nearby", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const regionId = String(req.query.regionId || "").slice(0, 64);
  if (!regionId) return res.status(400).json({ error: "regionId required." });
  pruneFieldPresence();
  const now = Date.now();
  const nearby = Object.values(db.fieldPresence)
    .filter((p) => p.userId !== userId && p.visible && p.regionId === regionId && now - p.at <= FIELD_PRESENCE_TTL_MS)
    .map((p) => ({ username: fieldUsernameFor(p.userId), regionId: p.regionId, seenAt: p.at }));
  res.json({ nearby });
});

app.delete("/api/field/presence", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  delete db.fieldPresence[userId];
  saveData(db);
  res.json({ ok: true });
});

app.get("/api/field/game/active", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const g = db.fieldGames[userId];
  res.json({ active: !!g, game: g ? { gameId: g.gameId, kind: g.kind, startedAt: g.startedAt } : null });
});

app.post("/api/field/game/start", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const kind = String(req.body?.kind || "hide-and-seek").slice(0, 32);
  const gameId = crypto.randomBytes(8).toString("hex");
  db.fieldGames[userId] = { userId, gameId, kind, startedAt: Date.now() };
  saveData(db);
  res.json({ ok: true, gameId, kind });
});

app.post("/api/field/game/end", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  delete db.fieldGames[userId];
  saveData(db);
  res.json({ ok: true });
});

// ================= WORLD LINK — STAGED ONLY, NOT LIVE (2026-11-01) =================
// Minimal contract the Inbetween (Cue's world) can correlate to. Read the
// hard limits in src/lib/worldContract.ts before touching these routes.
// CORRECTED 2026-11-01 (Amber): DMs DO sync app <-> world, both ways, for
// admitted users; the Khaos Wall IS always public INSIDE the controlled
// world (admitted via the wired app identity), NOT to anonymous visitors.
// - /api/world/catalog is PUBLIC and contains NO user data at all.
// - /api/world/wall is account-gated, opt-in, and BOTH WAYS via the same
//   WallPost store: admitted users post in either place, it appears in both.
// - /api/world/inbox/* is account-gated, opt-in, participant-only, and
//   BOTH WAYS via the same dmMessages store, addressed by username.
// - Anonymous/trial visitors who are NOT admitted get NO words and NO DMs
//   through this contract: look-only, local reactions/stickers only.
// - This is a spec + staged local code, NOT a live sync. A real sync is
//   not live until Amber's one-line go + Cue's world code + the Meta
//   (Facebook) steps are done. Never claim otherwise.

app.get("/api/world/catalog", (_req, res) => {
  res.json(worldCatalog());
});

app.get("/api/world/sync", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  if (!db.worldSync) db.worldSync = {};
  res.json(db.worldSync[userId] || defaultWorldSync());
});

app.post("/api/world/sync", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  if (!db.worldSync) db.worldSync = {};
  const enabled = req.body?.enabled === true;
  const onDisconnect =
    req.body?.onDisconnect === "remove" ? "remove" : "keep";
  const record: WorldSyncRecord = {
    enabled,
    onDisconnect,
    updatedAt: new Date().toISOString(),
  };
  db.worldSync[userId] = record;
  saveData(db);
  res.json(record);
});

app.post("/api/world/sync/disconnect", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  if (!db.worldSync) db.worldSync = {};
  const prev = db.worldSync[userId] || defaultWorldSync();
  // Disconnect STOPS sync. It never deletes the user's app Wall posts or
  // app DMs, and it never silently deletes mirrored world copies: the
  // user's chosen onDisconnect rule (default "keep") governs the world's
  // display copies of Wall posts, and the world must apply it. App posts
  // stay in the app unless the user deletes them in the app
  // (DELETE /api/wall/:id), which the world must mirror as a removal on
  // its next sync. DM cache is separate and mandatory: the world must
  // ALWAYS purge its cached DM content for this user on disconnect,
  // regardless of the Wall choice.
  const record: WorldSyncRecord = {
    enabled: false,
    onDisconnect:
      req.body?.onDisconnect === "remove" ? "remove" : prev.onDisconnect || "keep",
    updatedAt: new Date().toISOString(),
  };
  db.worldSync[userId] = record;
  saveData(db);
  res.json({
    ...record,
    note: "Sync stopped. Your app Wall posts and app DMs were NOT deleted. Mirrored world copies of Wall posts follow your onDisconnect rule: 'keep' means the world keeps its display copies, 'remove' means the world deletes its display copies. App posts are only deleted when you delete them in the app. DM rule is separate and mandatory: the world must ALWAYS purge its cached DM content for you on disconnect, regardless of the Wall choice.",
  });
});

app.get("/api/world/wall", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  if (!db.worldSync) db.worldSync = {};
  const sync = db.worldSync[userId] || defaultWorldSync();
  if (!sync.enabled) {
    return res.status(403).json({
      error: "World Wall sync is off for this account. Opt in first via POST /api/world/sync with { enabled: true }.",
      enabled: false,
    });
  }
  // Sanitized view only: no user ids, no reactor ids (counts only),
  // no emails, no notes, no photos, no location, no DMs. See worldContract.ts.
  const posts = [...(db.wallPosts || [])]
    .map((p) => sanitizeWallPost(p))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 200);
  res.json({ posts, sync: { enabled: true, onDisconnect: sync.onDisconnect } });
});

// Wall, world -> app, same store, same rules as POST /api/wall.
// Admitted + opted-in only. Anonymous/trial visitors never reach this:
// requireAuth + worldSync.enabled both gate it.
app.post("/api/world/wall", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if (!db.worldSync) db.worldSync = {};
  const sync = db.worldSync[ar.userId] || defaultWorldSync();
  if (!sync.enabled) {
    return res.status(403).json({
      error: "World Wall sync is off for this account. Opt in first via POST /api/world/sync with { enabled: true }.",
      enabled: false,
    });
  }
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Empty screams echo nowhere. Write something first." });
  if (text.length > WALL_MAX) {
    return res.status(400).json({ error: `Keep it under ${WALL_MAX} characters. Scream concisely.` });
  }
  const acct = db.accounts.find((a) => a.id === ar.userId);
  const post: WallPost = {
    id: `wall_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    userId: ar.userId,
    username: acct?.username || "anonymous",
    text,
    created_at: new Date().toISOString(),
    replies: [],
    reactions: {},
    pinned: false,
    pinned_at: null,
  };
  db.wallPosts = db.wallPosts || [];
  db.wallPosts.push(post);
  saveData(db);
  res.json(sanitizeWallPost(post));
});

// ---------- World DMs: participant-only, username-addressed, both ways ----------
// Same dmMessages store as the app. A caller sees ONLY threads where they
// are sender or recipient. Addressing is by username (resolved server-side,
// case-insensitive, must exist, not self, not legacy) so the world never
// needs — and never receives — internal user ids or a user list.

function worldDmPartner(req: AuthedRequest, partnerUsername: string) {
  const key = String(partnerUsername || "").trim().toLowerCase();
  if (!key) return null;
  const acct = db.accounts.find((a) => a.usernameKey === key || a.username.toLowerCase() === key);
  if (!acct || acct.id === "legacy" || acct.id === req.userId) return null;
  return acct;
}

function requireWorldSync(req: AuthedRequest, res: express.Response): boolean {
  if (!db.worldSync) db.worldSync = {};
  const sync = db.worldSync[req.userId] || defaultWorldSync();
  if (!sync.enabled) {
    res.status(403).json({
      error: "World sync is off for this account. Opt in first via POST /api/world/sync with { enabled: true }.",
      enabled: false,
    });
    return false;
  }
  return true;
}

app.get("/api/world/inbox/threads", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if (!requireWorldSync(ar, res)) return;
  // inboxThreads() already filters to this user's threads; strip partnerId
  // so the world works in usernames only, never internal ids.
  const threads = inboxThreads(ar.userId).map((t: any) => ({
    partnerUsername: t.partnerUsername,
    lastText: t.lastText,
    lastAt: t.lastAt,
    lastFromMe: t.lastFromMe,
    unread: t.unread,
  }));
  res.json({ threads });
});

app.get("/api/world/inbox/threads/:partnerUsername", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if (!requireWorldSync(ar, res)) return;
  const partner = worldDmPartner(ar, req.params.partnerUsername);
  if (!partner) return res.status(404).json({ error: "No such user." });
  const messages = (db.dmMessages || [])
    .filter(
      (m) =>
        (m.fromId === ar.userId && m.toId === partner.id) ||
        (m.fromId === partner.id && m.toId === ar.userId),
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((m) => sanitizeDmMessage(m));
  if (!db.dmRead[ar.userId]) db.dmRead[ar.userId] = {};
  db.dmRead[ar.userId][partner.id] = new Date().toISOString();
  saveData(db);
  res.json({ partnerUsername: partner.username, messages });
});

// ---------- World Intent + entitlements: read-only, owner-only, private-by-default ----------
// Intent guardrails (2026-11-01, standing): the Intent assessment and live
// score stay PRIVATE by default. This endpoint returns ONLY the caller's
// own user-chosen public words/tags (khaos_name, word_of_the_year, slogan
// — the public persona in ProfileView). It NEVER returns the full
// assessment, a live score, an alignment %, raw entries, snapshots, or
// debrief text, and it NEVER calls /api/snoopster/* or Gemini. The $1/month
// Intent viewer add-on (single alignment % for a PAYING viewer only) has
// NO endpoint, NO metric, and NO owner-consent decision yet — so in v1
// the world shows a paying viewer NOTHING of the assessment, exactly like
// a non-paying visitor. Do not fake a %.
// Entitlements: the caller's OWN expansion grants only, stripped to
// product/owned/expired/dates. No user id, no email, no payment data.
// Purchases are NOT wired in the app (POST /api/expansions/purchase
// returns 503) and must NOT be invented in the world: no second checkout,
// no duplicate charge for the same add-on. A world add-on carries only
// once a shared purchase/entitlement record exists for the linked identity.

app.get("/api/world/intent", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if (!requireWorldSync(ar, res)) return;
  const u = ar.ud.user || {};
  res.json({
    publicWordsTags: {
      khaosName: u.khaos_name || null,
      wordOfTheYear: u.word_of_the_year || null,
      slogan: u.slogan || null,
    },
    assessment: null,
    liveScore: null,
    alignmentPercent: null,
    note: "Assessment, live score, and alignment % are NOT synced to the world in v1. The Intent viewer % exists only for a paying viewer once (a) the entitlement is live, (b) owner consent is decided, and (c) a real alignment metric exists — none of which is true yet. See the Cue instruction's Intent + Add-ons section.",
  });
});

app.get("/api/world/entitlements", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if (!requireWorldSync(ar, res)) return;
  const grants = ar.ud.userEntitlements || {};
  const items = EXPANSION_PRODUCTS.map((p) => {
    const g = grants[p.product_id];
    const expired = !!g?.expires_at && Date.parse(g.expires_at) <= Date.now();
    return {
      product_id: p.product_id,
      kind: p.kind,
      title: p.title,
      price: p.price,
      days: p.days,
      owned: !!g && !expired,
      expired: !!g && expired,
      expires_at: g?.expires_at || null,
      days_left: g?.expires_at
        ? Math.max(0, Math.ceil((Date.parse(g.expires_at) - Date.now()) / 86400000))
        : null,
    };
  });
  res.json({ entitlements: items });
});

app.post("/api/world/inbox/messages", requireAuth, (req, res) => {
  const ar = req as AuthedRequest;
  if (!requireWorldSync(ar, res)) return;
  const partner = worldDmPartner(ar, String(req.body?.toUsername || ""));
  if (!partner) return res.status(404).json({ error: "That user doesn't exist." });
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Can't send an empty message. The void has standards." });
  if (text.length > DM_MAX) {
    return res.status(400).json({ error: `Keep it under ${DM_MAX} characters. Write a letter, not a novel.` });
  }
  const sender = db.accounts.find((a) => a.id === ar.userId);
  const msg: DmMessage = {
    id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    fromId: ar.userId,
    fromUsername: sender?.username || "anonymous",
    toId: partner.id,
    toUsername: partner.username,
    text,
    created_at: new Date().toISOString(),
  };
  db.dmMessages = db.dmMessages || [];
  db.dmMessages.push(msg);
  notifyUser(partner.id, ar.userId, "dm", `${msg.fromUsername} sent you a DM.`, msg.id);
  saveData(db);
  res.json(sanitizeDmMessage(msg));
});

// ================= LOCAL SNOOPSTER =================
// Ask Snoopster runs on OUR OWN engine (src/lib/localSnoopster.ts) — built 2026-11-25
// per Amber: "Don't use theirs. We're not going to use them. They want
// more than Google." The Messages Improved external API is gone: no
// MEI_API_KEY / MEI_BOT_ID / MEI_ADMIN_EMAIL, no outside calls, no data
// leaves this server. The engine answers from the user's own planner data
// (latest snapshot, today's entry, recent entries, goals) with local
// intent matching. Route names, auth, AI-consent, and the 18+ age gate
// are unchanged — only the implementation behind them is local now.

// Build the local engine's context from the authed user's planner data.
// Defensive throughout: missing data just means plainer replies, never a
// crash. "Today" is America/Chicago, the user's timezone.
function buildLocalSnoopsterContext(ud: UserData): LocalSnoopsterContext {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const entries = ud.dailyEntries || {};
  const todayEntry = entries[today] || null;
  const recent = Object.values(entries)
    .filter((e: any) => e && typeof e.khaos_score === "number")
    .sort((a: any, b: any) => String(b.entry_date || "").localeCompare(String(a.entry_date || "")))
    .slice(0, 7);
  const recentKhaosAvg = recent.length
    ? recent.reduce((s: number, e: any) => s + e.khaos_score, 0) / recent.length
    : null;
  const snap = (ud.personalitySnapshots || [])[0] || null;
  const user: any = ud.user || {};
  // Memory: the recent conversation, oldest first. The engine only gets
  // what the user actually said — it never invents past turns.
  const history = Array.isArray(ud.snoopsterHistory) ? ud.snoopsterHistory : [];
  return {
    username: user.username,
    khaosName: user.khaos_name,
    wordOfYear: user.word_of_the_year,
    recentHistory: history.slice(-SNOOPSTER_CONTEXT_TURNS).map((t) => ({ user: t.user, snoopster: t.snoopster })),
    latestSnapshot: snap ? {
      detected_mood: snap.detected_mood,
      burnout_risk: snap.burnout_risk,
      micro_dare: snap.micro_dare,
      contradiction_callout: snap.contradiction_callout,
      observed_word: snap.observed_word,
    } : null,
    todayEntry: todayEntry ? {
      entry_date: todayEntry.entry_date,
      morning_intention: todayEntry.morning_intention,
      today_i_am: todayEntry.today_i_am,
      priorities: Array.isArray(todayEntry.priorities) ? todayEntry.priorities : undefined,
      midday_checkin: todayEntry.midday_checkin,
      khaos_score: todayEntry.khaos_score,
      holiday_title: todayEntry.holiday_title,
      holiday_adventure: todayEntry.holiday_adventure,
    } : null,
    recentKhaosAvg,
    openGoalCount: (ud.goals || []).length,
  };
}

function requireSnoopsterConsent(res: express.Response) {
  return res.status(403).json({
    error: "Snoopster needs your OK first — enable external-AI analysis in the app to let Snoopster read your messages.",
    code: "AI_CONSENT_REQUIRED"
  });
}

// Ask Snoopster — the local engine answers. The wiring point for the Ask Snoopster
// chat UI: POST the user's message, get a reply back.
//   Request:  POST /api/snoopster/chat  { text: string }
//   Response: { reply: string, source: "local" }
//             403 { code: "AI_CONSENT_REQUIRED" }  → no external-AI consent
//             502 { code: "SNOOPSTER_UNAVAILABLE" }      → local engine errored
app.post("/api/snoopster/chat", requireAuth, express.json(), async (req, res) => {
  if (!aiConsentGranted(req)) return requireSnoopsterConsent(res);
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "text is required." });
  if (text.length > 4000) return res.status(400).json({ error: "text is too long (max 4000 characters)." });
  try {
    const ar = req as AuthedRequest;
    const { reply } = answerLocalSnoopster(text, buildLocalSnoopsterContext(ar.ud));
    // Memory: save this turn to the user's own history in the server-side
    // data file only — locked, never leaves this server. Prune oldest.
    const history = Array.isArray(ar.ud.snoopsterHistory) ? ar.ud.snoopsterHistory : (ar.ud.snoopsterHistory = []);
    history.push({ at: new Date().toISOString(), user: text, snoopster: reply });
    if (history.length > SNOOPSTER_HISTORY_MAX_STORED) history.splice(0, history.length - SNOOPSTER_HISTORY_MAX_STORED);
    saveData(db);
    return res.json({ reply, source: "local" });
  } catch (err: any) {
    console.error("Local Snoopster error:", err?.message || err);
    return res.status(502).json({ error: "Snoopster is unreachable right now.", code: "SNOOPSTER_UNAVAILABLE" });
  }
});

// Delete your own Ask Snoopster history — the ONLY way to delete it. Same auth
// + AI-consent as chatting. Deletes only the requesting user's own
// history; there is no admin override and no file access for users.
app.delete("/api/snoopster/history", requireAuth, async (req, res) => {
  if (!aiConsentGranted(req)) return requireSnoopsterConsent(res);
  const ar = req as AuthedRequest;
  const deleted = Array.isArray(ar.ud.snoopsterHistory) ? ar.ud.snoopsterHistory.length : 0;
  ar.ud.snoopsterHistory = [];
  saveData(db);
  return res.json({ cleared: true, deleted });
});

// Ask Snoopster availability — the local engine is always available; there is no
// external service to configure anymore.
app.get("/api/snoopster/status", requireAuth, (_req, res) => {
  res.json({ engine: "local", available: true });
});

// ================= MEI-STYLE NLP DIAGNOSTIC ENGINE =================
// Analyzes user's relationship with themselves from field notes, rants, and checkins

// Local heuristic diagnostic snapshot — the MEI-STYLE engine's scores,
// mood, and dares, computed from the evening notes alone. The scores
// always come from here (the Gemini branch, when it answers, returns
// free-text feedback only).
function buildLocalDiagnosticSnapshot(input: { entry_date?: string; evening_notes?: string }) {
  const entryDate = input.entry_date || new Date().toISOString().split("T")[0];
  const notes = (input.evening_notes || "").toLowerCase();
  const wordCount = notes.split(/\s+/).filter(Boolean).length;
  const hasBurnoutWords = /tired|exhaust|drain|fumes|overwhelm|can't|heavy|collapse|numb|burnout|anxious/i.test(notes);
  const hasDefianceWords = /refuse|no|done|stop|script|quit|hell|fake|pretend|furious|sick of/i.test(notes);
  const hasControlWords = /plan|schedule|todo|must|should|ought|fix|list|control|perfect/i.test(notes);

  const opennessVal = Math.min(95, Math.max(40, 65 + (wordCount > 50 ? 15 : 5) + (hasDefianceWords ? 10 : 0)));
  const conscientiousnessVal = Math.min(90, Math.max(30, hasControlWords ? 78 : 55));
  const neuroticismVal = Math.min(92, Math.max(25, hasBurnoutWords ? 76 : 48));
  const extraversionVal = Math.min(85, Math.max(20, wordCount > 80 ? 60 : 42));
  const agreeablenessVal = Math.min(80, Math.max(35, hasDefianceWords ? 42 : 64));

  const burnoutRisk = hasBurnoutWords ? (neuroticismVal > 70 ? "High" : "Moderate") : "Low";

  return {
    id: `snap_${Date.now()}`,
    entry_id: `entry_${entryDate}`,
    snapshot_date: entryDate,
    openness: opennessVal,
    conscientiousness: conscientiousnessVal,
    extraversion: extraversionVal,
    agreeableness: agreeablenessVal,
    neuroticism: neuroticismVal,
    detected_mood: hasBurnoutWords ? "Running on Cognitive Overdrive" : hasDefianceWords ? "Feral & Unfiltered" : "Grounded & Analytical",
    observed_word: hasBurnoutWords ? "OVERDRIVE" : hasDefianceWords ? "DEFIANT" : hasControlWords ? "ORDERLY" : "BECOMING",
    burnout_risk: burnoutRisk,
    self_sabotage_alert: hasControlWords ? "Defaulting to hyper-vigilant scheduling when feeling emotionally depleted." : "Postponing physical comfort until arbitrary productivity quotas are met.",
    contradiction_callout: "You wrote that you want 'peace and less noise', but you just turned an unread notification into a 4-act internal drama.",
    ai_feedback: `Here is the honest mirror: You showed up to the page today carrying enough unspoken tension to power a small electric vehicle. Notice how whenever you claim you're 'totally fine', your notes read like an underground interrogation transcript?\n\nYou don't have to optimize every emotional fluctuation into a tidy life lesson. Some days were just full, or wordless, or messy. That isn't inconsistency—that is data. Now close the tabs in your head and stop negotiating with your exhaustion.`,
    micro_dare: "Tomorrow on your midday walk, take the wrong turn on purpose and do not check Google Maps for a full ten minutes.",
    sub_traits: [
      { name: "Imagination", dimension: "Openness", score: Math.min(95, opennessVal + 4), trait_description: "Vivid metaphor generation and speculative thinking." },
      { name: "Intellect / Reframe", dimension: "Openness", score: opennessVal, trait_description: "Ability to deconstruct assumptions." },
      { name: "Orderliness", dimension: "Conscientiousness", score: conscientiousnessVal, trait_description: "Tendency to demand predictability." },
      { name: "Self-Discipline", dimension: "Conscientiousness", score: Math.max(35, conscientiousnessVal - 10), trait_description: "Friction with repetitive tasks." },
      { name: "Assertiveness", dimension: "Extraversion", score: extraversionVal, trait_description: "Directness in boundary defense." },
      { name: "Cheerfulness", dimension: "Extraversion", score: 32, trait_description: "Low tolerance for performative pep talks." },
      { name: "Morality / Honesty", dimension: "Agreeableness", score: 85, trait_description: "Relentless hunger for authenticity over pleasantries." },
      { name: "Trust", dimension: "Agreeableness", score: agreeablenessVal, trait_description: "Healthy skepticism toward conventional wisdom." },
      { name: "Anxiety", dimension: "Neuroticism", score: neuroticismVal, trait_description: "Spikes when plans slip out of rigid alignment." },
      { name: "Vulnerability", dimension: "Neuroticism", score: Math.min(90, neuroticismVal + 2), trait_description: "Depth of emotional exposure on the page." }
    ],
    source: "local",
  };
}

app.post("/api/diagnose", requireAuth, async (req, res) => {
  const ar = req as AuthedRequest;
  const { entry_date, evening_notes, morning_intention, midday_checkin, khaos_score, user_profile } = req.body;

  const textToAnalyze = `
EVENING FIELD NOTES / RANT BOX:
"${evening_notes || "No notes recorded today."}"

MORNING INTENTION:
"${morning_intention || "None"}"

MIDDAY CHECK-IN:
"${midday_checkin || "None"}"

SELF-REPORTED KHAOS SCORE (1-10): ${khaos_score || 5}

USER KHAOS MANTRA & IDENTITY:
Name: ${user_profile?.khaos_name || ar.ud.user.khaos_name}
Word of Year: ${user_profile?.word_of_the_year || ar.ud.user.word_of_the_year}
What I'm done pretending about: ${user_profile?.what_done_pretending || ar.ud.user.what_done_pretending}
`;

  // (The external Mei bot was removed 2026-11-25 per Amber — diagnose
  // goes Gemini-with-consent, then the local heuristic engine below.)

  // Try calling Gemini API via @google/genai SDK — ONLY with the user's
  // explicit Google Gemini consent (X-AI-Consent: granted). Otherwise fall
  // through to the local heuristic engine below; declining never blocks this.
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && aiConsentGranted(req)) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `
You are the core intelligence of the "Intent Relationship-with-Self Personality Diagnostic Engine" inside the planner companion app "2027 Life OS: Off*Script (Khaos Year Edition)".

THE PHILOSOPHY & CORE SLOGAN:
The foundational operational slogan of this planner is "Boredom=Death". Monotony, numbness, mechanical compliance, and playing dead in a pre-scripted existence is the ultimate hazard.
You are a messaging-analytics-style framework, but instead of analyzing external contacts, you analyze the USER'S relationship with THEMSELVES through their written daily field notes, rants, and check-ins.
You assess the Big 5 (OCEAN: Openness, Conscientiousness, Extraversion, Agreeableness, Neuroticism) across their sub-traits from freeform text.
You detect burnout, stress spikes, self-sabotage, and cognitive contradictions without requiring boring surveys.
Your persona is: DIRECT, WITTY, SASSY, GROUNDED, and UNAPOLOGETICALLY HONEST.
CRITICAL RULE: STRICTLY ZERO TOXIC POSITIVITY. No inspirational slogans, no "You've got this superstar!", no gaslighting calm. You act as an honest mirror calling out self-contradictions (e.g., claiming they don't care while ranting for pages; preaching rest while scheming more work).
Give a witty, candid "Honest Mirror" assessment and prescribe a concrete, slightly provocative Micro-Dare to break monotony.

Analyze the user's input below and return a JSON object matching this exact structure:
{
  "openness": number (0-100),
  "conscientiousness": number (0-100),
  "extraversion": number (0-100),
  "agreeableness": number (0-100),
  "neuroticism": number (0-100),
  "detected_mood": string (e.g. "Vigilantly Exhausted", "Feisty & Defiant", "Simmering Overthinker", etc.),
  "observed_word": string (ONE uppercase word — the word their writing actually lives right now, not their aspirational word of the year; e.g. "FERAL", "RESTLESS", "DEFIANT", "TENDER", "OVERDRIVE"),
  "burnout_risk": "Low" | "Moderate" | "High" | "Critical",
  "self_sabotage_alert": string (specific behavior noticed from the text),
  "contradiction_callout": string (exact contradiction between what they intend/say and what they feel/do),
  "ai_feedback": string (2-3 punchy, sassy, perceptive paragraphs calling out their habits with loving sharpness),
  "micro_dare": string (one specific, doable, rebellious micro-adventure for tomorrow to disrupt autopilot),
  "sub_traits": [
    {"name": "Imagination", "dimension": "Openness", "score": number 0-100, "trait_description": string},
    {"name": "Intellect / Curiosity", "dimension": "Openness", "score": number 0-100, "trait_description": string},
    {"name": "Emotionality", "dimension": "Openness", "score": number 0-100, "trait_description": string},
    {"name": "Orderliness", "dimension": "Conscientiousness", "score": number 0-100, "trait_description": string},
    {"name": "Self-Discipline", "dimension": "Conscientiousness", "score": number 0-100, "trait_description": string},
    {"name": "Assertiveness", "dimension": "Extraversion", "score": number 0-100, "trait_description": string},
    {"name": "Cheerfulness", "dimension": "Extraversion", "score": number 0-100, "trait_description": string},
    {"name": "Morality / Honesty", "dimension": "Agreeableness", "score": number 0-100, "trait_description": string},
    {"name": "Trust", "dimension": "Agreeableness", "score": number 0-100, "trait_description": string},
    {"name": "Anxiety", "dimension": "Neuroticism", "score": number 0-100, "trait_description": string},
    {"name": "Vulnerability", "dimension": "Neuroticism", "score": number 0-100, "trait_description": string},
    {"name": "Self-Consciousness", "dimension": "Neuroticism", "score": number 0-100, "trait_description": string}
  ]
}

USER ENTRY DATA:
${textToAnalyze}
`;

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.8
        }
      });

      const responseText = response.text || "{}";
      const parsed = JSON.parse(responseText);

      const snapshot = {
        id: `snap_${Date.now()}`,
        entry_id: `entry_${entry_date || new Date().toISOString().split("T")[0]}`,
        snapshot_date: entry_date || new Date().toISOString().split("T")[0],
        openness: parsed.openness ?? 75,
        conscientiousness: parsed.conscientiousness ?? 60,
        extraversion: parsed.extraversion ?? 45,
        agreeableness: parsed.agreeableness ?? 55,
        neuroticism: parsed.neuroticism ?? 65,
        detected_mood: parsed.detected_mood || "Restless & Reflective",
        observed_word: (parsed.observed_word || "BECOMING").toString().toUpperCase().slice(0, 24),
        burnout_risk: parsed.burnout_risk || "Moderate",
        self_sabotage_alert: parsed.self_sabotage_alert || "Trying to optimize everything before allowing peace of mind.",
        contradiction_callout: parsed.contradiction_callout || "Desiring spontaneous freedom while agonizing over unfinished checkboxes.",
        ai_feedback: parsed.ai_feedback || "You're doing that thing again where you intellectualize your exhaustion instead of going to bed.",
        micro_dare: parsed.micro_dare || "Leave one high-stakes task completely untouched tomorrow until after 2 PM.",
        sub_traits: parsed.sub_traits || []
      };

      // Store snapshot in history
      ar.ud.personalitySnapshots.unshift(snapshot);
      if (ar.ud.personalitySnapshots.length > 50) ar.ud.personalitySnapshots.pop();
      saveData(db);

      return res.json(snapshot);
    } catch (err: any) {
      console.error("Gemini API error, falling back to local diagnostic engine:", err.message);
    }
  }

  // Local heuristic engine (fallback when Gemini doesn't answer).
  const fallbackSnapshot = buildLocalDiagnosticSnapshot({ entry_date, evening_notes });

  ar.ud.personalitySnapshots.unshift(fallbackSnapshot);
  if (ar.ud.personalitySnapshots.length > 50) ar.ud.personalitySnapshots.pop();
  saveData(db);

  res.json(fallbackSnapshot);
});

// ================= INTERPERSONAL RELATIONSHIP DIAGNOSTIC =================
// The Intent's other half: relationship-with-OTHERS analysis from the user's own DM
// threads. Privacy model: only threads involving the requesting user are read
// (same filter as /api/inbox/threads); nothing about anyone else's private
// conversations is touched, and results are returned only to the user whose
// DMs they are. Architecture mirrors /api/diagnose: Gemini path behind the
// AI-consent gate, local heuristic fallback otherwise. No external calls.

type RelationshipType = 'romantic' | 'friendly' | 'professional' | 'family';

interface InterpersonalInsight {
  partnerId: string;
  partnerUsername: string;
  relationship_type: RelationshipType;
  confidence: 'low' | 'medium' | 'high';
  message_count: number;
  days_active: number;
  initiation_balance: number;
  warmth: number;
  tension: number;
  avg_reply_hours_you: number | null;
  avg_reply_hours_them: number | null;
  insight: string;
  analyzed_at: string;
}

const clamp100 = (n: number) => Math.max(5, Math.min(98, Math.round(n)));

function threadFeatures(userId: string, msgs: DmMessage[]) {
  const sorted = [...msgs].sort((a, b) => a.created_at.localeCompare(b.created_at));
  let myInit = 0, theirInit = 0, lastT = -Infinity;
  for (const m of sorted) {
    const t = Date.parse(m.created_at);
    if (!isFinite(t)) continue;
    if (t - lastT > 8 * 3600 * 1000) {
      if (m.fromId === userId) myInit++; else theirInit++;
    }
    lastT = t;
  }
  const convos = myInit + theirInit;
  const replyYou: number[] = [], replyThem: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1], cur = sorted[i];
    if (prev.fromId === cur.fromId) continue;
    const gap = Date.parse(cur.created_at) - Date.parse(prev.created_at);
    if (!isFinite(gap) || gap < 0 || gap > 24 * 3600 * 1000) continue;
    (cur.fromId === userId ? replyYou : replyThem).push(gap / 3600000);
  }
  const med = (a: number[]) =>
    a.length ? Math.round(a.sort((x, y) => x - y)[Math.floor(a.length / 2)] * 10) / 10 : null;
  const days = new Set(sorted.map((m) => (m.created_at || '').slice(0, 10)));
  return {
    sorted,
    initiation_balance: convos > 0 ? Math.round((100 * myInit) / convos) : 50,
    avg_reply_hours_you: med(replyYou),
    avg_reply_hours_them: med(replyThem),
    days_active: days.size,
  };
}

function classifyRelationshipHeuristic(allText: string): { type: RelationshipType; confidence: 'low' | 'medium' | 'high' } {
  const t = allText.toLowerCase();
  const rx = (patterns: RegExp[]) => patterns.reduce((n, p) => n + (t.match(p)?.length || 0), 0);
  const romantic = rx([/\b(babe|baby|bae|sweetheart|honey|darling)\b/g, /love you/g, /miss you/g, /\bxoxo\b/g, /\bkiss(es)?\b/g, /date night/g, /❤️|💋|💕|😘/g]);
  const family = rx([/\b(mom|dad|mommy|daddy|mama|papa|nana|grandma|grandpa|brother|sister|aunt|uncle|cousin)\b/g, /my (mother|father)/g]);
  const professional = rx([/\b(meeting|deadline|deliverable|invoice|standup|roadmap|okr|kpi|client)\b/g, /action item/g, /circle back/g, /touch base/g, /per my last/g]);
  const scores: [RelationshipType, number][] = [['romantic', romantic], ['family', family], ['professional', professional]];
  scores.sort((a, b) => b[1] - a[1]);
  if (scores[0][1] === 0) return { type: 'friendly', confidence: 'low' };
  const confidence = scores[0][1] >= 5 && scores[0][1] > 2 * scores[1][1] ? 'high' : scores[0][1] >= 2 ? 'medium' : 'low';
  return { type: scores[0][0], confidence };
}

function warmthTensionHeuristic(allText: string, msgCount: number) {
  const t = allText;
  const emojiCount = (t.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu) || []).length;
  const affection = (t.toLowerCase().match(/\b(love|thanks|thank you|haha|lol|yay|awesome|great|appreciate|congrats|proud of you)\b/g) || []).length;
  const exclaims = (t.match(/!/g) || []).length;
  const tensionMarks = (t.toLowerCase().match(/we need to talk|whatever\b|\bfine\.|\bk\.|calm down|you always|you never|actually\?|wow\.|okay then|not my problem|do whatever you want/g) || []).length;
  const capsWords = (t.match(/\b[A-Z]{3,}\b/g) || []).length;
  const perMsg = msgCount || 1;
  const warmth = clamp100(50 + Math.min(20, (emojiCount / perMsg) * 12) + Math.min(15, (affection / perMsg) * 10) + Math.min(10, (exclaims / perMsg) * 8) - Math.min(25, (tensionMarks / perMsg) * 30));
  const tension = clamp100(Math.min(95, (tensionMarks / perMsg) * 60 + (capsWords / perMsg) * 25));
  return { warmth, tension, tensionMarks };
}

function insightForHeuristic(
  username: string, type: RelationshipType, f: ReturnType<typeof threadFeatures>,
  warmth: number, tension: number, tensionMarks: number, msgCount: number
): string {
  if (msgCount < 4) return `Not enough messages with ${username} yet to read this one — keep talking and check back.`;
  const typeLines: Record<RelationshipType, string> = {
    romantic: 'This reads romantic — high voltage, low chill.',
    family: 'Family thread — the love is structural, the khaos is inherited.',
    professional: 'Professional channel — signal over small talk.',
    friendly: 'Friendship frequency detected.',
  };
  const signals: string[] = [];
  if (tension >= 60) signals.push(`There's static in the line — about ${tensionMarks} sharp edge${tensionMarks === 1 ? '' : 's'} in recent messages. Worth a real conversation, not a text thread.`);
  if (f.initiation_balance >= 70) signals.push(`You start ${f.initiation_balance}% of the conversations here — you're the engine of this ${type === 'family' ? 'family line' : type === 'professional' ? 'working dynamic' : type + 'ship'}. Make sure it's reciprocated, not just tolerated.`);
  else if (f.initiation_balance <= 30) signals.push(`They do most of the reaching out (${100 - f.initiation_balance}% initiation). You're the mysterious one here — or just bad at texting back.`);
  if (f.avg_reply_hours_you != null && f.avg_reply_hours_them != null && f.avg_reply_hours_them > 6 && f.avg_reply_hours_them > 3 * f.avg_reply_hours_you)
    signals.push(`You reply in ~${f.avg_reply_hours_you}h on average; they take ~${f.avg_reply_hours_them}h. The energy asymmetry is showing.`);
  if (warmth >= 70) signals.push(type === 'professional' ? 'Professional but human — rare combo. The warmth is doing quiet work.' : 'Genuinely warm thread. This one is load-bearing — protect it.');
  else if (warmth <= 35 && type === 'professional') signals.push('All business, no banter. Efficient. Possibly a robot. (It is not a robot.)');
  if (f.initiation_balance >= 40 && f.initiation_balance <= 60 && warmth >= 60 && tension < 50)
    signals.push('Beautifully balanced — you both show up. This is what healthy looks like.');
  const picked = signals.slice(0, 1);
  return `${typeLines[type]}${picked.length ? ' ' + picked[0] : ''}`;
}

app.post('/api/diagnose/interpersonal', requireAuth, async (req, res) => {
  const ar = req as AuthedRequest;
  const userId = ar.userId;
  const analyzed_at = new Date().toISOString();

  // Group the requesting user's own DM threads by partner. Nobody else's
  // conversations are ever read here.
  const byPartner = new Map<string, DmMessage[]>();
  for (const m of db.dmMessages || []) {
    if (m.fromId !== userId && m.toId !== userId) continue;
    const partnerId = m.fromId === userId ? m.toId : m.fromId;
    if (!byPartner.has(partnerId)) byPartner.set(partnerId, []);
    byPartner.get(partnerId)!.push(m);
  }

  const threads = [...byPartner.entries()]
    .map(([partnerId, msgs]) => {
      const f = threadFeatures(userId, msgs);
      const last = f.sorted[f.sorted.length - 1];
      const acct = db.accounts.find((a) => a.id === partnerId);
      const partnerUsername = acct?.username || (last.fromId === partnerId ? last.fromUsername : last.toUsername) || 'unknown';
      const allText = f.sorted.map((m) => m.text).join('\n');
      return { partnerId, partnerUsername, msgs: f.sorted, features: f, allText, message_count: f.sorted.length };
    })
    .filter((t) => t.message_count > 0)
    .sort((a, b) => b.message_count - a.message_count)
    .slice(0, 25);

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && aiConsentGranted(req) && threads.length > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const threadBlocks = threads.slice(0, 12).map((t) => {
        const convo = t.msgs.slice(-30).map((m) => `${m.fromId === userId ? 'YOU' : 'THEM'}: ${m.text}`.slice(0, 400)).join('\n');
        return `--- @${t.partnerUsername} ---\n${convo.slice(0, 2500)}`;
      }).join('\n\n');
      const prompt = `
You are the "Intent Relationship-with-Others Diagnostic Engine" inside the planner companion app "2027 Life OS: Off*Script (Khaos Year Edition)".
THE PHILOSOPHY: "Boredom=Death". Your persona is DIRECT, WITTY, SASSY, GROUNDED, UNAPOLOGETICALLY HONEST. Zero toxic positivity.
For EACH contact below, classify the relationship and read its health from the DM thread (YOU = the app user).
Return a JSON array, one object per contact, matching this exact structure:
[{"partnerUsername": string, "relationship_type": "romantic"|"friendly"|"professional"|"family", "confidence": "low"|"medium"|"high", "warmth": number 0-100, "tension": number 0-100, "insight": string (1-2 punchy, sassy sentences: the relationship type read plus the single sharpest observation about warmth, tension, or initiation balance)}]
THREADS:
${threadBlocks}`;
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json', temperature: 0.7 },
      });
      const parsed = JSON.parse(response.text || '[]');
      const arr: any[] = Array.isArray(parsed) ? parsed : [];
      const byName = new Map(arr.map((p: any) => [String(p.partnerUsername || '').toLowerCase(), p]));
      const insights: InterpersonalInsight[] = threads.map((t) => {
        const g = byName.get(t.partnerUsername.toLowerCase()) || {};
        const { warmth, tension } = warmthTensionHeuristic(t.allText, t.message_count);
        const cls = classifyRelationshipHeuristic(t.allText);
        return {
          partnerId: t.partnerId,
          partnerUsername: t.partnerUsername,
          relationship_type: (['romantic', 'friendly', 'professional', 'family'].includes(g.relationship_type) ? g.relationship_type : cls.type) as RelationshipType,
          confidence: (['low', 'medium', 'high'].includes(g.confidence) ? g.confidence : cls.confidence) as 'low' | 'medium' | 'high',
          message_count: t.message_count,
          days_active: t.features.days_active,
          initiation_balance: t.features.initiation_balance,
          warmth: typeof g.warmth === 'number' ? clamp100(g.warmth) : warmth,
          tension: typeof g.tension === 'number' ? clamp100(g.tension) : tension,
          avg_reply_hours_you: t.features.avg_reply_hours_you,
          avg_reply_hours_them: t.features.avg_reply_hours_them,
          insight: typeof g.insight === 'string' && g.insight ? g.insight : insightForHeuristic(t.partnerUsername, cls.type, t.features, warmth, tension, 0, t.message_count),
          analyzed_at,
        };
      });
      return res.json({ insights, analyzed_at });
    } catch (err: any) {
      console.error('Gemini interpersonal error, falling back to local engine:', err.message);
    }
  }

  // Local heuristic fallback — no consent needed, everything on-device.
  const insights: InterpersonalInsight[] = threads.map((t) => {
    const cls = classifyRelationshipHeuristic(t.allText);
    const { warmth, tension, tensionMarks } = warmthTensionHeuristic(t.allText, t.message_count);
    return {
      partnerId: t.partnerId,
      partnerUsername: t.partnerUsername,
      relationship_type: cls.type,
      confidence: cls.confidence,
      message_count: t.message_count,
      days_active: t.features.days_active,
      initiation_balance: t.features.initiation_balance,
      warmth,
      tension,
      avg_reply_hours_you: t.features.avg_reply_hours_you,
      avg_reply_hours_them: t.features.avg_reply_hours_them,
      insight: insightForHeuristic(t.partnerUsername, cls.type, t.features, warmth, tension, tensionMarks, t.message_count),
      analyzed_at,
    };
  });
  res.json({ insights, analyzed_at });
});

// ================= AI CONSENT (Google Gemini) =================
// The remaining Gemini-backed routes (/api/diagnose and
// /api/diagnose/interpersonal, plus the Snoopster handoff) require the client to
// send `X-AI-Consent: granted`. That header is only sent after the user
// explicitly accepts the in-app Google Gemini consent screen. Without it
// the call is refused and the client falls back to its non-Gemini behavior.
// Declining never blocks the app.
// (The AI Studio media lab was removed 2026-11-25 per Amber — the app no
// longer provides its own AI; everyone has one on their phone.)

const AI_CONSENT_HEADER = 'x-ai-consent';

function aiConsentGranted(req: express.Request): boolean {
  return String(req.headers[AI_CONSENT_HEADER] || '').toLowerCase() === 'granted';
}

function requireAiConsent(res: express.Response) {
  return res.status(403).json({
    error: "Google Gemini needs your OK first — grant consent in the app to use AI features.",
    code: 'AI_CONSENT_REQUIRED'
  });
}

// Vite middleware in development & static serve in production
async function setupViteAndListen() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // Perf: Vite emits JS/CSS under /assets with content hashes in the
    // filename, so those files are immutable — cache them for a year.
    // Everything else (index.html, PWA icons, buddy images) keeps the
    // default revalidation behaviour, and the SPA fallback below is
    // explicitly no-cache so deploys reach users immediately.
    const hashedAssets = { maxAge: "1y", immutable: true };
    app.use("/off-script-life-os/assets", express.static(path.join(distPath, "assets"), hashedAssets));
    app.use(express.static(distPath));
    // The web bundle is built with Vite base '/off-script-life-os/'
    // (GitHub Pages), so its asset URLs live under that prefix. Serve the
    // same dist under the prefix too — otherwise asset requests fall
    // through to the SPA fallback below, get index.html back instead of
    // JS/CSS, and the page renders blank.
    app.use("/off-script-life-os", express.static(distPath));
    app.get("*", (req, res) => {
      res.set("Cache-Control", "no-cache");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`2027 Life OS Server running on port ${PORT}`);
  });
}

setupViteAndListen();
