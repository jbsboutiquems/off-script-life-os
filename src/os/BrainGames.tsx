import React, { useMemo, useState } from 'react';

/**
 * The eight Brain Games — playable simple versions (2026-12-13).
 * All single-player, no timers punishing mistakes. Finishing a game
 * reports a score up for XP/bolts. These are honest small versions,
 * not the full Horizon builds.
 */

const shuffle = <T,>(a: T[]): T[] => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
};

const btn = 'px-3 py-1.5 rounded-lg text-[11px] font-bold bg-stone-200 dark:bg-white/10 text-stone-700 dark:text-stone-200';
const tile = 'aspect-square flex items-center justify-center rounded-lg font-black select-none';

/* ---- shared pair-matching (Memory Match / Astro Tile Match / Khaos Match) ---- */
const PairMatch: React.FC<{ glyphs: string[]; pairs: number; onWin: (score: number) => void }> = ({ glyphs, pairs, onWin }) => {
  const [seed, setSeed] = useState(0);
  const deck = useMemo(() => shuffle(shuffle(glyphs).slice(0, pairs).flatMap((g) => [g, g])), [glyphs, pairs, seed]);
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const tap = (i: number) => {
    if (open.includes(i) || matched.has(i) || open.length === 2) return;
    const next = [...open, i];
    setOpen(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      if (deck[next[0]] === deck[next[1]]) {
        const m = new Set(matched); next.forEach((x) => m.add(x));
        setMatched(m); setOpen([]);
        if (m.size === deck.length) onWin(Math.max(10, 200 - moves * 5));
      } else setTimeout(() => setOpen([]), 650);
    }
  };
  return (
    <div>
      <div className="grid grid-cols-6 gap-1.5 max-w-sm">
        {deck.map((g, i) => (
          <button key={i} onClick={() => tap(i)}
            className={`${tile} text-xl ${matched.has(i) ? 'bg-[#007d7a] text-white' : open.includes(i) ? 'bg-amber-300' : 'bg-stone-800 text-stone-800 hover:bg-stone-700'}`}>
            {matched.has(i) || open.includes(i) ? g : '*'}
          </button>
        ))}
      </div>
      <p className="text-xs text-stone-500 mt-2">Moves {moves} · {matched.size / 2}/{pairs} pairs
        <button className={`${btn} ml-3`} onClick={() => { setSeed((s) => s + 1); setOpen([]); setMatched(new Set()); setMoves(0); }}>New board</button>
      </p>
    </div>
  );
};

/* ---- Double Up (2048-lite) ---- */
const DoubleUp: React.FC<{ onWin: (s: number) => void }> = ({ onWin }) => {
  const [grid, setGrid] = useState<number[]>(() => { const g = Array(16).fill(0); g[5] = 2; g[10] = 2; return g; });
  const [scored, setScored] = useState(false);
  const slide = (row: number[]) => {
    const vals = row.filter(Boolean); const out: number[] = [];
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] === vals[i + 1]) { out.push(vals[i] * 2); i++; } else out.push(vals[i]);
    }
    while (out.length < 4) out.push(0);
    return out;
  };
  const move = (dir: 'L' | 'R' | 'U' | 'D') => {
    const g = [...grid]; const next = Array(16).fill(0);
    for (let k = 0; k < 4; k++) {
      let line = dir === 'L' || dir === 'R' ? [0, 1, 2, 3].map((c) => g[k * 4 + c]) : [0, 1, 2, 3].map((r) => g[r * 4 + k]);
      if (dir === 'R' || dir === 'D') line = line.reverse();
      line = slide(line);
      if (dir === 'R' || dir === 'D') line = line.reverse();
      line.forEach((v, i) => { if (dir === 'L' || dir === 'R') next[k * 4 + i] = v; else next[i * 4 + k] = v; });
    }
    if (next.join() === g.join()) return;
    const empty = next.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (empty.length) next[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.9 ? 2 : 4;
    setGrid(next);
    const best = Math.max(...next);
    if (best >= 128 && !scored) { setScored(true); onWin(best); }
  };
  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5 max-w-[240px]">
        {grid.map((v, i) => (
          <div key={i} className={`${tile} text-lg ${v ? 'bg-[#f01457] text-white' : 'bg-stone-200 dark:bg-white/10 text-transparent'}`}>{v || '·'}</div>
        ))}
      </div>
      <div className="flex gap-2 mt-3">
        {(['L', 'U', 'D', 'R'] as const).map((d) => (
          <button key={d} className={btn} onClick={() => move(d)}>{{ L: '←', U: '↑', D: '↓', R: '→' }[d]}</button>
        ))}
        <span className="text-xs text-stone-500 self-center">Reach 128 to score. Best tile: {Math.max(...grid)}</span>
      </div>
    </div>
  );
};

