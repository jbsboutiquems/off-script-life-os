import React, { useState } from 'react';
import { Shuffle, Lock, Check } from 'lucide-react';

/**
 * Avatar creator for the in-app (off-Meta) OS, added 2026-12-14 at
 * Amber's call: "In the off meta OS, add an avatar creator."
 * Flat SVG figure matching the yard's flat style. The look persists in
 * device-local OS state (localStorage) alongside tickets/XP/bolts.
 * Earned items (Jason's shirt, Leia's cape, Snoopster's collar,
 * Amber's hoodie, the Optimizer's cloak) equip here once earned —
 * none are earnable yet, so they show locked, honestly.
 */

export type HairStyle = 'bun' | 'long' | 'short' | 'curly' | 'mohawk' | 'bald';
export type TopStyle = 'tee' | 'hoodie' | 'tank' | 'dress';
export type BottomStyle = 'pants' | 'shorts' | 'skirt';
export type Accessory = 'none' | 'cap' | 'glasses' | 'star-glasses';
export type BodyShape = 'slim' | 'regular' | 'broad';
/** Male / female / neutral designs (Amber, Dec 14 2026). */
export type AvatarDesign = 'female' | 'male' | 'neutral';
export type FacialHair = 'none' | 'beard' | 'mustache' | 'goatee';

export interface AvatarLook {
  design: AvatarDesign;
  facialHair: FacialHair;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  streakColor: string; // 'none' or a color
  topStyle: TopStyle;
  topColor: string;
  bottomStyle: BottomStyle;
  bottomColor: string;
  accessory: Accessory;
  body: BodyShape;
}

/** Default = Ambo: pink messy bun with teal streaks. */
export const DEFAULT_LOOK: AvatarLook = {
  design: 'female',
  facialHair: 'none',
  skin: '#f1c27d',
  hairStyle: 'bun',
  hairColor: '#f01457',
  streakColor: '#007d7a',
  topStyle: 'hoodie',
  topColor: '#f01457',
  bottomStyle: 'pants',
  bottomColor: '#007d7a',
  accessory: 'none',
  body: 'regular',
};

export const EARNED_ITEMS: { id: string; name: string; hint: string; mark: string }[] = [
  { id: 'jasons-shirt', name: "Jason's shirt", hint: 'Earned from JB', mark: '?' },
  { id: 'leias-cape', name: "Leia's cape", hint: 'Earned from Leia', mark: '☾' },
  { id: 'snoopsters-collar', name: "Snoopster's collar", hint: 'Earned from Snoopster', mark: '!' },
  { id: 'ambers-hoodie', name: "Amber's hoodie", hint: 'Earned from Ambo', mark: '*' },
  { id: 'optimizers-cloak', name: "The Optimizer's cloak", hint: 'All-Time leader, Dec 31', mark: '🧥' },
];

