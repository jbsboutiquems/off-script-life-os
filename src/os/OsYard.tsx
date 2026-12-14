import React from 'react';
import { getHolidayForDate } from '../data/holidays';
import { localDateKey } from '../lib/dates';
import { arcDay, colorLevel, type OsState } from './osState';
import { AvatarBackdrop, AvatarFigure } from './AvatarCreator';

export type Resident = 'snoopster' | 'ambo' | 'jb' | 'leia';

/** The four homes. Flat, bold, solid — they never fade. */
const HOMES: { id: Resident; name: string; role: string; mark: string; bg: string; roof: string }[] = [
  { id: 'snoopster', name: 'Snoopster', role: 'Greeter · nose work', mark: '!', bg: '#007d7a', roof: '#005c5a' },
  { id: 'ambo', name: 'Ambo', role: 'Soul questions · Find Snoopster', mark: '*', bg: '#f01457', roof: '#b30e42' },
  { id: 'jb', name: 'JB', role: 'Shopkeep · ramp home', mark: '?', bg: '#0891b2', roof: '#155e75' },
  { id: 'leia', name: 'Leia', role: 'Mystic · the deck', mark: '☾', bg: '#6d28d9', roof: '#4c1d95' },
];

/**
 * 2D clubhouse yard, Christmas December dressing. The yard dressing
 * (sky, snow, tree, lights) desaturates with the player's color level;
 * homes and residents stay full color always.
 */
