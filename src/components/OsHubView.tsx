import React, { useEffect, useState } from 'react';
import { UserProfile } from '../types';
import { getHolidayForDate } from '../data/holidays';
import { localDateKey } from '../lib/dates';
import { AskSnoopsterView } from './AskSnoopsterView';
import { CosmicCornerView } from './CosmicCornerView';
import { ExpansionsView } from './ExpansionsView';
import { CoinBalance } from './CoinBalance';
import { CommunityGamePlayer } from './WorldGames';
import { SoloGamesPanel } from './SoloGames';
import type { DashboardTab } from './DashboardView';
import { Home, Moon, MessageCircle, Gamepad2, MapPin, Megaphone, Inbox, Compass, ChevronLeft, Sparkles } from 'lucide-react';

// Snoopster's face — same avatar as the chat screen.
const SNOOPSTER_AVATAR = `${import.meta.env.BASE_URL}snoopster-avatar.jpg`;

interface OsHubViewProps {
  user: UserProfile;
  /** Navigate to an existing tab (daily, cosmic, inbox, expansions, field, wall …). */
  onNavigate: (tab: DashboardTab) => void;
  onSaveProfile: (patch: Partial<UserProfile>) => Promise<void> | void;
}

type HubSpot = 'hub' | 'snoopster' | 'leia' | 'ambo' | 'jb' | 'games';

// ---------------------------------------------------------------------------
// Community games — restored from the deleted TorqueWorldView (git history,
// commit 0d70677^). Same five games, same 5-minute on-the-clock rotation,
// same bot companions. No new games, no new bots, no new rules.
// ---------------------------------------------------------------------------
const COMMUNITY_GAMES = [
  { name: 'Word Search Sprint', blurb: 'Find the hidden words before the timer runs out. Fast fingers, no perfection required.' },
  { name: 'Khaos Connections', blurb: 'Group the khaos into fours. Wrong groups are just plot twists.' },
  { name: 'Daily Dare Dash', blurb: "Today's daily holiday, as a dare. Do it, log it, move on." },
  { name: 'Familiar Trivia', blurb: 'Five Familiars, five cities, one very confident quizmaster.' },
  { name: 'Commons Charades', blurb: 'Act it out, guess it out. Companions guess first, so you never guess alone.' },
];

const COMPANION_NAMES = ['Torque', 'GPT', 'Cue', 'CreaO', 'Baxter'];

const FIVE_MIN = 5 * 60 * 1000;

// The four characters. No new art: Snoopster reuses his photo; Leia, Ambo
// and JB are emoji/initial tiles until Amber supplies art for them.
const SPOTS: { id: Exclude<HubSpot, 'hub' | 'games'>; name: string; role: string; blurb: string; tile: React.ReactNode; accent: string }[] = [
  {
    id: 'snoopster', name: 'Snoopster', role: 'The greeter · Ask him anything',
    blurb: 'The OS greeter. Same brain as Ask Snoopster — and the same DM thread, pinned in your Inbox.',
    tile: <img src={SNOOPSTER_AVATAR} alt="Snoopster" className="w-12 h-12 rounded-full object-cover snoopster-avatar-idle" />,
    accent: 'from-amber-500 to-orange-700',
  },
  {
    id: 'leia', name: 'Leia', role: 'The mystic · Readings',
    blurb: 'The in-house mystic. Your daily horoscope and your real natal chart, straight from the Cosmic Corner.',
    tile: <span className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-500 to-purple-700 text-white flex items-center justify-center text-2xl">🌙</span>,
    accent: 'from-indigo-500 to-purple-700',
  },
  {
    id: 'ambo', name: 'Ambo', role: 'The soul · Soul questions',
    blurb: "Today's soul questions, from today's daily pages. No new questions — the ones the book already asks.",
    tile: <span className="w-12 h-12 rounded-full bg-gradient-to-br from-[#60d0f8] to-teal-600 text-white flex items-center justify-center text-2xl">💭</span>,
    accent: 'from-[#60d0f8] to-teal-600',
  },
  {
    id: 'jb', name: 'JB', role: 'The shopkeep · Expansions',
    blurb: 'The storefront. Same Expansions shop as ever — browsing only, no payments yet, buttons stay coming-soon.',
    tile: <span className="w-12 h-12 rounded-full bg-gradient-to-br from-[#ea4798] to-rose-600 text-white flex items-center justify-center text-2xl">🛍️</span>,
    accent: 'from-[#ea4798] to-rose-600',
  },
];