/* ---- Daily Disrupt (5-letter guess) ---- */
const WORDS = ['KHAOS', 'MAGIC', 'STARS', 'MOONS', 'PINKY', 'TEALS', 'DREAM', 'WILD!', 'FERAL', 'QUEST', 'BOLTS', 'CLOAK', 'YARDS', 'LEIAS', 'AMBO!', 'MIRROR'.slice(0, 5)];
const DailyDisrupt: React.FC<{ onWin: (s: number) => void }> = ({ onWin }) => {
  const [word, setWord] = useState(() => WORDS[Math.floor(Math.random() * WORDS.length)]);
  const [guess, setGuess] = useState('');
  const [rows, setRows] = useState<string[]>([]);
  const [won, setWon] = useState(false);
  const submit = () => {
    const g = guess.toUpperCase().slice(0, 5);
    if (g.length < 5 || won) return;
    const next = [...rows, g]; setRows(next); setGuess('');
    if (g === word) { setWon(true); onWin(Math.max(10, 120 - next.length * 15)); }
  };
  return (
    <div>
      <div className="space-y-1">
        {rows.map((r, ri) => (
          <div key={ri} className="flex gap-1">
            {r.split('').map((ch, i) => (
              <span key={i} className={`w-9 h-9 flex items-center justify-center rounded-md font-black text-white ${word[i] === ch ? 'bg-[#007d7a]' : word.includes(ch) ? 'bg-amber-500' : 'bg-stone-400'}`}>{ch}</span>
            ))}
          </div>
        ))}
      </div>
      {won ? <p className="text-sm font-bold text-[#007d7a] mt-2">Disrupted in {rows.length}! The word was {word}.</p> : (
        <div className="flex gap-2 mt-3">
          <input value={guess} onChange={(e) => setGuess(e.target.value.toUpperCase().replace(/[^A-Z!]/g, '').slice(0, 5))}
            onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="5 letters"
            className="w-32 px-3 py-2 rounded-xl border-2 border-stone-300 dark:border-white/20 bg-transparent font-mono-code uppercase" />
          <button className="px-4 py-2 rounded-xl bg-[#f01457] text-white text-xs font-bold" onClick={submit}>Guess</button>
          <button className={btn} onClick={() => { setWord(WORDS[Math.floor(Math.random() * WORDS.length)]); setRows([]); setWon(false); }}>New word</button>
        </div>
      )}
      <p className="text-[11px] text-stone-400 mt-1">Teal = right spot · amber = in the word · grey = not in it. Six guesses in the world version; here, take your time.</p>
    </div>
  );
};

