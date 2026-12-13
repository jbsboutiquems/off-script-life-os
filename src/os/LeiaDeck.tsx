import React, { useState } from 'react';
import { LEIA_DECK } from './leiaDeck';

/**
 * The deck at the star house: 78 cards, shuffled fresh, upright/reversed.
 * Layouts: Single / Three-card / Two-paths / Celtic Cross.
 * Neutral mechanic language; meanings are a mirror, not a verdict.
 */
type Layout = 'single' | 'three' | 'paths' | 'celtic';

const POSITIONS: Record<Layout, string[]> = {
  single: ['The card'],
  three: ['Situation', 'Obstacle', 'Advice'],
  paths: ['Path A · step 1', 'Path A · step 2', 'The middle', 'Path B · step 1', 'Path B · step 2'],
  celtic: [
    'What covers you', 'What crosses you', 'What crowns you', 'What is beneath you',
    'What is behind you', 'What is before you', 'Yourself', 'Your environment',
    'Hopes and fears', 'The outcome',
  ],
};

interface Drawn { name: string; reversed: boolean; meaning: string; position: string }

function draw(layout: Layout): Drawn[] {
  const deck = [...LEIA_DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return POSITIONS[layout].map((position, i) => {
    const card = deck[i];
    const reversed = Math.random() < 0.3;
    return { name: card.name, reversed, meaning: reversed ? card.reversed : card.upright, position };
  });
}

export const LeiaDeck: React.FC = () => {
  const [layout, setLayout] = useState<Layout>('single');
  const [cards, setCards] = useState<Drawn[] | null>(null);
  const [revealed, setRevealed] = useState(0);

  const deal = (l: Layout) => { setLayout(l); setCards(draw(l)); setRevealed(1); };

  return (
    <section className="bg-gradient-to-br from-[#2e1065] to-[#02142e] text-white rounded-3xl p-5 border-2 border-purple-900 shadow-sm">
      <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-amber-300">☾ The star house · the deck · 78 cards</div>
      <p className="text-sm text-purple-100 mt-1">A mirror, not a crystal ball. Pick a layout, draw, tap to reveal each card.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        {([['single', 'Single'], ['three', 'Three-card'], ['paths', 'Two paths'], ['celtic', 'Celtic Cross']] as [Layout, string][]).map(([l, label]) => (
          <button key={l} onClick={() => deal(l)}
            className={`px-3 py-2 rounded-xl text-xs font-bold ${layout === l && cards ? 'bg-amber-400 text-stone-950' : 'bg-white/10 hover:bg-white/20'}`}>
            {label}
          </button>
        ))}
        {cards && (
          <button onClick={() => deal(layout)} className="px-3 py-2 rounded-xl text-xs font-bold bg-[#f01457] hover:bg-[#c40f47]">Draw again</button>
        )}
      </div>
      {cards && (
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          {cards.map((c, i) => (
            <button key={`${c.position}-${c.name}`} disabled={i < revealed}
              onClick={() => setRevealed((r) => Math.max(r, i + 1))}
              className={`text-left rounded-2xl p-4 border ${i < revealed ? 'bg-white/10 border-amber-300/40' : 'bg-purple-950/60 border-white/10 hover:bg-purple-900/60'}`}>
              <div className="text-[10px] font-mono-code uppercase tracking-widest text-amber-300">{i + 1}. {c.position}</div>
              {i < revealed ? (
                <>
                  <div className={`font-serif-display text-lg mt-1 ${c.reversed ? 'rotate-180 inline-block' : ''}`}>{c.name}</div>
                  <div className="text-[11px] font-mono-code uppercase text-purple-200">{c.reversed ? 'Reversed' : 'Upright'}</div>
                  <p className="text-sm text-purple-50 mt-1">{c.meaning}</p>
                </>
              ) : (
                <div className="text-3xl mt-2" aria-hidden>☾✦</div>
              )}
            </button>
          ))}
        </div>
      )}
      {cards && revealed >= cards.length && (
        <p className="text-xs text-purple-200 italic mt-3">That's the layout. What it mirrors is yours to name.</p>
      )}
    </section>
  );
};