const SKINS = ['#ffe0bd', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
const HAIR_COLORS = ['#f01457', '#007d7a', '#60d0f8', '#1c1917', '#6b4423', '#e7c873', '#a855f7', '#dc2626', '#f5f5f4'];
const CLOTH_COLORS = ['#f01457', '#007d7a', '#60d0f8', '#1c1917', '#f5f5f4', '#dc2626', '#6d28d9', '#f59e0b', '#16a34a', '#78716c'];

const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

export function randomLook(design: AvatarDesign = 'female'): AvatarLook {
  const hairPool = design === 'female'
    ? (['bun', 'long', 'curly', 'short', 'mohawk'] as const)
    : design === 'male'
      ? (['short', 'curly', 'mohawk', 'bald'] as const)
      : (['bun', 'long', 'short', 'curly', 'mohawk', 'bald'] as const);
  return {
    design,
    facialHair: design === 'female' ? 'none' : pick(['none', 'none', 'beard', 'mustache', 'goatee'] as const),
    skin: pick(SKINS),
    hairStyle: pick(hairPool),
    hairColor: pick(HAIR_COLORS),
    streakColor: pick(['none', ...HAIR_COLORS]),
    topStyle: design === 'male' ? pick(['tee', 'hoodie', 'tank'] as const) : pick(['tee', 'hoodie', 'tank', 'dress'] as const),
    topColor: pick(CLOTH_COLORS),
    bottomStyle: design === 'male' ? pick(['pants', 'shorts'] as const) : pick(['pants', 'shorts', 'skirt'] as const),
    bottomColor: pick(CLOTH_COLORS),
    accessory: pick(['none', 'cap', 'glasses', 'star-glasses'] as const),
    body: pick(['slim', 'regular', 'broad'] as const),
  };
}

/** Sensible defaults when switching design; colors/skin/accessory kept.
 *  Every outfit and hair style stays available to every design. */
export function designDefaults(design: AvatarDesign): Partial<AvatarLook> {
  if (design === 'male') return { design, hairStyle: 'short', topStyle: 'tee', bottomStyle: 'pants' };
  if (design === 'female') return { design, hairStyle: 'bun', topStyle: 'hoodie', bottomStyle: 'pants', facialHair: 'none' };
  return { design, hairStyle: 'curly', topStyle: 'tee', bottomStyle: 'pants' };
}

/** The flat player figure. Equipped earned item draws over the look. */
export const AvatarFigure: React.FC<{ look: AvatarLook; equipped?: string | null; size?: number }> = ({ look, equipped, size = 160 }) => {
  const w = look.body === 'slim' ? 0.82 : look.body === 'broad' ? 1.18 : 1;
  const cx = 60;
  const design = look.design ?? 'female';
  // Silhouette per design: female narrower shoulders, tapered waist,
  // wider hips; male broader shoulders, straighter torso; neutral between.
  const shoulderW = 34 * w * (design === 'male' ? 1.14 : design === 'female' ? 0.92 : 1);
  const waistW = 31 * w * (design === 'female' ? 0.82 : design === 'male' ? 1.02 : 0.94);
  const hipW = 33 * w * (design === 'female' ? 1.08 : design === 'male' ? 0.94 : 1);
  const torsoW = shoulderW;
  const cloak = equipped === 'optimizers-cloak';
  const cape = equipped === 'leias-cape';
  const topColor = equipped === 'jasons-shirt' ? '#dc2626' : equipped === 'ambers-hoodie' ? '#f01457' : look.topColor;
  const topStyle = equipped === 'ambers-hoodie' ? 'hoodie' : equipped === 'jasons-shirt' ? 'tee' : look.topStyle;
  return (
    <svg viewBox="0 0 120 170" width={size} height={size * (170 / 120)} role="img" aria-label="Your OS avatar" className="select-none">
      {/* cape / cloak behind body */}
      {cape && <path d={`M${cx - torsoW} 52 L${cx + torsoW} 52 L${cx + torsoW + 10} 150 L${cx - torsoW - 10} 150 Z`} fill="#6d28d9" />}
      {cloak && <path d={`M${cx - torsoW - 4} 40 L${cx + torsoW + 4} 40 L${cx + torsoW + 12} 158 L${cx - torsoW - 12} 158 Z`} fill="#57534e" />}
      {/* long hair behind */}
      {look.hairStyle === 'long' && <rect x={cx - 17} y={18} width={34} height={62} rx={16} fill={look.hairColor} />}
      {/* legs / bottoms */}
      {look.bottomStyle === 'skirt' || topStyle === 'dress' ? (
        <>
          <path d={`M${cx - hipW} 104 L${cx + hipW} 104 L${cx + hipW + 8} 132 L${cx - hipW - 8} 132 Z`} fill={topStyle === 'dress' ? topColor : look.bottomColor} />
          <rect x={cx - 13} y={132} width={9} height={28} fill={look.skin} />
          <rect x={cx + 4} y={132} width={9} height={28} fill={look.skin} />
        </>
      ) : look.bottomStyle === 'shorts' ? (
        <>
          <rect x={cx - hipW} y={104} width={hipW * 2} height={20} fill={look.bottomColor} />
          <rect x={cx - 14} y={124} width={10} height={36} fill={look.skin} />
          <rect x={cx + 4} y={124} width={10} height={36} fill={look.skin} />
        </>
      ) : (
        <>
          <rect x={cx - hipW} y={100} width={hipW * 2} height={14} fill={look.bottomColor} />
          <rect x={cx - 15} y={104} width={12} height={56} fill={look.bottomColor} />
          <rect x={cx + 3} y={104} width={12} height={56} fill={look.bottomColor} />
        </>
      )}
      {/* shoes */}
      <rect x={cx - 16} y={158} width={14} height={6} rx={3} fill="#1c1917" />
      <rect x={cx + 2} y={158} width={14} height={6} rx={3} fill="#1c1917" />
      {/* arms */}
      <rect x={cx - torsoW - 9} y={60} width={9} height={topStyle === 'tank' ? 44 : 40} rx={4} fill={topStyle === 'tank' ? look.skin : topColor} transform={`rotate(6 ${cx - torsoW} 60)`} />
      <rect x={cx + torsoW} y={60} width={9} height={topStyle === 'tank' ? 44 : 40} rx={4} fill={topStyle === 'tank' ? look.skin : topColor} transform={`rotate(-6 ${cx + torsoW} 60)`} />
      {/* torso */}
      <path d={`M${cx - shoulderW} 56 L${cx + shoulderW} 56 L${cx + waistW} 108 L${cx - waistW} 108 Z`} fill={topColor} />
      {topStyle === 'hoodie' && (
        <>
          <path d={`M${cx - 13} 52 Q${cx} 66 ${cx + 13} 52 L${cx + 10} 44 Q${cx} 54 ${cx - 10} 44 Z`} fill={topColor} stroke="rgba(0,0,0,.25)" />
          <rect x={cx - 11} y={88} width={22} height={14} rx={3} fill="rgba(0,0,0,.18)" />
        </>
      )}
      {equipped === 'jasons-shirt' && <text x={cx} y={92} textAnchor="middle" fontSize="30" fontWeight="900" fill="#60d0f8">?</text>}
      {equipped === 'ambers-hoodie' && <text x={cx} y={84} textAnchor="middle" fontSize="22" fontWeight="900" fill="#ffffff">*</text>}
      {cape && <text x={cx + torsoW + 2} y={120} fontSize="16" fill="#f59e0b">☾</text>}
      {/* neck + head */}
      <rect x={cx - 5} y={44} width={10} height={12} fill={look.skin} />
      {equipped === 'snoopsters-collar' && <rect x={cx - 9} y={48} width={18} height={6} rx={3} fill="#dc2626" />}
      {design === 'male'
        ? <path d={`M${cx - 17} 30 A17 16 0 0 1 ${cx + 17} 30 L${cx + 13} 46 Q${cx} 52 ${cx - 13} 46 Z`} fill={look.skin} />
        : <circle cx={cx} cy={32} r={17} fill={look.skin} />}
      {/* facial hair (male / neutral designs) */}
      {design !== 'female' && look.facialHair === 'beard' && (
        <path d={`M${cx - 16} 34 Q${cx - 15} 54 ${cx} 56 Q${cx + 15} 54 ${cx + 16} 34 Q${cx + 8} 44 ${cx} 44 Q${cx - 8} 44 ${cx - 16} 34 Z`} fill={look.hairColor} />
      )}
      {design !== 'female' && look.facialHair === 'goatee' && (
        <path d={`M${cx - 7} 42 Q${cx} 56 ${cx + 7} 42 Q${cx} 47 ${cx - 7} 42 Z`} fill={look.hairColor} />
      )}
      {design !== 'female' && look.facialHair === 'mustache' && (
        <path d={`M${cx - 9} 39 Q${cx - 4} 36 ${cx} 39 Q${cx + 4} 36 ${cx + 9} 39 Q${cx + 4} 43 ${cx} 41 Q${cx - 4} 43 ${cx - 9} 39 Z`} fill={look.hairColor} />
      )}
      {/* face */}
      <circle cx={cx - 6} cy={32} r={1.8} fill="#1c1917" />
      <circle cx={cx + 6} cy={32} r={1.8} fill="#1c1917" />
      {design === 'female' && (
        <g stroke="#1c1917" strokeWidth={1.4} strokeLinecap="round">
          <line x1={cx - 9} y1={29} x2={cx - 11} y2={27} />
          <line x1={cx + 9} y1={29} x2={cx + 11} y2={27} />
        </g>
      )}
      {design === 'female' && (
        <>
          <circle cx={cx - 11} cy={38} r={3.4} fill="#f01457" opacity={0.28} />
          <circle cx={cx + 11} cy={38} r={3.4} fill="#f01457" opacity={0.28} />
        </>
      )}
      {design === 'male' && (
        <g stroke="#1c1917" strokeWidth={2.6} strokeLinecap="round">
          <line x1={cx - 10} y1={27} x2={cx - 3} y2={27} />
          <line x1={cx + 3} y1={27} x2={cx + 10} y2={27} />
        </g>
      )}
      <path d={`M${cx - 5} 40 Q${cx} 44 ${cx + 5} 40`} stroke={design === 'female' ? '#c40f47' : '#1c1917'} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      {/* hair */}
      {look.hairStyle === 'bun' && (
        <>
          <circle cx={cx + 9} cy={13} r={8} fill={look.hairColor} />
          <path d={`M${cx - 17} 32 A17 17 0 0 1 ${cx + 17} 32 L${cx + 17} 24 A17 15 0 0 0 ${cx - 17} 24 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <path d={`M${cx - 14} 20 Q${cx - 6} 14 ${cx + 2} 16 L${cx - 2} 24 Q${cx - 9} 23 ${cx - 14} 27 Z`} fill={look.streakColor} />}
        </>
      )}
      {look.hairStyle === 'long' && (
        <>
          <path d={`M${cx - 17} 34 A17 17 0 0 1 ${cx + 17} 34 L${cx + 15} 22 A16 14 0 0 0 ${cx - 15} 22 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <rect x={cx + 10} y={26} width={6} height={48} rx={3} fill={look.streakColor} />}
        </>
      )}
      {look.hairStyle === 'short' && (
        <>
          <path d={`M${cx - 17} 30 A17 17 0 0 1 ${cx + 17} 30 L${cx + 16} 20 A16 14 0 0 0 ${cx - 16} 20 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <path d={`M${cx + 4} 15 Q${cx + 12} 16 ${cx + 15} 22 L${cx + 7} 24 Q${cx + 4} 20 ${cx + 4} 15 Z`} fill={look.streakColor} />}
        </>
      )}
      {look.hairStyle === 'curly' && (
        <>
          {[-13, -6, 1, 8, 14].map((dx, i) => (
            <circle key={dx} cx={cx + dx} cy={i % 2 ? 16 : 20} r={8} fill={i === 3 && look.streakColor !== 'none' ? look.streakColor : look.hairColor} />
          ))}
        </>
      )}
      {look.hairStyle === 'mohawk' && (
        <>
          <path d={`M${cx - 5} 30 L${cx - 3} 2 L${cx + 4} 8 L${cx + 5} 30 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <path d={`M${cx + 1} 6 L${cx + 4} 8 L${cx + 5} 30 L${cx + 2} 30 Z`} fill={look.streakColor} />}
        </>
      )}
      {cloak && <path d={`M${cx - 19} 36 A19 19 0 0 1 ${cx + 19} 36 L${cx + 15} 20 A16 15 0 0 0 ${cx - 15} 20 Z`} fill="#44403c" />}
      {/* accessories */}
      {look.accessory === 'cap' && (
        <>
          <path d={`M${cx - 17} 24 A17 15 0 0 1 ${cx + 17} 24 Z`} fill="#007d7a" />
          <rect x={cx + 8} y={22} width={20} height={5} rx={2.5} fill="#005c5a" />
        </>
      )}
      {look.accessory === 'glasses' && (
        <g stroke="#1c1917" strokeWidth={2} fill="none">
          <circle cx={cx - 7} cy={32} r={6} /><circle cx={cx + 7} cy={32} r={6} />
          <line x1={cx - 1} y1={32} x2={cx + 1} y2={32} />
        </g>
      )}
      {look.accessory === 'star-glasses' && (
        <g fill="#f01457">
          <text x={cx - 13} y={39} fontSize="17">★</text>
          <text x={cx + 1} y={39} fontSize="17">★</text>
        </g>
      )}
    </svg>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5">{label}</div>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
  <button onClick={onClick}
    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${active ? 'bg-[#f01457] text-white' : 'bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200'}`}>
    {children}
  </button>
);

const Swatch: React.FC<{ color: string; active: boolean; onClick: () => void; label: string }> = ({ color, active, onClick, label }) => (
  <button onClick={onClick} aria-label={label} title={label}
    className={`w-8 h-8 rounded-full border-2 ${active ? 'border-[#f01457] scale-110' : 'border-stone-300 dark:border-white/20'}`}
    style={{ background: color === 'none' ? 'repeating-linear-gradient(45deg,#e7e5e4 0 4px,#fff 4px 8px)' : color }} />
);

export const AvatarCreator: React.FC<{
  look: AvatarLook;
  earnedItems: string[];
  equippedItem: string | null;
  onSave: (look: AvatarLook) => void;
  onEquip: (itemId: string | null) => void;
}> = ({ look: saved, earnedItems, equippedItem, onSave, onEquip }) => {
  const [draft, setDraft] = useState<AvatarLook>(saved);
  const [justSaved, setJustSaved] = useState(false);
  const set = (patch: Partial<AvatarLook>) => { setDraft((d) => ({ ...d, ...patch })); setJustSaved(false); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <section className="bg-white dark:bg-[#02142e] border-2 border-stone-800 dark:border-amber-400/40 rounded-3xl p-5 shadow-sm">
      <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-rose-600">Changing station · your look</div>
      <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">
        This is you in The OS. Build your look — it saves on this device, same as your tickets and XP.
      </p>

      <div className="flex flex-col sm:flex-row gap-5 mt-4">
        <div className="shrink-0 mx-auto sm:mx-0 rounded-3xl border-2 border-stone-800/70 px-6 py-4"
          style={{ background: 'linear-gradient(180deg,#fdf6ec 0%,#fde7f0 70%,#d9f2f1 100%)' }}>
          <AvatarFigure look={draft} equipped={equippedItem} size={150} />
        </div>

        <div className="flex-1 space-y-4 min-w-0">
          <Row label="Design">
            {(['female', 'male', 'neutral'] as AvatarDesign[]).map((d) => (
              <Chip key={d} active={(draft.design ?? 'female') === d} onClick={() => set(designDefaults(d))}>{d}</Chip>
            ))}
          </Row>
          <Row label="Skin tone">
            {SKINS.map((c) => <Swatch key={c} color={c} label={`Skin ${c}`} active={draft.skin === c} onClick={() => set({ skin: c })} />)}
          </Row>
          <Row label="Body">
            {(['slim', 'regular', 'broad'] as BodyShape[]).map((b) => (
              <Chip key={b} active={draft.body === b} onClick={() => set({ body: b })}>{b}</Chip>
            ))}
          </Row>
          <Row label="Hair style">
            {(['bun', 'long', 'short', 'curly', 'mohawk', 'bald'] as HairStyle[]).map((h) => (
              <Chip key={h} active={draft.hairStyle === h} onClick={() => set({ hairStyle: h })}>{h === 'bun' ? 'Messy bun' : h}</Chip>
            ))}
          </Row>
          {(draft.design ?? 'female') !== 'female' && (
            <Row label="Facial hair">
              {(['none', 'beard', 'mustache', 'goatee'] as FacialHair[]).map((f) => (
                <Chip key={f} active={(draft.facialHair ?? 'none') === f} onClick={() => set({ facialHair: f })}>{f}</Chip>
              ))}
            </Row>
          )}
          <Row label="Hair color">
            {HAIR_COLORS.map((c) => <Swatch key={c} color={c} label={`Hair ${c}`} active={draft.hairColor === c} onClick={() => set({ hairColor: c })} />)}
          </Row>
          <Row label="Streak">
            <Swatch color="none" label="No streak" active={draft.streakColor === 'none'} onClick={() => set({ streakColor: 'none' })} />
            {HAIR_COLORS.map((c) => <Swatch key={c} color={c} label={`Streak ${c}`} active={draft.streakColor === c} onClick={() => set({ streakColor: c })} />)}
          </Row>
          <Row label="Top">
            {(['tee', 'hoodie', 'tank', 'dress'] as TopStyle[]).map((t) => (
              <Chip key={t} active={draft.topStyle === t} onClick={() => set({ topStyle: t })}>{t}</Chip>
            ))}
          </Row>
          <Row label="Top color">
            {CLOTH_COLORS.map((c) => <Swatch key={c} color={c} label={`Top ${c}`} active={draft.topColor === c} onClick={() => set({ topColor: c })} />)}
          </Row>
          <Row label="Bottoms">
            {(['pants', 'shorts', 'skirt'] as BottomStyle[]).map((b) => (
              <Chip key={b} active={draft.bottomStyle === b} onClick={() => set({ bottomStyle: b })}>{b}</Chip>
            ))}
          </Row>
          <Row label="Bottom color">
            {CLOTH_COLORS.map((c) => <Swatch key={c} color={c} label={`Bottom ${c}`} active={draft.bottomColor === c} onClick={() => set({ bottomColor: c })} />)}
          </Row>
          <Row label="Accessory">
            {(['none', 'cap', 'glasses', 'star-glasses'] as Accessory[]).map((a) => (
              <Chip key={a} active={draft.accessory === a} onClick={() => set({ accessory: a })}>{a.replace('-', ' ')}</Chip>
            ))}
          </Row>

          <div className="flex flex-wrap gap-2 pt-1">
            <button onClick={() => { onSave(draft); setJustSaved(true); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide bg-[#f01457] text-white hover:bg-[#c40f47]">
              <Check className="w-3.5 h-3.5" /> {justSaved && !dirty ? 'Saved ✓' : 'Save my look'}
            </button>
            <button onClick={() => set(randomLook(draft.design ?? 'female'))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide bg-[#007d7a] text-white hover:bg-[#005c5a]">
              <Shuffle className="w-3.5 h-3.5" /> Randomize
            </button>
            <button onClick={() => set(DEFAULT_LOOK)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200">
              Back to Ambo
            </button>
          </div>
          {dirty && <p className="text-[11px] text-stone-400 italic">Unsaved changes — tap Save my look to wear it in the yard.</p>}
        </div>
      </div>

      <div className="mt-6">
        <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-500 dark:text-stone-400">Earned items</div>
        <p className="text-[11px] text-stone-400 italic mt-1">
          Earned by changing the world, worn at the changing station. None earned yet — they unlock as you restore color.
        </p>
        <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EARNED_ITEMS.map((item) => {
            const earned = earnedItems.includes(item.id);
            const equipped = equippedItem === item.id;
            return (
              <li key={item.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${earned ? 'bg-stone-50 dark:bg-white/5' : 'bg-stone-100/60 dark:bg-white/5 opacity-70'}`}>
                <span className="text-xl w-7 text-center" aria-hidden>{earned ? item.mark : '🔒'}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-stone-700 dark:text-stone-200">{item.name}</span>
                  <span className="block text-[11px] text-stone-400">{earned ? (equipped ? 'Wearing it now' : 'Earned — ready to wear') : item.hint}</span>
                </span>
                {earned ? (
                  <button onClick={() => onEquip(equipped ? null : item.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase ${equipped ? 'bg-stone-200 text-stone-600 dark:bg-white/10 dark:text-stone-200' : 'bg-[#007d7a] text-white'}`}>
                    {equipped ? 'Take off' : 'Wear'}
                  </button>
                ) : (
                  <Lock className="w-4 h-4 text-stone-400 shrink-0" aria-label="Locked" />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};