/* ---- Khaos Fuse (tap two same numbers to fuse) ---- */
const KhaosFuse: React.FC<{ onWin: (s: number) => void }> = ({ onWin }) => {
  const [seed, setSeed] = useState(0);
  const [cells, setCells] = useState<number[]>(() => shuffle([2, 2, 4, 4, 8, 8, 2, 4, 8, 16, 16, 2, 4, 8, 16, 32]));
  const [sel, setSel] = useState<number | null>(null);
  const [scored, setScored] = useState(false);
  const tap = (i: number) => {
    if (!cells[i]) return;
    if (sel === null) { setSel(i); return; }
    if (sel === i) { setSel(null); return; }
    if (cells[sel] === cells[i]) {
      const next = [...cells]; next[i] = cells[i] * 2; next[sel] = 0;
      setCells(next);
      if (Math.max(...next) >= 64 && !scored) { setScored(true); onWin(Math.max(...next)); }
    }
    setSel(null);
  };
  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5 max-w-[240px]">
        {cells.map((v, i) => (
          <button key={i} onClick={() => tap(i)}
            className={`${tile} text-base ${v ? 'bg-[#6d28d9] text-white' : 'bg-stone-100 dark:bg-white/5 text-transparent'} ${sel === i ? 'ring-4 ring-amber-400' : ''}`}>{v || '·'}</button>
        ))}
      </div>
      <p className="text-xs text-stone-500 mt-2">Tap two matching numbers to fuse them. Reach 64 to score.
        <button className={`${btn} ml-3`} onClick={() => { setSeed(seed + 1); setCells(shuffle([2, 2, 4, 4, 8, 8, 2, 4, 8, 16, 16, 2, 4, 8, 16, 32])); setSel(null); setScored(false); }}>New board</button>
      </p>
    </div>
  );
};

/* ---- Word Search ---- */
const WS_WORDS = ['KHAOS', 'LEIA', 'AMBO', 'STAR', 'MOON'];
const WordSearch: React.FC<{ onWin: (s: number) => void }> = ({ onWin }) => {
  const [seed, setSeed] = useState(0);
  const { grid, placed } = useMemo(() => {
    const size = 8; const g = Array.from({ length: size * size }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]);
    const placed = new Map<number, string>();
    WS_WORDS.forEach((w, wi) => {
      const row = wi; const col = Math.floor(Math.random() * (size - w.length + 1));
      w.split('').forEach((ch, i) => { const idx = row * size + col + i; g[idx] = ch; placed.set(idx, w); });
    });
    return { grid: g, placed };
  }, [seed]);
  const [found, setFound] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const tap = (i: number) => {
    const p = new Set(picked); p.add(i); setPicked(p);
    const w = placed.get(i);
    if (w) {
      const idxs = [...placed.entries()].filter(([, v]) => v === w).map(([k]) => k);
      if (idxs.every((k) => p.has(k)) && !found.has(w)) {
        const f = new Set(found); f.add(w); setFound(f);
        if (f.size === WS_WORDS.length) onWin(100);
      }
    }
  };
  return (
    <div>
      <div className="grid grid-cols-8 gap-1 max-w-[320px]">
        {grid.map((ch, i) => (
          <button key={i} onClick={() => tap(i)}
            className={`${tile} text-sm ${picked.has(i) && placed.has(i) ? 'bg-[#007d7a] text-white' : picked.has(i) ? 'bg-rose-200' : 'bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200'}`}>{ch}</button>
        ))}
      </div>
      <p className="text-xs text-stone-500 mt-2">
        Find: {WS_WORDS.map((w) => <span key={w} className={`mr-2 font-bold ${found.has(w) ? 'line-through text-[#007d7a]' : ''}`}>{w}</span>)}
        <button className={`${btn} ml-2`} onClick={() => { setSeed(seed + 1); setFound(new Set()); setPicked(new Set()); }}>New grid</button>
      </p>
    </div>
  );
};

/* ---- Sudoku (4x4) ---- */
const Sudoku: React.FC<{ onWin: (s: number) => void }> = ({ onWin }) => {
  const SOLUTION = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const [cells, setCells] = useState<number[]>(() => SOLUTION.map((v, i) => (i % 3 === 0 ? 0 : v)));
  const [scored, setScored] = useState(false);
  const tap = (i: number) => {
    if (i % 3 !== 0) return;
    const next = [...cells]; next[i] = (next[i] % 4) + 1; setCells(next);
    if (next.join() === SOLUTION.join() && !scored) { setScored(true); onWin(80); }
  };
  const done = cells.join() === SOLUTION.join();
  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5 max-w-[200px]">
        {cells.map((v, i) => (
          <button key={i} onClick={() => tap(i)}
            className={`${tile} text-lg ${i % 3 === 0 ? 'bg-amber-200 text-stone-900' : 'bg-stone-800 text-white'}`}>{v || '·'}</button>
        ))}
      </div>
      <p className="text-xs text-stone-500 mt-2">{done ? 'Solved! 🎉' : 'Tap the amber cells to cycle 1–4. Every row, column, and 2×2 box needs 1, 2, 3, 4.'}</p>
    </div>
  );
};

