import React, { useState } from 'react';
import { UserProfile } from '../types';
import { AskSnoopsterView } from './AskSnoopsterView';
import { CosmicCornerView } from './CosmicCornerView';
import { ExpansionsView } from './ExpansionsView';
import { CoinBalance } from './CoinBalance';
import type { DashboardTab } from './DashboardView';
import { ChevronLeft, MapPin, Megaphone, Inbox } from 'lucide-react';
import { useOsState } from '../os/osState';
import { OsYard, MissionBoard, LeaderboardCloak, type Resident } from '../os/OsYard';
import { FindSnoopster } from '../os/FindSnoopster';
import { LeiaDeck } from '../os/LeiaDeck';
import { BrainGames } from '../os/BrainGames';
import { AvatarCreator } from '../os/AvatarCreator';
import { Jukebox } from '../os/Jukebox';

interface OsHubViewProps {
  user: UserProfile;
  onNavigate: (tab: DashboardTab) => void;
  onSaveProfile: (patch: Partial<UserProfile>) => Promise<void> | void;
}

type Spot = 'hub' | 'avatar' | Resident;

/**
 * The OS in-app (built 2026-12-13, Amber approved): 2D clubhouse yard,
 * Christmas December dressing, four homes/residents hosting everything
 * (no helper bots), color drain/restoration on the player's personal
 * arc, mission board A1/A2/Q1/Q2 with MARK DONE once and no backfill,
 * Find Snoopster (no timer), eight Brain Games, Leia's 78-card deck,
 * and the All-Time leaderboard / Optimizer's cloak display.
 * Player character: Ambo. Single-player. Flat 2D tap interaction.
 * Tickets/XP/bolts are device-local until a server economy exists.
 */
export const OsHubView: React.FC<OsHubViewProps> = ({ user, onNavigate, onSaveProfile }) => {
  const [spot, setSpot] = useState<Spot>('hub');
  const { state, markMission, recordFind, recordScore, setAvatar, equipItem } = useOsState();

  const back = (
    <button onClick={() => setSpot('hub')}
      className="mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold font-mono-code uppercase tracking-wider bg-stone-200 dark:bg-white/10 text-stone-700 dark:text-stone-200">
      <ChevronLeft className="w-4 h-4" /> Back to the yard
    </button>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-mono-code uppercase tracking-widest text-rose-600 font-bold">
          The OS · in-app · single-player
        </div>
        <CoinBalance />
      </div>

      {/* Jukebox stays mounted across spots so the playlist keeps running
          around The OS; compact sticky bar outside the yard. */}
      <Jukebox compact={spot !== 'hub'} />

      {spot === 'hub' && (
        <>
          <OsYard state={state} onResident={setSpot} onAvatar={() => setSpot('avatar')} />
          <MissionBoard state={state} onMark={markMission} />
          <BrainGames best={state.gameBest} onScore={recordScore} />
          <LeaderboardCloak state={state} playerName={(user as { displayName?: string; name?: string }).displayName ?? (user as { name?: string }).name ?? 'Ambo'} />
          <section className="flex flex-wrap gap-2">
            <button onClick={() => onNavigate('field')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200">
              <MapPin className="w-3.5 h-3.5" /> The Field
            </button>
            <button onClick={() => onNavigate('wall')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200">
              <Megaphone className="w-3.5 h-3.5" /> Khaos Wall
            </button>
            <button onClick={() => onNavigate('inbox')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200">
              <Inbox className="w-3.5 h-3.5" /> DMs
            </button>
          </section>
        </>
      )}

      {spot === 'avatar' && (
        <div className="space-y-5">
          {back}
          <AvatarCreator look={state.avatar} earnedItems={state.earnedItems} equippedItem={state.equippedItem}
            onSave={setAvatar} onEquip={equipItem} />
        </div>
      )}

      {spot === 'snoopster' && (
        <div className="space-y-5">
          {back}
          <FindSnoopster found={state.snoopsterFound} onFound={recordFind} />
          <AskSnoopsterView userId={user.id} />
        </div>
      )}

      {spot === 'ambo' && (
        <div className="space-y-5">
          {back}
          <p className="text-sm text-stone-600 dark:text-stone-300">
            You're Ambo. Your side quest: Snoopster is hiding somewhere in the courtyard again.
          </p>
          <FindSnoopster found={state.snoopsterFound} onFound={recordFind} />
          <MissionBoard state={state} onMark={markMission} />
        </div>
      )}

      {spot === 'leia' && (
        <div className="space-y-5">
          {back}
          <LeiaDeck />
          <CosmicCornerView user={user} onEditProfile={() => onNavigate('profile')} onSaveProfile={onSaveProfile} />
        </div>
      )}

      {spot === 'jb' && (
        <div>
          {back}
          <p className="text-xs text-stone-500 dark:text-stone-400 mb-3">
            JB minds the shop from his ramp home. Browsing only; purchases stay coming-soon until a payment provider is wired.
          </p>
          <ExpansionsView />
        </div>
      )}
    </div>
  );
};
