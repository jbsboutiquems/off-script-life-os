/**
 * Zodiacs (zodiacs.org) hosted MCP client — server-side only.
 *
 * Amber, Dec 14, 2026: add the horoscope part to the app. The hosted MCP
 * needs no key/account, but calls still go through this server so the
 * client never talks to a third party directly, arguments are validated
 * against an allowlist, and birth details are never stored or logged here.
 *
 * Privacy contract:
 * - Only the tools in ALLOWED_TOOLS can be called, with arguments built
 *   by server.ts from validated fields (never raw client passthrough).
 * - Birth date/time/place are forwarded for one calculation and dropped.
 *   Nothing is written to the data file, and nothing here logs arguments.
 * - Responses are scrubbed of echoed birth fields before they leave.
 * - Sign-level horoscopes (no personal data) may be cached in memory.
 */

const ENDPOINT = "https://zodiacs.org/mcp";
const PROTOCOL = "2025-11-25";
const TIMEOUT_MS = 15_000;

export const ZODIAC_SIGNS = [
  "aries", "taurus", "gemini", "cancer", "leo", "virgo",
  "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces",
] as const;
export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];

const ALLOWED_TOOLS = new Set([
  "get_horoscope",
  "get_sky",
  "get_personal_day",
  "get_natal_chart",
  "find_birthplace",
]);

export class ZodiacsError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "ZodiacsError";
    this.status = status;
  }
}

interface McpMessage {
  jsonrpc?: string;
  id?: number;
  result?: any;
  error?: { code?: number; message?: string };
}

/** One short-lived MCP session per call — stateless, nothing to leak. */
async function mcpCall(tool: string, args: Record<string, unknown>): Promise<any> {
  if (!ALLOWED_TOOLS.has(tool)) {
    throw new ZodiacsError("That sky tool is not on the allowlist.", 400);
  }
  let sequence = 0;
  let sessionId: string | null = null;

  const send = async (method: string, params: unknown, notification = false): Promise<any> => {
    const body: Record<string, unknown> = { jsonrpc: "2.0", method, params };
    const id = notification ? null : ++sequence;
    if (id !== null) body.id = id;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": PROTOCOL,
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;

    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "error",
      });
    } catch {
      throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
    }
    const returnedSession = res.headers.get("mcp-session-id");
    if (returnedSession && /^[\x21-\x7e]+$/.test(returnedSession)) {
      sessionId = returnedSession;
    }
    if (notification) {
      await res.text().catch(() => "");
      if (res.status !== 202 && !res.ok) {
        throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
      }
      return null;
    }
    if (!res.ok) {
      await res.text().catch(() => "");
      throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
    }
    const text = await res.text();
    const contentType = res.headers.get("content-type") || "";
    const candidates: string[] = [];
    if (contentType.includes("text/event-stream")) {
      for (const line of text.split("\n")) {
        if (line.startsWith("data:")) candidates.push(line.slice(5).trim());
      }
    } else {
      candidates.push(text);
    }
    for (const candidate of candidates) {
      let message: McpMessage;
      try {
        message = JSON.parse(candidate);
      } catch {
        continue;
      }
      if (message.id !== id) continue;
      if (message.error) {
        throw new ZodiacsError("The sky refused that question. Check the details and try again.", 422);
      }
      if (!message.result || typeof message.result !== "object") {
        throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
      }
      return message.result;
    }
    throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
  };

  const init = await send("initialize", {
    protocolVersion: PROTOCOL,
    capabilities: {},
    clientInfo: { name: "life-os-off-script", version: "1" },
  });
  if (!init?.capabilities?.tools) {
    throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
  }
  await send("notifications/initialized", {}, true);
  const result = await send("tools/call", { name: tool, arguments: args });
  if (result?.isError) {
    throw new ZodiacsError("The sky refused that question. Check the details and try again.", 422);
  }
  const structured = result?.structuredContent;
  if (structured && typeof structured === "object") {
    if (structured.ok === false) {
      throw new ZodiacsError("The sky refused that question. Check the details and try again.", 422);
    }
    return scrubBirthEcho(structured.data ?? structured);
  }
  // Fallback: JSON text content.
  const textPart = Array.isArray(result?.content)
    ? result.content.find((c: any) => c?.type === "text" && typeof c.text === "string")
    : null;
  if (textPart) {
    try {
      const parsed = JSON.parse(textPart.text);
      return scrubBirthEcho(parsed?.data ?? parsed);
    } catch {
      return { text: textPart.text };
    }
  }
  throw new ZodiacsError("Leia's sky line is quiet right now. Try again in a bit.");
}