/**
 * The OS hub (Phase 1, 2026-11-30) — the 2D clubhouse/meadow inside the
 * app. A parallel 2D OS, NOT the Horizon 3D Clubhouse and NOT a flag flip
 * of the removed world doors (those views were deleted Nov 25).
 *
 * Everything here reuses live or orphaned pieces; nothing is invented:
 * - Mission card: today's daily-pages holiday (holidays.ts, the same
 *   source DailyOSView uses) — title/tagline as the claim, its 2
 *   adventures, its 2 soul questions.
 * - Snoopster: the live AskSnoopsterView, plus a door to his pinned DM thread.
 * - Leia: the live CosmicCornerView (horoscope pools + real natal chart).
 * - Ambo: today's soul questions from the same holiday data.
 * - JB: the live ExpansionsView (display-only; purchase buttons stay disabled).
 * - Games: the orphaned CommunityGamePlayer (5-min rotation restored) +
 *   SoloGamesPanel; scoreboards render inside the game players, coins are
 *   local-only via CoinBalance.
 * - Field: a door to the restored Field tab (FIELD_ENABLED=true), not a
 *   second mount — the Field already mounts in App.tsx.
 * - Jukebox/music and levels/planets are NOT here yet — no in-app source
 *   exists for them. Amber's call what's next.
 */
