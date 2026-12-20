import { useEffect, useState } from 'react';
import { localDateKey } from '../lib/dates';
import { DEFAULT_LOOK, type AvatarDesign, type AvatarLook } from './AvatarCreator';

/**
 * The OS in-app state (2026-12-13 build).
 *
 * Personal arc, not calendar: color drains on the player's own clock and
 * is restored piece by piece through missions/games over ~6-7 weeks.
 * Everything here is device-local (localStorage) — there is no server
 * economy yet; tickets/XP/bolts are local tallies, honestly labelled.
 */

export interface OsState {
  /** First day the player entered The OS (personal arc day 0). */
  arcStart: string;
  /** Mission completions: dateKey -> slot ids done that day (A1/A2/Q1/Q2). */
  missions: Record<string, string[]>;
  /** Lifetime tallies. */
  adventures: number;
  questions: number;
  tickets: number;
  xp: number;
  bolts: number;
  /** Find Snoopster rounds found, by level. */
  snoopsterFound: number[];
  /** Last date Snoopster was found hiding in the 3D yard (Phase 2).
   *  One awarded yard find per day; extra finds are just for fun. */
  yardFindDate: string | null;
  /** Daily scavenger props in the 3D yard (Phase 2): date + item ids
   *  collected that date. A new date resets the set. */
  scavengerDate: string | null;
  scavengerFound: string[];
  /** Brain Games best scores by game id. */
  gameBest: Record<string, number>;
  /** Player avatar look from the changing station (2026-12-14). */
  avatar: AvatarLook;
  /** Earned avatar item ids (Jason's shirt, Leia's cape, ...). */
  earnedItems: string[];
  /** Design each earned item was received for — earnables arrive the
   *  same as the user's avatar (Amber, Dec 14 2026) and re-fit when
   *  the design changes. Item id -> design. */
  earnedItemDesigns: Record<string, AvatarDesign>;
  /** Currently worn earned item, if any. */
  equippedItem: string | null;
}

const KEY = 'lifeos-os-state-v1';

const fresh = (): OsState => ({
  arcStart: localDateKey(),
  missions: {},
  adventures: 0,
  questions: 0,
  tickets: 0,
  xp: 0,
  bolts: 0,
  snoopsterFound: [],
  yardFindDate: null,
  scavengerDate: null,
  scavengerFound: [],
  gameBest: {},
  avatar: DEFAULT_LOOK,
  earnedItems: [],
  earnedItemDesigns: {},
  equippedItem: null,
});

export function loadOsState(): OsState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const parsed = JSON.parse(raw) as Partial<OsState>;
    const avatar = { ...DEFAULT_LOOK, ...(parsed.avatar ?? {}) };
    // Older saves predate design-matched earnables: anything already
    // earned counts as received for the saved avatar's design.
    const earnedItemDesigns: Record<string, AvatarDesign> = { ...(parsed.earnedItemDesigns ?? {}) };
    for (const id of parsed.earnedItems ?? []) {
      if (!earnedItemDesigns[id]) earnedItemDesigns[id] = avatar.design ?? 'female';
    }
    return { ...fresh(), ...parsed, avatar, earnedItemDesigns };
  } catch {
    return fresh();
  }
}