/**
 * Zodiacs echoes birthDate/time/place back in some results. Those fields
 * never need to leave this server, so strip them at any depth.
 */
const BIRTH_ECHO_KEYS = new Set(["birthDate", "birthTime", "birthZone", "place"]);
export function scrubBirthEcho(value: any): any {
  if (Array.isArray(value)) return value.map(scrubBirthEcho);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      if (BIRTH_ECHO_KEYS.has(key)) continue;
      out[key] = scrubBirthEcho(v);
    }
    return out;
  }
  return value;
}

// ---------- Sign horoscope cache (no personal data in the key) ----------

const horoscopeCache = new Map<string, { at: number; data: any }>();
const CACHE_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 256;

export interface HoroscopeRequest {
  sign: ZodiacSign;
  date: string; // YYYY-MM-DD, caller's local day
  zone: string; // IANA
  focus: "general" | "love" | "career";
  period: "day" | "week";
}

export async function getSignHoroscope(req: HoroscopeRequest): Promise<any> {
  const key = [req.sign, req.date, req.zone, req.focus, req.period].join("|");
  const hit = horoscopeCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = await mcpCall("get_horoscope", {
    sign: req.sign,
    date: req.date,
    zone: req.zone,
    focus: req.focus,
    period: req.period,
  });
  if (horoscopeCache.size >= CACHE_MAX) horoscopeCache.clear();
  horoscopeCache.set(key, { at: Date.now(), data });
  return data;
}

export async function getSkyNow(zone: string): Promise<any> {
  return mcpCall("get_sky", { zone });
}

export interface BirthInput {
  birthDate: string;
  time?: string;
  zone?: string;
  latitude?: number;
  longitude?: number;
  place?: string;
}

/** Personal day reading. Birth input is used once, never stored/logged. */
export async function getPersonalDay(input: BirthInput & { date: string; currentZone: string }): Promise<any> {
  const args: Record<string, unknown> = {
    birthDate: input.birthDate,
    date: input.date,
    currentZone: input.currentZone,
  };
  if (input.time && input.zone) {
    args.time = input.time;
    args.zone = input.zone;
  }
  if (typeof input.latitude === "number" && typeof input.longitude === "number" && input.zone) {
    args.latitude = input.latitude;
    args.longitude = input.longitude;
    args.zone = input.zone;
  }
  return mcpCall("get_personal_day", args);
}

/**
 * Resolve a place name to coordinates/zone (city name only — never a
 * street address). Returns the input unchanged if it already has
 * coordinates or the place cannot be matched; callers then simply get a
 * reading without houses/rising rather than a guessed one.
 */
export async function resolveBirthplace(input: BirthInput): Promise<BirthInput> {
  if ((input.latitude !== undefined && input.longitude !== undefined) || !input.place) {
    return input;
  }
  const found = await mcpCall("find_birthplace", {
    place: input.place,
    date: input.birthDate,
  });
  const first = Array.isArray(found?.places) ? found.places[0] : null;
  if (!first) return input;
  return {
    ...input,
    latitude: first.latitude,
    longitude: first.longitude,
    zone: input.zone || first.timeZone,
  };
}

/** Natal chart from Zodiacs. */
export async function getNatalChart(rawInput: BirthInput): Promise<any> {
  const input = await resolveBirthplace(rawInput);
  const { latitude, longitude, zone } = input;
  const args: Record<string, unknown> = { birthDate: input.birthDate };
  if (input.time && zone) {
    args.time = input.time;
    args.zone = zone;
  } else if (zone) {
    args.zone = zone;
  }
  if (typeof latitude === "number" && typeof longitude === "number" && zone) {
    args.latitude = latitude;
    args.longitude = longitude;
  }
  const data = await mcpCall("get_natal_chart", args);
  // `time`/`zone` at the top level echo the birth moment/place zone.
  if (data && typeof data === "object") {
    delete data.time;
    delete data.zone;
    delete data.castFor;
  }
  return data;
}
