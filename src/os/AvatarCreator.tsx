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

/**
 * Earnables are received in the user's own avatar design (Amber, Dec 14
 * 2026: "Make the earnables received the same as users avatar"). Every
 * earned item is cut to the wearer's silhouette — shoulder width, waist
 * taper, hip width, neck — and re-fits automatically if the design
 * changes while worn. Fit metrics per design, scaled by body shape:
 */
export interface ItemFit {
  neckW: number;      // half-width of the neck the collar/hood sits on
  collarH: number;    // collar band height
  sleeveW: number;    // sleeve width at the shoulder
  hoodW: number;      // half-width of a hood opening
  hoodDrop: number;   // how deep the hood scoops
  capeFlare: number;  // extra drape width at the cape hem
  cloakFlare: number; // extra drape width at the cloak hem
  emblem: number;     // chest emblem scale
}
export const ITEM_FIT: Record<AvatarDesign, ItemFit> = {
  female:  { neckW: 8,  collarH: 5, sleeveW: 8,  hoodW: 12, hoodDrop: 9,  capeFlare: 14, cloakFlare: 16, emblem: 0.9 },
  male:    { neckW: 10, collarH: 7, sleeveW: 11, hoodW: 15, hoodDrop: 6,  capeFlare: 8,  cloakFlare: 10, emblem: 1.1 },
  neutral: { neckW: 9,  collarH: 6, sleeveW: 9.5, hoodW: 13.5, hoodDrop: 7.5, capeFlare: 11, cloakFlare: 13, emblem: 1 },
};

/** The flat player figure. Equipped earned item draws over the look,
 *  cut to the avatar's design (see ITEM_FIT). */
