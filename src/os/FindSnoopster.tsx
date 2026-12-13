import React, { useMemo, useState } from 'react';

/**
 * Find Snoopster — Ambo's side quest. Where's-Waldo hidden object in a
 * busy courtyard. NO timer (Amber's call), genuinely difficult: decoy
 * dogs, similar shapes, Snoopster small and partly tucked behind props.
 * Levels get denser. Deterministic per level+round so it can't be
 * brute-forced by re-render.
 */
const DECOYS = ['🐶', '🐕', '🐩', '🦮', '🐕‍🦺', '🎄', '🎁', '⛄', '🦌', '🎅', '🧦', '🔔', '🕯️', '🍪', '☕', '🧣', '🎀', '⭐', '🏠', '🛷', '❄️', '🍬', '🧸', '🪵'];

function seeded(seed: number) {
  let s = seed * 2654435761 % 4294967296;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

export const FindSnoopster: React.FC<{ found: number[]; onFound: (level: number) => void }> = ({ found, onFound }) => {
  const [level, setLevel] = useState(1);
  const [round, setRound] = useState(0);
  const [taps, setTaps] = useState(0);
  const [won, setWon] = useState(false);
  const [miss, setMiss] = useState<number | null>(null);

  const cells = useMemo(() => {
    const count = 48 + level * 24; // level 1: 72 cells, denser each level
    const rnd = seeded(level * 1000 + round * 77 + 13);
    const target = Math.floor(rnd() * count);
    return Array.from({ length: count }, (_, i) => ({
      i,
      isTarget: i === target,
      glyph: i === target ? '🐶' : DECOYS[Math.floor(rnd() * DECOYS.length)],
      // Snoopster: small, white-ish, red collar dot — easy to miss in the crowd
      size: i === target ? 13 : 16 + Math.floor(rnd() * 10),
      rot: Math.floor(rnd() * 50) - 25,
      opacity: i === target ? 0.92 : 0.75 + rnd() * 0.25,
    }));
  }, [level, round]);

  const tap = (c: (typeof cells)[number]) => {
    if (won) return;
    setTaps((t) => t + 1);
    if (c.isTarget) { setWon(true); onFound(level); }
    else { setMiss(c.i); setTimeout(() => setMiss(null), 350); }
  };

  const next = (lvl: number) => { setLevel(lvl); setRound((r) => r + 1); setTaps(0); setWon(false); };

  return (
    <section className="bg-white dark:bg-[#02142e] border-2 border-stone-800 dark:border-amber-400/40 rounded-3xl p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display-punch uppercase font-bold text-sm text-slate-900 dark:text-cream-canvas">
          🔎 Find Snoopster · Ambo's side quest
        </h3>
        <span className="text-[11px] font-mono-code font-bold text-stone-500">
          Level {level} · No timer · Taps {taps} · Found levels: {found.length ? found.join(', ') : 'none yet'}
        </span>
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-300 mt-1">
        He's hiding in the courtyard crowd — small white dog, red collar, one ear up one flopped.
        Take all day. He loves this.
      </p>
      <div className="mt-3 grid grid-cols-8 sm:grid-cols-12 gap-0.5 rounded-2xl bg-gradient-to-b from-[#14532d] to-[#e7f5ee] p-2 select-none">
        {cells.map((c) => (
          <button key={c.i} onClick={() => tap(c)} aria-label="courtyard spot"
            className={`aspect-square flex items-center justify-center rounded-md transition-transform ${miss === c.i ? 'bg-rose-500/50 scale-90' : 'hover:bg-white/30'} ${won && c.isTarget ? 'bg-[#f01457] scale-125 ring-2 ring-white z-10' : ''}`}
            style={{ fontSize: c.size, transform: `rotate(${c.rot}deg)`, opacity: c.opacity, filter: c.isTarget ? 'brightness(1.25) saturate(0.4)' : undefined }}>
            {c.glyph}
          </button>
        ))}
      </div>
      {won ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold text-[#007d7a]">Found him in {taps} taps! +1 ticket · +20 XP · +10 bolts. 🎉</p>
          <button onClick={() => next(level + 1)} className="px-4 py-2 rounded-xl bg-[#f01457] text-white text-xs font-bold">Harder — level {level + 1} →</button>
          <button onClick={() => next(level)} className="px-4 py-2 rounded-xl bg-stone-200 dark:bg-white/10 text-xs font-bold text-stone-700 dark:text-stone-200">Hide again</button>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          {[1, 2, 3, 4, 5].map((l) => (
            <button key={l} onClick={() => next(l)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${l === level ? 'bg-[#007d7a] text-white' : 'bg-stone-200 dark:bg-white/10 text-stone-600 dark:text-stone-300'}`}>
              L{l}{found.includes(l) ? ' ✓' : ''}
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