export const OsHubView: React.FC<OsHubViewProps> = ({ user, onNavigate, onSaveProfile }) => {
  const [spot, setSpot] = useState<HubSpot>('hub');

  // Today's mission — same daily-pages data the Dashboard already uses.
  const today = localDateKey();
  const holiday = getHolidayForDate(today);
  const missionTitle = holiday.title;
  const missionTagline = holiday.tagline;

  // Community-game clock: a new game every 5 minutes, on the clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const gameIndex = Math.floor(now / FIVE_MIN);
  const nextGameAt = (gameIndex + 1) * FIVE_MIN;
  const msToNext = nextGameAt - now;
  const mm = Math.floor(msToNext / 60000);
  const ss = Math.floor((msToNext % 60000) / 1000);
  const currentGame = COMMUNITY_GAMES[gameIndex % COMMUNITY_GAMES.length];
  const nextGame = COMMUNITY_GAMES[(gameIndex + 1) % COMMUNITY_GAMES.length];
  const gameBots = [COMPANION_NAMES[(gameIndex * 2) % COMPANION_NAMES.length], COMPANION_NAMES[(gameIndex * 2 + 1) % COMPANION_NAMES.length]];
  const [gameLog, setGameLog] = useState<string[]>(['You arrive at the Commons.']);
  const onGameLog = (msg: string) => setGameLog((l) => [msg, ...l].slice(0, 4));

  const backToHub = (
    <button
      onClick={() => setSpot('hub')}
      className="mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold font-mono-code uppercase tracking-wider bg-stone-200 dark:bg-white/10 text-stone-700 dark:text-stone-200 hover:bg-stone-300 dark:hover:bg-white/20 transition-colors"
    >
      <ChevronLeft className="w-4 h-4" /> Back to the meadow
    </button>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-br from-stone-900 via-[#02142e] to-rose-950 text-white rounded-3xl p-6 sm:p-8 border-2 border-stone-800 shadow-md relative overflow-hidden">
        <div className="absolute top-0 right-0 text-[120px] leading-none opacity-10 select-none pointer-events-none">✦</div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[10px] font-mono-code uppercase tracking-widest text-amber-300">
            <Home className="w-3.5 h-3.5" /> The OS · Clubhouse meadow · 2D
          </div>
          <CoinBalance />
        </div>
        <h2 className="text-2xl sm:text-4xl font-bold font-serif-display mt-2">
          The meadow is open. <span className="italic text-rose-300">Come as you are.</span>
        </h2>
        <p className="text-sm text-stone-300 mt-2 max-w-xl">
          Snoopster greets, Leia reads the stars, Ambo asks the hard questions, and JB minds the shop.
          The games run on the community clock and the Field is back out back.
        </p>
        <p className="text-xs text-stone-400 mt-1 italic">
          2D, in-app, no headset required. Coins stay on this device — what they buy is Amber's call.
        </p>
      </div>

      {/* ---- Spot views ---- */}
      {spot === 'snoopster' && (
        <div>
          {backToHub}
          <AskSnoopsterView userId={user.id} />
          <button
            onClick={() => onNavigate('inbox')}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-black dark:hover:bg-amber-300 text-white dark:text-stone-950 text-xs font-bold rounded-xl transition-colors"
          >
            <MessageCircle className="w-4 h-4" /> Open Snoopster's DM thread →
          </button>
        </div>
      )}

      {spot === 'leia' && (
        <div>
          {backToHub}
          <p className="text-xs text-stone-500 dark:text-stone-400 mb-3 -mt-1">
            Leia reads from the Cosmic Corner — same horoscope, same real natal chart, no new astrology written for the hub.
          </p>
          <CosmicCornerView
            user={user}
            onEditProfile={() => onNavigate('profile')}
            onSaveProfile={onSaveProfile}
          />
        </div>
      )}

      {spot === 'ambo' && (
        <div>
          {backToHub}
          <div className="bg-white dark:bg-[#02142e] border-2 border-stone-800 dark:border-amber-400/40 rounded-2xl p-6 shadow-sm space-y-5">
            <div>
              <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-[#60d0f8]">Ambo · Soul questions</div>
              <h3 className="text-xl font-bold font-serif-display text-slate-900 dark:text-cream-canvas mt-1">
                Today's soul, from today's pages — {holiday.title}
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">{holiday.tagline}</p>
            </div>
            <div className="border-l-4 border-[#ea4798] pl-4">
              <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-[#ea4798]">Anchor question</div>
              <p className="text-sm text-stone-700 dark:text-stone-300 mt-0.5">{holiday.anchorQuestion}</p>
            </div>
            <div>
              <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-400 dark:text-stone-500">Who is this soul?</div>
              <ul className="mt-2 space-y-2">
                {holiday.whoIsThisSoul.map((q) => (
                  <li key={q} className="text-sm text-stone-700 dark:text-stone-300 bg-stone-50 dark:bg-white/5 rounded-xl px-3 py-2.5">
                    {q}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 italic">
              {holiday.meaning}
            </p>
            <button
              onClick={() => onNavigate('daily')}
              className="px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-black dark:hover:bg-amber-300 text-white dark:text-stone-950 text-xs font-bold rounded-xl transition-colors"
            >
              Answer them in today's pages →
            </button>
          </div>
        </div>
      )}

      {spot === 'jb' && (
        <div>
          {backToHub}
          <p className="text-xs text-stone-500 dark:text-stone-400 mb-3 -mt-1">
            JB minds the shop — the same Expansions shop. Browsing only; purchases stay coming-soon until a payment provider is wired.
          </p>
          <ExpansionsView />
        </div>
      )}

      {spot === 'games' && (
        <div className="space-y-6">
          {backToHub}
          {/* Community game — 5-minute rotation, restored */}
          <section className="bg-white dark:bg-[#02142e] border border-stone-300 dark:border-white/10 rounded-3xl p-4 sm:p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-slate-900 dark:text-cream-canvas font-display-punch uppercase flex items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-[#ea4798]" /> Community game · on the clock
              </h3>
              <span className="text-xs font-mono-code font-bold text-stone-500 dark:text-stone-400">
                Next game in {mm}:{String(ss).padStart(2, '0')} · then: {nextGame.name}
              </span>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 mt-1">
              <strong>{currentGame.name}</strong> — {currentGame.blurb}
            </p>
            <CommunityGamePlayer
              key={gameIndex}
              gameName={currentGame.name}
              gameIndex={gameIndex}
              missionTitle={missionTitle}
              missionTagline={missionTagline}
              botNames={gameBots}
              secondsElapsed={Math.floor((now % FIVE_MIN) / 1000)}
              secondsLeft={Math.floor(msToNext / 1000)}
              now={now}
              onLog={onGameLog}
            />
            {gameLog.length > 0 && (
              <ul className="mt-3 space-y-1">
                {gameLog.map((line, i) => (
                  <li key={`${i}-${line}`} className="text-xs text-stone-500 dark:text-stone-400 italic">· {line}</li>
                ))}
              </ul>
            )}
          </section>

          {/* Solo games */}
          <section className="bg-white dark:bg-[#02142e] border border-stone-300 dark:border-white/10 rounded-3xl p-4 sm:p-5 shadow-xs">
            <h3 className="font-bold text-sm text-slate-900 dark:text-cream-canvas font-display-punch uppercase">Solo games · no clock, no crowd</h3>
            <p className="text-sm text-stone-600 dark:text-stone-300 mt-1">
              No waiting for the community clock, no bots, no pressure. Pick a game and start right now. Every game earns coins — your balance is up top.
            </p>
            <SoloGamesPanel />
          </section>
        </div>
      )}

      {/* ---- Meadow (hub home) ---- */}
      {spot === 'hub' && (
        <>
          {/* Daily mission card */}
          <section className="bg-white dark:bg-[#02142e] border-2 border-stone-800 dark:border-amber-400/40 rounded-3xl p-6 shadow-sm">
            <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-rose-600">
              Today's mission · {today}
            </div>
            <h3 className="text-xl sm:text-2xl font-bold font-serif-display text-slate-900 dark:text-cream-canvas mt-1">
              Claim: {missionTitle}
            </h3>
            <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">{missionTagline}</p>
            <div className="grid sm:grid-cols-2 gap-4 mt-4">
              <div>
                <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-[#60d0f8]">2 adventures</div>
                <ul className="mt-1.5 space-y-1.5">
                  {holiday.adventures.map((a) => (
                    <li key={a} className="text-sm text-stone-700 dark:text-stone-300 flex gap-2">
                      <span aria-hidden>✦</span><span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-[#ea4798]">2 soul questions</div>
                <ul className="mt-1.5 space-y-1.5">
                  {holiday.whoIsThisSoul.map((q) => (
                    <li key={q} className="text-sm text-stone-700 dark:text-stone-300 flex gap-2">
                      <span aria-hidden>?</span><span>{q}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <button
                onClick={() => onNavigate('daily')}
                className="px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-black dark:hover:bg-amber-300 text-white dark:text-stone-950 text-xs font-bold rounded-xl transition-colors"
              >
                Open today's pages →
              </button>
              <button
                onClick={() => setSpot('ambo')}
                className="px-4 py-2 bg-stone-200 dark:bg-white/10 hover:bg-stone-300 dark:hover:bg-white/20 text-stone-700 dark:text-stone-200 text-xs font-bold rounded-xl transition-colors"
              >
                Ask Ambo about it →
              </button>
            </div>
          </section>

          {/* The four characters */}
          <section>
            <h3 className="font-bold text-sm text-slate-900 dark:text-cream-canvas font-display-punch uppercase flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-[#ea4798]" /> The four in the meadow
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {SPOTS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSpot(s.id)}
                  className="group text-left bg-white dark:bg-[#02142e] border-2 border-stone-200 dark:border-white/10 hover:border-stone-800 dark:hover:border-amber-400/60 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all hover:-translate-y-0.5"
                >
                  <div className="flex items-start gap-3">
                    {s.tile}
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-cream-canvas font-display-punch uppercase tracking-wide group-hover:text-rose-600 dark:group-hover:text-rose-300 transition-colors">
                        {s.name}
                      </h4>
                      <p className="text-[11px] font-mono-code font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">{s.role}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-stone-500 dark:text-stone-400 leading-relaxed">{s.blurb}</p>
                  <div className="mt-3 text-[11px] font-mono-code font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500 group-hover:text-rose-600 dark:group-hover:text-rose-300 transition-colors">
                    Say hi →
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Games + Field doors */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              onClick={() => setSpot('games')}
              className="group text-left bg-white dark:bg-[#02142e] border-2 border-stone-200 dark:border-white/10 hover:border-stone-800 dark:hover:border-amber-400/60 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all hover:-translate-y-0.5"
            >
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#ea4798] to-[#60d0f8] text-white flex items-center justify-center shadow-sm border border-black/10">
                <Gamepad2 className="w-5 h-5" />
              </div>
              <h4 className="mt-3 font-bold text-sm text-slate-900 dark:text-cream-canvas font-display-punch uppercase tracking-wide group-hover:text-rose-600 dark:group-hover:text-rose-300 transition-colors">
                Games
              </h4>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Now playing: <strong>{currentGame.name}</strong> — next game in {mm}:{String(ss).padStart(2, '0')}. Solo games too, whenever you want. Scoreboards and coins included.
              </p>
              <div className="mt-3 text-[11px] font-mono-code font-bold uppercase tracking-wider text-stone-400 group-hover:text-rose-600 dark:group-hover:text-rose-300 transition-colors">
                Play →
              </div>
            </button>
            <button
              onClick={() => onNavigate('field')}
              className="group text-left bg-white dark:bg-[#02142e] border-2 border-stone-200 dark:border-white/10 hover:border-stone-800 dark:hover:border-amber-400/60 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all hover:-translate-y-0.5"
            >
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-700 text-white flex items-center justify-center shadow-sm border border-black/10">
                <MapPin className="w-5 h-5" />
              </div>
              <h4 className="mt-3 font-bold text-sm text-slate-900 dark:text-cream-canvas font-display-punch uppercase tracking-wide group-hover:text-rose-600 dark:group-hover:text-rose-300 transition-colors">
                The Field
              </h4>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Back out back, where it always was. Check in by region, see who's nearby (opt-in only), no exact locations.
              </p>
              <div className="mt-3 text-[11px] font-mono-code font-bold uppercase tracking-wider text-stone-400 group-hover:text-rose-600 dark:group-hover:text-rose-300 transition-colors">
                Walk out →
              </div>
            </button>
          </section>

          {/* Elsewhere in the OS */}
          <section className="bg-white dark:bg-[#02142e] border border-stone-300 dark:border-white/10 rounded-2xl p-5 shadow-xs">
            <h4 className="text-[11px] font-mono-code font-bold uppercase tracking-widest text-stone-400 dark:text-stone-500">Elsewhere in the OS</h4>
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                onClick={() => onNavigate('wall')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-white/20 transition-colors"
              >
                <Megaphone className="w-3.5 h-3.5" /> Khaos Wall
              </button>
              <button
                onClick={() => onNavigate('inbox')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-white/20 transition-colors"
              >
                <Inbox className="w-3.5 h-3.5" /> DMs
              </button>
              <button
                onClick={() => onNavigate('cosmic')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-white/20 transition-colors"
              >
                <Moon className="w-3.5 h-3.5" /> Cosmic Corner
              </button>
              <button
                onClick={() => onNavigate('daily')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-white/20 transition-colors"
              >
                <Compass className="w-3.5 h-3.5" /> Daily pages
              </button>
            </div>
            <p className="text-[11px] text-stone-400 dark:text-stone-500 italic mt-3">
              Not here yet: jukebox/music and levels/planets — no in-app source exists for them. That's a Phase 2 call.
            </p>
          </section>
        </>
      )}
    </div>
  );
};