export const AvatarFigure: React.FC<{ look: AvatarLook; equipped?: string | null; size?: number }> = ({ look, equipped, size = 160 }) => {
  const w = look.body === 'slim' ? 0.82 : look.body === 'broad' ? 1.18 : 1;
  const cx = 60;
  const design = look.design ?? 'female';
  const fit = ITEM_FIT[design];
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
      {/* cape / cloak behind body — drape follows the design's hips */}
      {cape && <path d={`M${cx - shoulderW} 52 Q${cx} 44 ${cx + shoulderW} 52 Q${cx + hipW + fit.capeFlare} 104 ${cx + hipW + fit.capeFlare} 150 L${cx - hipW - fit.capeFlare} 150 Q${cx - hipW - fit.capeFlare} 104 ${cx - shoulderW} 52 Z`} fill="#6d28d9" />}
      {cloak && <path d={`M${cx - shoulderW - 3} 42 Q${cx} 34 ${cx + shoulderW + 3} 42 Q${cx + hipW + fit.cloakFlare} 108 ${cx + hipW + fit.cloakFlare} 158 L${cx - hipW - fit.cloakFlare} 158 Q${cx - hipW - fit.cloakFlare} 108 ${cx - shoulderW - 3} 42 Z`} fill="#57534e" />}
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
      {/* arms — sleeves cut to the design's shoulder */}
      <rect x={cx - torsoW - fit.sleeveW} y={60} width={fit.sleeveW} height={topStyle === 'tank' ? 44 : 40} rx={4} fill={topStyle === 'tank' ? look.skin : topColor} transform={`rotate(6 ${cx - torsoW} 60)`} />
      <rect x={cx + torsoW} y={60} width={fit.sleeveW} height={topStyle === 'tank' ? 44 : 40} rx={4} fill={topStyle === 'tank' ? look.skin : topColor} transform={`rotate(-6 ${cx + torsoW} 60)`} />
      {/* torso — earned tops follow this same design silhouette */}
      <path d={`M${cx - shoulderW} 56 L${cx + shoulderW} 56 L${cx + waistW} 108 L${cx - waistW} 108 Z`} fill={topColor} />
      {/* Jason's shirt neckline per design: scoop / crew / V */}
      {equipped === 'jasons-shirt' && (design === 'female'
        ? <path d={`M${cx - fit.neckW} 56 Q${cx} ${56 + fit.hoodDrop} ${cx + fit.neckW} 56 L${cx + fit.neckW} 52 Q${cx} ${52 + fit.hoodDrop} ${cx - fit.neckW} 52 Z`} fill="#b91c1c" />
        : design === 'male'
          ? <path d={`M${cx - fit.neckW} 56 Q${cx} 61 ${cx + fit.neckW} 56 L${cx + fit.neckW} 52 Q${cx} 57 ${cx - fit.neckW} 52 Z`} fill="#b91c1c" />
          : <path d={`M${cx - fit.neckW} 52 L${cx} 64 L${cx + fit.neckW} 52 L${cx + fit.neckW - 3} 52 L${cx} 60 L${cx - fit.neckW + 3} 52 Z`} fill="#b91c1c" />)}
      {topStyle === 'hoodie' && (
        <>
          <path d={`M${cx - fit.hoodW} 52 Q${cx} ${52 + fit.hoodDrop + 5} ${cx + fit.hoodW} 52 L${cx + fit.hoodW - 3} 44 Q${cx} ${44 + fit.hoodDrop} ${cx - fit.hoodW + 3} 44 Z`} fill={topColor} stroke="rgba(0,0,0,.25)" />
          <rect x={cx - waistW * 0.45} y={88} width={waistW * 0.9} height={14} rx={3} fill="rgba(0,0,0,.18)" />
        </>
      )}
      {equipped === 'jasons-shirt' && <text x={cx} y={92} textAnchor="middle" fontSize={30 * fit.emblem} fontWeight="900" fill="#60d0f8">?</text>}
      {equipped === 'ambers-hoodie' && <text x={cx} y={84} textAnchor="middle" fontSize={22 * fit.emblem} fontWeight="900" fill="#ffffff">*</text>}
      {/* Leia's cape clasps at this design's shoulders */}
      {cape && (
        <>
          <circle cx={cx - shoulderW + 4} cy={56} r={3.5} fill="#f59e0b" />
          <circle cx={cx + shoulderW - 4} cy={56} r={3.5} fill="#f59e0b" />
          <text x={cx + hipW + fit.capeFlare - 13} y={138} fontSize={16 * fit.emblem} fill="#f59e0b">☾</text>
        </>
      )}
      {/* Optimizer's cloak front opening follows the torso taper */}
      {cloak && <path d={`M${cx - fit.neckW} 52 L${cx - waistW * 0.55} 150 L${cx + waistW * 0.55} 150 L${cx + fit.neckW} 52 Q${cx} 58 ${cx - fit.neckW} 52 Z`} fill="#44403c" opacity={0.55} />}
      {/* neck + head — neck width per design so the collar sits right */}
      <rect x={cx - fit.neckW * 0.55} y={44} width={fit.neckW * 1.1} height={12} fill={look.skin} />
      {equipped === 'snoopsters-collar' && (
        <>
          <rect x={cx - fit.neckW - 2} y={50 - fit.collarH / 2} width={(fit.neckW + 2) * 2} height={fit.collarH} rx={fit.collarH / 2} fill="#dc2626" />
          <circle cx={cx} cy={50 + fit.collarH / 2 + 2} r={3 * fit.emblem} fill="#f59e0b" />
          <text x={cx} y={50 + fit.collarH / 2 + 4.5} textAnchor="middle" fontSize={6 * fit.emblem} fontWeight="900" fill="#92400e">!</text>
        </>
      )}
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
      {cloak && <path d={`M${cx - fit.hoodW - 7} 38 A${fit.hoodW + 7} ${fit.hoodW + 6} 0 0 1 ${cx + fit.hoodW + 7} 38 L${cx + fit.hoodW + 2} ${38 - fit.hoodDrop - 8} A${fit.hoodW + 3} ${fit.hoodW + 2} 0 0 0 ${cx - fit.hoodW - 2} ${38 - fit.hoodDrop - 8} Z`} fill="#44403c" />}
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
          Earned by changing the world, worn at the changing station. Each one is received in your
          avatar's design — cut to your {(draft.design ?? 'female')} avatar, and it re-fits if you switch.
          Previews below are on your avatar. None earned yet — they unlock as you restore color.
        </p>
        <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EARNED_ITEMS.map((item) => {
            const earned = earnedItems.includes(item.id);
            const equipped = equippedItem === item.id;
            return (
              <li key={item.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${earned ? 'bg-stone-50 dark:bg-white/5' : 'bg-stone-100/60 dark:bg-white/5'}`}>
                <span className="relative shrink-0 rounded-lg px-1 pt-1" style={{ background: 'linear-gradient(180deg,#fdf6ec 0%,#fde7f0 70%,#d9f2f1 100%)' }}>
                  <AvatarFigure look={draft} equipped={item.id} size={40} />
                  {!earned && <span className="absolute -top-1.5 -right-1.5 text-[11px]" aria-hidden>🔒</span>}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-stone-700 dark:text-stone-200">{item.name}</span>
                  <span className="block text-[11px] text-stone-400">
                    {earned
                      ? (equipped
                        ? `Wearing it now — fitted to your ${(draft.design ?? 'female')} avatar`
                        : `Received for your ${(draft.design ?? 'female')} avatar — ready to wear`)
                      : `${item.hint} · arrives fitted to your ${(draft.design ?? 'female')} avatar`}
                  </span>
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