export const OsYard: React.FC<{ state: OsState; onResident: (r: Resident) => void; onAvatar: () => void }> = ({ state, onResident, onAvatar }) => {
  const c = colorLevel(state);
  const grey = `saturate(${Math.round(c * 100)}%)`;
  return (
    <section className="rounded-3xl overflow-hidden border-2 border-stone-800 shadow-md">
      <div className="relative px-4 pt-5 pb-4" style={{ background: 'linear-gradient(180deg,#0b2a4a 0%,#14532d 78%,#e7f5ee 78.2%,#ffffff 100%)', filter: grey }}>
        <div className="flex justify-between text-lg select-none" aria-hidden>
          <span>🎄✨</span><span className="hidden sm:inline">❄️ 🎁 ❄️</span><span>✨🎄</span>
        </div>
        <p className="text-center text-white font-serif-display italic text-base sm:text-xl mt-1 drop-shadow">
          This is not a productivity system. It is a mirror. Go do the thing.
        </p>
        <p className="text-center text-[11px] font-mono-code uppercase tracking-widest text-teal-100 mt-1">
          You are Ambo · Day {arcDay(state) + 1} of your arc · Color {Math.round(c * 100)}%
        </p>
        <div className="mx-auto mt-2 h-2 max-w-sm rounded-full bg-black/40 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${Math.round(c * 100)}%`, background: 'linear-gradient(90deg,#f01457,#007d7a)' }} />
        </div>
      </div>
      {/* Player + changing station — never fades */}
      <div className="flex items-end justify-center gap-4 px-4 pt-3 bg-[#fdf6ec] dark:bg-[#02142e]">
        <button onClick={onAvatar} aria-label="Open the changing station to change your look"
          className="group flex flex-col items-center hover:-translate-y-0.5 transition-transform">
          <span className="relative block rounded-2xl overflow-hidden border-2 border-stone-800/60 px-3 pt-2">
            <AvatarBackdrop background={state.avatar.background ?? 'gradient'} className="absolute inset-0 w-full h-full" />
            <span className="relative block">
              <AvatarFigure look={state.avatar} equipped={state.equippedItem} size={74} />
            </span>
          </span>
          <span className="text-[11px] font-mono-code font-bold uppercase text-[#f01457] group-hover:underline">That's you · tap to change your look</span>
        </button>
      </div>
      {/* Homes row — never fades */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-[#fdf6ec] dark:bg-[#02142e]">
        {HOMES.map((h) => (
          <button key={h.id} onClick={() => onResident(h.id)}
            className="group text-left rounded-2xl overflow-hidden border-2 border-stone-800/70 hover:-translate-y-0.5 transition-transform shadow-sm">
            <div className="h-3" style={{ background: h.roof }} />
            <div className="p-3 text-white" style={{ background: h.bg }}>
              <div className="text-3xl font-black leading-none">{h.mark}</div>
              <div className="font-display-punch uppercase font-bold text-sm mt-1">{h.name}</div>
              <div className="text-[11px] opacity-90">{h.role}</div>
              <div className="text-[11px] font-mono-code font-bold uppercase mt-2 group-hover:underline">Tap to visit →</div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};

/** Mission board: today's A1/A2/Q1/Q2, MARK DONE once, no backfilling. */
export const MissionBoard: React.FC<{ state: OsState; onMark: (slot: string) => void }> = ({ state, onMark }) => {
  const today = localDateKey();
  const holiday = getHolidayForDate(today);
  const done = state.missions[today] ?? [];
  const slots = [
    { id: 'A1', label: 'Adventure 1', text: holiday.adventures[0], xp: 15 },
    { id: 'A2', label: 'Adventure 2', text: holiday.adventures[1], xp: 15 },
    { id: 'Q1', label: 'Soul question 1', text: holiday.whoIsThisSoul[0], xp: 10 },
    { id: 'Q2', label: 'Soul question 2', text: holiday.whoIsThisSoul[1], xp: 10 },
  ].filter((s) => s.text);
  return (
    <section className="bg-white dark:bg-[#02142e] border-2 border-stone-800 dark:border-amber-400/40 rounded-3xl p-5 shadow-sm">
      <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-rose-600">
        Mission board · {today} · {holiday.title}
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">{holiday.tagline}</p>
      <ul className="mt-3 space-y-2">
        {slots.map((s) => {
          const isDone = done.includes(s.id);
          return (
            <li key={s.id} className="flex items-start gap-3 rounded-xl bg-stone-50 dark:bg-white/5 px-3 py-2.5">
              <span className="font-mono-code font-black text-xs mt-0.5 text-[#007d7a]">{s.id}</span>
              <span className={`flex-1 text-sm ${isDone ? 'line-through text-stone-400' : 'text-stone-700 dark:text-stone-200'}`}>
                <span className="block text-[10px] font-mono-code uppercase tracking-widest text-stone-400">{s.label} · {s.xp} XP · 1 ticket</span>
                {s.text}
              </span>
              <button disabled={isDone} onClick={() => onMark(s.id)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide ${isDone ? 'bg-stone-200 text-stone-400 dark:bg-white/10' : 'bg-[#f01457] text-white hover:bg-[#c40f47]'}`}>
                {isDone ? 'Done ✓' : 'Mark done'}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-stone-400 italic mt-3">
        ADVENTURES {state.adventures} | QUESTIONS {state.questions} · Yesterday locked at midnight — no backfilling, for anyone.
      </p>
    </section>
  );
};

/**
 * Leaderboards + the Optimizer's cloak. Display logic only: scores are
 * device-local until a server economy exists (stubbed honestly).
 */
export const LeaderboardCloak: React.FC<{ state: OsState; playerName: string }> = ({ state, playerName }) => {
  const now = new Date();
  const cloakDay = new Date(now.getFullYear(), 11, 31);
  const daysLeft = Math.max(0, Math.ceil((cloakDay.getTime() - now.getTime()) / 86400000));
  const rows = [
    { name: playerName || 'Ambo', tickets: state.tickets, you: true },
  ];
  return (
    <section className="bg-stone-900 text-white rounded-3xl p-5 border-2 border-stone-800 shadow-sm">
      <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-amber-300">Khaos Kontenders · All-Time tickets</div>
      <div className="flex items-center gap-4 mt-3">
        <div className="text-5xl" aria-hidden>🧥</div>
        <div>
          <p className="font-serif-display text-lg">The Optimizer's cloak is still empty.</p>
          <p className="text-sm text-stone-300">
            The All-Time leader on December 31 takes it — {daysLeft} day{daysLeft === 1 ? '' : 's'} left. Leader takes it, automatically.
          </p>
        </div>
      </div>
      <ul className="mt-4 space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.name} className="flex justify-between rounded-xl bg-white/10 px-3 py-2 text-sm">
            <span>#{i + 1} {r.name}{r.you ? ' (you)' : ''}</span>
            <span className="font-mono-code font-bold">🎟 {r.tickets} · XP {state.xp} · 🔩 {state.bolts}</span>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-stone-400 italic mt-3">
        Honest stub: tickets/XP/bolts live on this device for now. The shared leaderboard needs the server economy — not wired yet.
      </p>
    </section>
  );
};