function save(s: OsState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

/** Days since the player's arc began (0 = first day). */
export function arcDay(s: OsState, today = localDateKey()): number {
  const a = new Date(s.arcStart + 'T00:00:00').getTime();
  const b = new Date(today + 'T00:00:00').getTime();
  return Math.max(0, Math.floor((b - a) / 86400000));
}

/**
 * Color level 0..1. Starts full pink/teal, drains over the first ~3 weeks
 * of the personal arc toward grey (the Optimizer), and every mission /
 * game / find restores a slice. Full restoration is staged across
 * 6-7 weeks: drain floor rises as lifetime completions grow.
 * Characters and homes never fade — this only drives the yard dressing.
 */
export function colorLevel(s: OsState): number {
  const day = arcDay(s);
  const drained = Math.max(0.15, 1 - day / 21); // grey by ~week 3 if idle
  const restored = Math.min(0.85, (s.adventures + s.questions) * 0.01 + s.snoopsterFound.length * 0.02);
  return Math.min(1, Math.max(0.1, drained + restored * (day / 45)));
}

export function useOsState() {
  const [state, setState] = useState<OsState>(loadOsState);
  useEffect(() => { save(state); }, [state]);

  /** MARK DONE once per slot per day; past days are locked (no backfill). */
  const markMission = (slot: string) => {
    const today = localDateKey();
    setState((s) => {
      const done = s.missions[today] ?? [];
      if (done.includes(slot)) return s;
      const isAdventure = slot.startsWith('A');
      return {
        ...s,
        missions: { ...s.missions, [today]: [...done, slot] },
        adventures: s.adventures + (isAdventure ? 1 : 0),
        questions: s.questions + (isAdventure ? 0 : 1),
        tickets: s.tickets + 1,
        xp: s.xp + (isAdventure ? 15 : 10),
        bolts: s.bolts + 5,
      };
    });
  };

  const award = (patch: Partial<Pick<OsState, 'tickets' | 'xp' | 'bolts'>>) =>
    setState((s) => ({
      ...s,
      tickets: s.tickets + (patch.tickets ?? 0),
      xp: s.xp + (patch.xp ?? 0),
      bolts: s.bolts + (patch.bolts ?? 0),
    }));

  const recordFind = (level: number) =>
    setState((s) => s.snoopsterFound.includes(level) ? s : {
      ...s,
      snoopsterFound: [...s.snoopsterFound, level],
      tickets: s.tickets + 1, xp: s.xp + 20, bolts: s.bolts + 10,
    });

  /** Found Snoopster hiding in the 3D yard. Same award as a courtyard
   *  find, once per day so it can't be farmed by re-hiding him. */
  const recordYardFind = () => {
    const today = localDateKey();
    setState((s) => s.yardFindDate === today ? s : {
      ...s,
      yardFindDate: today,
      tickets: s.tickets + 1, xp: s.xp + 20, bolts: s.bolts + 10,
    });
  };

  /** Collect one of today's scavenger props in the 3D yard: +5 XP each,
   *  completing the day's set pays +1 ticket and +10 bolts. */
  const collectScavenger = (itemId: string, total: number) => {
    const today = localDateKey();
    setState((s) => {
      const found = s.scavengerDate === today ? s.scavengerFound : [];
      if (found.includes(itemId)) return s;
      const next = [...found, itemId];
      const complete = next.length >= total;
      return {
        ...s,
        scavengerDate: today,
        scavengerFound: next,
        xp: s.xp + 5,
        tickets: s.tickets + (complete ? 1 : 0),
        bolts: s.bolts + (complete ? 10 : 0),
      };
    });
  };

  const recordScore = (game: string, score: number) =>
    setState((s) => ({
      ...s,
      gameBest: { ...s.gameBest, [game]: Math.max(s.gameBest[game] ?? 0, score) },
      xp: s.xp + 10, bolts: s.bolts + 5,
    }));

  /** Save the look. Earned items re-fit to the (possibly new) design;
   *  an equipped item stays equipped and is re-cut automatically. */
  const setAvatar = (avatar: AvatarLook) =>
    setState((s) => ({
      ...s,
      avatar,
      earnedItemDesigns: Object.fromEntries(
        s.earnedItems.map((id) => [id, avatar.design ?? 'female']),
      ) as Record<string, AvatarDesign>,
    }));

  /** Receive an earned item in the user's current avatar design. */
  const receiveItem = (itemId: string) =>
    setState((s) => (s.earnedItems.includes(itemId) ? s : {
      ...s,
      earnedItems: [...s.earnedItems, itemId],
      earnedItemDesigns: { ...s.earnedItemDesigns, [itemId]: s.avatar.design ?? 'female' },
    }));

  /** Wear/take off an earned item; locked items can't be equipped. */
  const equipItem = (itemId: string | null) =>
    setState((s) => (itemId === null || s.earnedItems.includes(itemId) ? { ...s, equippedItem: itemId } : s));

  return { state, markMission, award, recordFind, recordYardFind, collectScavenger, recordScore, setAvatar, receiveItem, equipItem };
}