const ZODIAC = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
const KHAOS_GLYPHS = ['*', '!', '?', '☾', '✦', '🔩', '🎟️', '🧥', '🎄', '🐶', '🌙', '💭'];

export const BrainGames: React.FC<{ best: Record<string, number>; onScore: (game: string, score: number) => void }> = ({ best, onScore }) => {
  const [active, setActive] = useState<string | null>(null);
  const games: { id: string; name: string; blurb: string; render: () => React.ReactNode }[] = [
    { id: 'astro', name: 'Astro Tile Match', blurb: 'All 12 zodiac symbols, match the pairs.', render: () => <PairMatch glyphs={ZODIAC} pairs={12} onWin={(s) => onScore('astro', s)} /> },
    { id: 'khaos-match', name: 'Khaos Match', blurb: 'Match the khaos marks.', render: () => <PairMatch glyphs={KHAOS_GLYPHS} pairs={9} onWin={(s) => onScore('khaos-match', s)} /> },
    { id: 'double-up', name: 'Double Up', blurb: 'Slide and merge. JB hosts.', render: () => <DoubleUp onWin={(s) => onScore('double-up', s)} /> },
    { id: 'daily-disrupt', name: 'Daily Disrupt', blurb: 'Five letters. Snoopster hosts.', render: () => <DailyDisrupt onWin={(s) => onScore('daily-disrupt', s)} /> },
    { id: 'khaos-fuse', name: 'Khaos Fuse', blurb: 'Fuse matching numbers. Ambo hosts.', render: () => <KhaosFuse onWin={(s) => onScore('khaos-fuse', s)} /> },
    { id: 'word-search', name: 'Word Search', blurb: 'Find the hidden words.', render: () => <WordSearch onWin={(s) => onScore('word-search', s)} /> },
    { id: 'sudoku', name: 'Sudoku', blurb: 'Mini 4×4. Big tap targets.', render: () => <Sudoku onWin={(s) => onScore('sudoku', s)} /> },
    { id: 'memory', name: 'Memory Match', blurb: 'Classic pairs, courtyard edition.', render: () => <PairMatch glyphs={['🎄', '🎁', '⛄', '🦌', '🔔', '⭐', '🍪', '🧦', '🛷']} pairs={9} onWin={(s) => onScore('memory', s)} /> },
  ];
  return (
    <section className="bg-white dark:bg-[#02142e] border border-stone-300 dark:border-white/10 rounded-3xl p-5 shadow-xs">
      <h3 className="font-display-punch uppercase font-bold text-sm text-slate-900 dark:text-cream-canvas">🎮 Brain Games · eight, hosted by the residents</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
        {games.map((g) => (
          <button key={g.id} onClick={() => setActive(active === g.id ? null : g.id)}
            className={`text-left rounded-xl p-3 border-2 ${active === g.id ? 'border-[#f01457] bg-rose-50 dark:bg-rose-950/40' : 'border-stone-200 dark:border-white/10 hover:border-stone-400'}`}>
            <div className="font-bold text-xs text-slate-900 dark:text-cream-canvas">{g.name}</div>
            <div className="text-[11px] text-stone-500 mt-0.5">{g.blurb}</div>
            {best[g.id] ? <div className="text-[11px] font-mono-code font-bold text-[#007d7a] mt-1">Best {best[g.id]}</div> : null}
          </button>
        ))}
      </div>
      {active && <div className="mt-4">{games.find((g) => g.id === active)?.render()}</div>}
    </section>
  );
};
