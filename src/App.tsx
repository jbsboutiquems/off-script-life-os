import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { UserProfile, DailyEntry, PersonalitySnapshot, Goal, AntiGoal, WeeklyFlightDebrief, MonthlyMoneyMap, KhaosPointEntry, FlightCrewContact } from './types';
import { api, AuthError } from './services/api';
import { initTheme, getTheme, cycleTheme, type KhaosTheme } from './theme';
import { TRIAL_DEMO, DEMO_USER, APK_DOWNLOAD_URL, promptAppDownload } from './lib/trialDemo';
import { Header } from './components/Header';
import { FolderTabs, type FolderSection } from './components/FolderTabs';
import { FieldView } from './components/FieldView';
import { FIELD_ENABLED } from './lib/fieldStaging';
import { NotificationBell } from './components/NotificationBell';
// Perf: tab views load on demand via React.lazy so first paint only ships
// the dashboard/auth shell. Field stays eager (untouched by this pass);
// every other door splits into its own chunk, fetched when opened.
// (World views removed 2026-11-25 per Amber — doors removed, Clubhouse
// is a standalone Horizon game, separate from the app. The 2D OS hub
// returns 2026-11-30 per Amber, Largest scope: an in-app original,
// not the removed 3D world and not a Horizon copy.)
// No copy or behaviour changes — Suspense fallbacks are blank while a
// chunk loads.
const OsHubView = lazy(() => import('./components/OsHubView').then((m) => ({ default: m.OsHubView })));
const CommunityView = lazy(() => import('./components/CommunityView').then((m) => ({ default: m.CommunityView })));
const ExpansionsView = lazy(() => import('./components/ExpansionsView').then((m) => ({ default: m.ExpansionsView })));
const FaqView = lazy(() => import('./components/FaqView').then((m) => ({ default: m.FaqView })));
import { AuthScreen } from './components/AuthScreen';
import { OAuthUsernameStep } from './components/OAuthUsernameStep';
import { DashboardView, type DashboardTab } from './components/DashboardView';
const CosmicCornerView = lazy(() => import('./components/CosmicCornerView').then((m) => ({ default: m.CosmicCornerView })));
const HolidaysView = lazy(() => import('./components/HolidaysView').then((m) => ({ default: m.HolidaysView })));
const TourGuideView = lazy(() => import('./components/TourGuideView').then((m) => ({ default: m.TourGuideView })));
const DailyOSView = lazy(() => import('./components/DailyOSView').then((m) => ({ default: m.DailyOSView })));
const IntentCard = lazy(() => import('./components/IntentCard').then((m) => ({ default: m.IntentCard })));
const AskSnoopsterView = lazy(() => import('./components/AskSnoopsterView').then((m) => ({ default: m.AskSnoopsterView })));
const Big6GoalsTracker = lazy(() => import('./components/Big6GoalsTracker').then((m) => ({ default: m.Big6GoalsTracker })));
const IdentityProfileView = lazy(() => import('./components/IdentityProfileView').then((m) => ({ default: m.IdentityProfileView })));
const ProfileView = lazy(() => import('./components/ProfileView').then((m) => ({ default: m.ProfileView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const MyPicturesView = lazy(() => import('./components/MyPicturesView').then((m) => ({ default: m.MyPicturesView })));
const WeeklyDebriefView = lazy(() => import('./components/WeeklyDebriefView').then((m) => ({ default: m.WeeklyDebriefView })));
const MonthlyMoneyMapView = lazy(() => import('./components/MonthlyMoneyMapView').then((m) => ({ default: m.MonthlyMoneyMapView })));
const ThemesGalleryView = lazy(() => import('./components/ThemesGalleryView').then((m) => ({ default: m.ThemesGalleryView })));
const StickersSheetModal = lazy(() => import('./components/StickersSheetModal').then((m) => ({ default: m.StickersSheetModal })));
import type { ShareContextType } from './components/SocialShareModal';
const SocialShareModal = lazy(() => import('./components/SocialShareModal').then((m) => ({ default: m.SocialShareModal })));
const UnlockScreen = lazy(() => import('./components/UnlockScreen').then((m) => ({ default: m.UnlockScreen })));
const CoverArtView = lazy(() => import('./components/CoverArtView').then((m) => ({ default: m.CoverArtView })));
const KhaosTrendline = lazy(() => import('./components/KhaosTrendline').then((m) => ({ default: m.KhaosTrendline })));
const KhaosPointsView = lazy(() => import('./components/KhaosPointsView').then((m) => ({ default: m.KhaosPointsView })));
const FlightCrewView = lazy(() => import('./components/FlightCrewView').then((m) => ({ default: m.FlightCrewView })));
const DriveBackupView = lazy(() => import('./components/DriveBackupView').then((m) => ({ default: m.DriveBackupView })));
const OnboardingTour = lazy(() => import('./components/OnboardingTour').then((m) => ({ default: m.OnboardingTour })));
const RemindersView = lazy(() => import('./components/RemindersView').then((m) => ({ default: m.RemindersView })));
const SearchView = lazy(() => import('./components/SearchView').then((m) => ({ default: m.SearchView })));
const InboxView = lazy(() => import('./components/InboxView').then((m) => ({ default: m.InboxView })));
const FrontMatterView = lazy(() => import('./components/frontmatter').then((m) => ({ default: m.FrontMatterView })));
import { AdminView } from './components/AdminView';
import { syncNativeReminders } from './lib/nativeNotifications';
import { InstallBanner } from './components/InstallBanner';
import { UpdateBanner } from './components/UpdateBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AiConsentGate } from './components/AiConsentGate';
import { AndroidPermissionGate } from './components/AndroidPermissionGate';
import { TestModeNotice } from './components/TestModeNotice';
import LaunchDarklyBanner from './components/LaunchDarklyBanner';
import { TrialDownloadPrompt } from './components/TrialDownloadPrompt';
import { computeStreak } from './lib/streaks';
import { localDateKey } from './lib/dates';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { getBuddy, saveBuddy, type BuddyProfile } from './buddy';
import { fitPictureBytes } from './lib/profilePicture';
const BuddyCreator = lazy(() => import('./components/BuddyCreator').then((m) => ({ default: m.BuddyCreator })));
import { BeastHost } from './components/BeastHost';
import { ChevronLeft, Activity, Mail } from 'lucide-react';

initTheme();

type ActiveTab = 'dashboard' | DashboardTab;

function blankDailyEntry(dateStr: string): DailyEntry {
  return {
    id: `entry_${dateStr}`,
    entry_date: dateStr,
    morning_intention: '',
    today_i_am: '',
    anchor_question_answer: '',
    priorities: ['', '', ''],
    midday_checkin: '',
    micro_dare_completed: false,
    micro_dare_notes: '',
    evening_notes: '',
    khaos_score: 5,
    updated_at: new Date().toISOString()
  };
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [oauthPending, setOauthPending] = useState<{ key: string; provider: 'google' | 'facebook' } | null>(null);
  const [theme, setTheme] = useState<KhaosTheme>(() => getTheme());
  const [buddy, setBuddy] = useState<BuddyProfile | null>(null);
  const [buddyCreatorOpen, setBuddyCreatorOpen] = useState(false);
  const [currentDate, setCurrentDate] = useState<string>(() => {
    return localDateKey();
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [stickersModalOpen, setStickersModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareContext, setShareContext] = useState<ShareContextType>('daily');
  const [allEntries, setAllEntries] = useState<DailyEntry[]>([]);

  // Core data states
  const [dailyEntry, setDailyEntry] = useState<DailyEntry>(() => blankDailyEntry(localDateKey()));
  const [latestSnapshot, setLatestSnapshot] = useState<PersonalitySnapshot | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [antiGoals, setAntiGoals] = useState<AntiGoal[]>([]);
  const [points, setPoints] = useState<KhaosPointEntry[]>([]);
  const [flightCrew, setFlightCrew] = useState<FlightCrewContact[]>([]);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [debriefs, setDebriefs] = useState<WeeklyFlightDebrief[]>([]);
  const [moneyMaps, setMoneyMaps] = useState<MonthlyMoneyMap[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [tourDismissed, setTourDismissed] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Timer-safe toast: a new message replaces the current one and restarts the
  // clock, so an older timer can never clear a newer toast.
  const showToast = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMessage(msg);
    toastTimer.current = setTimeout(() => {
      setToastMessage(null);
      toastTimer.current = null;
    }, 3000);
  };

  const pointsTotal = points.reduce((s, p) => s + p.points, 0);

  // Award khaos points and refresh the ledger. Dedupe is enforced server-side by ref.
  const awardPoints = async (action: 'daily_log' | 'micro_dare' | 'weekly_debrief' | 'antigoal_quashed' | 'goal_completed' | 'diagnostic_run' | 'share_fired', ref: string, label: string) => {
    try {
      const result = await api.awardPoints(action, ref, label);
      if (!result.duplicate) {
        const list = await api.getPoints();
        setPoints(list);
        showToast(`+${result.entry.points} Khaos Points — ${label}`);
      }
    } catch (e) {
      if (!(e instanceof AuthError)) console.warn('Points award failed', e);
    }
  };

  const handleOpenShare = (context: ShareContextType = 'daily') => {
    setShareContext(context);
    setShareModalOpen(true);
  };

  const handleLogout = async (silent = false) => {
    if (TRIAL_DEMO) {
      // The demo visitor has no account to log out of. The header's
      // logout door is an auth door, and auth doors in the demo prompt
      // the app download instead (owner rule, 2026-10-23).
      if (!silent) promptAppDownload();
      return;
    }
    try {
      await api.logout();
    } catch {
      // clearing the local token is what matters
    }
    // Clear every scrap of account data so the next login starts clean.
    setUser(null);
    setGoals([]);
    setAntiGoals([]);
    setPoints([]);
    setFlightCrew([]);
    setAllEntries([]);
    setDebriefs([]);
    setMoneyMaps([]);
    setDueCount(0);
    setUnreadCount(0);
    setTourDismissed(false);
    setLatestSnapshot(null);
    setDailyEntry(blankDailyEntry(currentDate));
    setActiveTab('dashboard');
    if (!silent) showToast('Logged out. Khaos contained.');
  };

  // Full data load after authentication.
  // Offline-first: flush any queued writes first, then load — each getter
  // falls back to its last-known local copy, so a failed network still
  // restores the bundle. allSettled so one failing getter can't wipe the
  // rest (a 401 still logs out via the api auth-failure handler).
  const loadAll = async () => {
    try {
      await api.flushOutbox();
    } catch {
      // Flush failures are non-fatal; the queue retries on the next reconnect.
    }
    const settled = await Promise.allSettled([
      api.getDailyEntry(currentDate),
      api.getSnapshots(),
      api.getGoals(),
      api.getAntiGoals(),
      api.getAllDailyEntries(),
      api.getPoints(),
      api.getFlightCrew(),
      api.getAllDebriefs(),
      api.getAllMoneyMaps()
    ]);
    const val = <T,>(i: number): T | null => {
      const r = settled[i];
      return r.status === 'fulfilled' ? (r.value as T | null) : null;
    };

    const e = val<any>(0);
    const snaps = val<any[]>(1);
    const g = val<any[]>(2);
    const ags = val<any[]>(3);
    const allE = val<any[]>(4);
    const pts = val<any[]>(5);
    const crew = val<any[]>(6);
    const debs = val<any[]>(7);
    const mms = val<any[]>(8);

    if (e) setDailyEntry(e);
    if (snaps && snaps.length > 0) setLatestSnapshot(snaps[0]);
    if (g) setGoals(g);
    if (ags) setAntiGoals(ags);
    if (allE) setAllEntries(allE);
    if (pts) setPoints(pts);
    if (crew) setFlightCrew(crew);
    if (debs) setDebriefs(debs);
    if (mms) setMoneyMaps(mms);
    refreshBadgeCounts();
  };

  // Bell badges: due reminders + inbox unread. Refreshed on login and periodically.
  const refreshBadgeCounts = async () => {
    try {
      const [rem, threads] = await Promise.all([
        api.getDueReminders().catch(() => null),
        api.getInboxThreads().catch(() => []),
      ]);
      if (rem) setDueCount((rem.due || []).length);
      setUnreadCount((threads || []).reduce((n: number, t: any) => n + (t.unread || 0), 0));
    } catch {
      // badges are decorative; silence is fine
    }
  };

  // Auth bootstrap: restore session if a token exists, then load data.
  // Also handles OAuth callbacks: #oauth=<token> (signed in) and
  // #oauth_pending=<key>&provider=<p> (must choose a username first).
  useEffect(() => {
    let isActive = true;
    // Trial demo: no session exists, so a 401 must never "log out" the
    // visitor back to an auth form — the demo has no auth form.
    api.onAuthFailure(TRIAL_DEMO ? () => {} : () => {
      if (isActive) handleLogout(true);
    });
    (async () => {
      if (TRIAL_DEMO) {
        // Demo build: walk in as the visitor. No token, no sign-in
        // wall — browsing is the whole point, and anything that writes
        // words routes to the download prompt instead.
        if (isActive) {
          setUser(DEMO_USER);
          await loadAll();
          setAuthLoading(false);
        }
        return;
      }
      const hash = window.location.hash || '';
      const oauthToken = /#oauth=([a-f0-9]+)/.exec(hash)?.[1];
      const pendingMatch = /#oauth_pending=([a-f0-9]+)&provider=(google|facebook)/.exec(hash);
      if (oauthToken) {
        api.setToken(oauthToken);
        window.history.replaceState(null, '', window.location.pathname);
      } else if (pendingMatch) {
        window.history.replaceState(null, '', window.location.pathname);
        if (isActive) {
          setOauthPending({ key: pendingMatch[1], provider: pendingMatch[2] as 'google' | 'facebook' });
          setAuthLoading(false);
        }
        return;
      }
      if (api.getToken()) {
        try {
          const me = await api.getMe();
          if (!isActive) return;
          setUser(me);
          await loadAll();
        } catch (e) {
          if (!(e instanceof AuthError)) console.warn('Session restore failed', e);
        }
      }
      if (isActive) setAuthLoading(false);
    })();
    return () => {
      isActive = false;
      api.onAuthFailure(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Buddy: load on login; first-run creation flow.
  // Server is the source of truth (Amber, Nov 27, 2026): Jason's buddy
  // vanished because it lived only in the phone's localStorage and the
  // server sync silently failed (the old 100kb JSON limit rejected the
  // photo-carrying save). localStorage is now only a fast cache — on login
  // the two copies are reconciled both ways, so a buddy survives app
  // updates, storage clears, and logging in on another device.
  useEffect(() => {
    if (!user) {
      return;
    }
    // Re-schedule on-device reminder notifications from the stored settings.
    void syncNativeReminders({
      dailyEnabled: !!(user as any).reminder_daily_enabled,
      dailyTime: (user as any).reminder_daily_time || '20:00',
      weeklyEnabled: !!(user as any).reminder_weekly_enabled,
      weeklyDay: typeof (user as any).reminder_weekly_day === 'number' ? (user as any).reminder_weekly_day : 0,
      weeklyTime: (user as any).reminder_weekly_time || '18:00',
    });
    const existing = getBuddy();
    const fromProfile = (user as any).buddy as BuddyProfile | undefined;
    const resolved = existing || fromProfile || null;
    setBuddy(resolved);
    // Self-heal, both directions: a local buddy the server never got is
    // pushed up (this is what recovers a buddy after a storage clear if
    // the phone still has it, and it re-syncs after an offline save);
    // a server buddy with no local copy is written back to the cache.
    try {
      const newer = (a?: BuddyProfile | null, b?: BuddyProfile | null) =>
        Date.parse(a?.updatedAt || '') > Date.parse(b?.updatedAt || '');
      if (existing && (!fromProfile || newer(existing, fromProfile))) {
        void fitPictureBytes(existing.customImage || '').then((fitted) => {
          const toSync = fitted === (existing.customImage || '') ? existing : { ...existing, customImage: fitted };
          api.updateUser({ buddy: toSync } as any).then(
            (updated) => setUser(updated),
            () => { /* stays local-only until next login; the toast below covers it */ },
          );
        });
      } else if (!existing && fromProfile) {
        saveBuddy(fromProfile);
      }
    } catch { /* cache unavailable — server copy still rules */ }
    try {
      // Trial demo: never auto-open the buddy creator over the browsing —
      // a demo visitor who wants a buddy gets one in the app.
      if (!resolved && !TRIAL_DEMO && !localStorage.getItem('offscript_buddy_onboarded')) {
        setBuddyCreatorOpen(true);
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleSaveBuddy = async (profile: BuddyProfile) => {
    // Shrink an oversized custom photo before saving, so the server sync
    // never trips the body-size limit (the old silent failure that lost
    // Jason's buddy photo). Local cache first (fast), server second.
    let toSave = profile;
    try {
      if (profile.customImage) {
        const fitted = await fitPictureBytes(profile.customImage);
        if (fitted !== profile.customImage) toSave = { ...profile, customImage: fitted };
      }
    } catch { /* keep the original; the server save below will say if it fails */ }
    saveBuddy(toSave);
    setBuddy(toSave);
    try { localStorage.setItem('offscript_buddy_onboarded', '1'); } catch { /* ignore */ }
    // Server is the source of truth: the buddy must land there, or it dies
    // with the phone's storage. A failed sync is surfaced, not swallowed.
    try {
      const updated = await api.updateUser({ buddy: toSave } as any);
      setUser(updated);
    } catch {
      setUser((u) => (u ? { ...u, buddy: toSave } : u));
      showToast('Buddy saved on this phone — it will sync to your account when you’re back online.');
    }
  };

  // Poll badge counts quietly while signed in (no WebSockets in this prototype).
  useEffect(() => {
    if (!user) return;
    const id = setInterval(refreshBadgeCounts, 60000);
    const onFocus = () => refreshBadgeCounts();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Reconnect: replay queued offline writes (loadAll flushes first) and
  // refresh from the server so replayed writes appear immediately.
  useEffect(() => {
    if (!user) return;
    const onOnline = () => { loadAll(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, currentDate]);

  const handleFinishOnboarding = async (dontShowAgain: boolean) => {
    setTourDismissed(true);
    if (dontShowAgain && user) {
      await handleSaveProfile({ onboarding_seen: true });
    }
  };

  const showTour = !!user && !user.onboarding_seen && !tourDismissed;

  // Jump to a search result's door.
  const handleSearchNavigate = (door: string, target?: string) => {
    if (door === 'flight-log') {
      if (target) setCurrentDate(target);
      setActiveTab('daily');
    } else if (door === 'goals') setActiveTab('goals');
    else if (door === 'anti-goals') setActiveTab('antigoals');
    else if (door === 'debrief') setActiveTab('weekly');
    else if (door === 'money') setActiveTab('money');
    else if (door === 'crew') setActiveTab('crew');
    else if (door === 'holidays') setActiveTab('holidays');
  };

  const streak = computeStreak(allEntries.map((e) => e.entry_date), localDateKey());

  // Android hardware back (OS-012, amended by Amber 2026-10-22): single
  // presses navigate — close the topmost overlay first, then step back to
  // the dashboard. The app itself closes only on a TRIPLE tap of back:
  // three presses inside two seconds, from anywhere. A lone press on the
  // dashboard shows the hint instead of exiting. The refs keep the
  // once-registered listener reading live state.
  const backStateRef = useRef({ activeTab, stickersModalOpen, shareModalOpen, buddyCreatorOpen });
  useEffect(() => {
    backStateRef.current = { activeTab, stickersModalOpen, shareModalOpen, buddyCreatorOpen };
  }, [activeTab, stickersModalOpen, shareModalOpen, buddyCreatorOpen]);

  const backPressesRef = useRef<number[]>([]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => void } | undefined;
    CapApp.addListener('backButton', () => {
      const now = Date.now();
      backPressesRef.current = [...backPressesRef.current.filter((t) => now - t < 2000), now];
      if (backPressesRef.current.length >= 3) {
        backPressesRef.current = [];
        CapApp.exitApp();
        return;
      }
      const s = backStateRef.current;
      if (s.stickersModalOpen) { setStickersModalOpen(false); return; }
      if (s.shareModalOpen) { setShareModalOpen(false); return; }
      if (s.buddyCreatorOpen) { setBuddyCreatorOpen(false); return; }
      if (s.activeTab !== 'dashboard') { setActiveTab('dashboard'); return; }
      setToastMessage('Tap back 3 times to close the app');
      setTimeout(() => setToastMessage(null), 2000);
    }).then((h) => { handle = h; }).catch(() => { /* back handling is best-effort */ });
    return () => { handle?.remove(); };
  }, []);

  // Reload the day's entry when the date changes (authenticated only).
  useEffect(() => {
    if (!user) return;
    let isActive = true;
    api.getDailyEntry(currentDate)
      .then((e) => {
        if (isActive) setDailyEntry(e || blankDailyEntry(currentDate));
      })
      .catch((err) => {
        if (!(err instanceof AuthError)) console.warn('Entry reload failed', err);
      });
    return () => { isActive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDate]);

  // Handle Saving Daily Entry
  const handleSaveDailyEntry = async (updates: Partial<DailyEntry>) => {
    const updatedEntry: DailyEntry = {
      ...dailyEntry,
      ...updates,
      entry_date: currentDate,
      updated_at: new Date().toISOString()
    };
    setDailyEntry(updatedEntry);

    // Update allEntries array for immediate chart refresh
    setAllEntries(prev => {
      const idx = prev.findIndex(item => item.entry_date === currentDate);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updatedEntry;
        return copy;
      }
      return [...prev, updatedEntry];
    });

    try {
      await api.saveDailyEntry(updatedEntry);
      showToast("Daily Flight Log saved.");
    } catch (err) {
      if (!(err instanceof AuthError)) showToast("Saved locally.");
    }
    awardPoints('daily_log', `daily_log:${currentDate}`, `Daily Flight Log · ${currentDate}`);
    if (updatedEntry.micro_dare_completed) {
      awardPoints('micro_dare', `micro_dare:${currentDate}`, `Micro-Dare · ${currentDate}`);
    }
  };

  // Handle Running Intent Diagnostic
  const handleRunDiagnostic = async () => {
    if (!user) return;
    setIsDiagnosing(true);
    try {
      const snapshot = await api.runIntentDiagnostic({
        entry_date: currentDate,
        evening_notes: dailyEntry.evening_notes || '',
        morning_intention: dailyEntry.morning_intention || '',
        midday_checkin: dailyEntry.midday_checkin || '',
        khaos_score: dailyEntry.khaos_score || 5,
        user_profile: user
      });

      setLatestSnapshot(snapshot);
      setActiveTab('diagnostic');
      showToast("Intent reading complete! Honest mirror updated.");
      awardPoints('diagnostic_run', `diagnostic_run:${currentDate}`, `The Intent · ${currentDate}`);
    } catch (err) {
      if (!(err instanceof AuthError)) {
        console.error("Diagnosis error:", err);
        showToast("Failed to run diagnosis. Check server connection.");
      }
    } finally {
      setIsDiagnosing(false);
    }
  };

  // Goals Handlers
  const handleAddGoal = async (newGoal: Omit<Goal, 'id' | 'created_at' | 'is_completed'>) => {
    try {
      const created = await api.createGoal(newGoal);
      setGoals([...goals, created]);
      showToast("Goal committed to slot.");
    } catch (err) {
      // Local fallback is only for an unreachable server. Validation errors
      // (like the six-goal maximum) must surface, not create an extra goal.
      if (err instanceof TypeError) {
        const fallbackGoal: Goal = {
          ...newGoal,
          id: `goal_${Date.now()}`,
          is_completed: false,
          created_at: new Date().toISOString()
        };
        setGoals([...goals, fallbackGoal]);
        showToast("Goal committed locally.");
      } else if (!(err instanceof AuthError)) {
        showToast(err instanceof Error ? err.message : "Could not add goal.");
      }
    }
  };

  const handleToggleGoal = async (id: string, isCompleted: boolean) => {
    try {
      await api.updateGoal(id, { is_completed: isCompleted });
    } catch (e) {
      if (!(e instanceof AuthError)) console.warn(e);
    }
    setGoals(goals.map(g => g.id === id ? { ...g, is_completed: isCompleted } : g));
    if (isCompleted) {
      const goal = goals.find(g => g.id === id);
      awardPoints('goal_completed', `goal_completed:${id}`, `Goal completed: ${goal?.title || id}`);
    }
  };

  const handleDeleteGoal = async (id: string) => {
    try {
      await api.deleteGoal(id);
    } catch (e) {
      if (!(e instanceof AuthError)) console.warn(e);
    }
    setGoals(goals.filter(g => g.id !== id));
    showToast("Goal removed from slot.");
  };

  // Anti-Goals Handlers
  const handleAddAntiGoal = async (newAntiGoal: Omit<AntiGoal, 'id' | 'created_at' | 'is_completed'> & { is_completed?: boolean }) => {
    try {
      const created = await api.createAntiGoal(newAntiGoal);
      setAntiGoals(prev => [...prev, created]);
      showToast("Anti-Goal commitment logged.");
    } catch (err) {
      if (err instanceof AuthError) return;
      const fallback: AntiGoal = {
        ...newAntiGoal,
        id: `antigoal_${Date.now()}`,
        is_completed: Boolean(newAntiGoal.is_completed),
        created_at: new Date().toISOString()
      };
      setAntiGoals(prev => [...prev, fallback]);
      showToast("Anti-Goal logged locally.");
    }
  };

  const handleToggleAntiGoal = async (id: string, isCompleted: boolean) => {
    try {
      await api.updateAntiGoal(id, { is_completed: isCompleted });
    } catch (e) {
      if (!(e instanceof AuthError)) console.warn(e);
    }
    setAntiGoals(prev => prev.map(ag => ag.id === id ? { ...ag, is_completed: isCompleted } : ag));
    if (isCompleted) {
      showToast("Habit eliminated! Strikethrough protocol active.");
      const ag = antiGoals.find(a => a.id === id);
      awardPoints('antigoal_quashed', `antigoal_quashed:${id}`, `Anti-Goal quashed: ${ag?.title || id}`);
    } else {
      showToast("Anti-Goal reopened as active commitment.");
    }
  };

  const handleDeleteAntiGoal = async (id: string) => {
    try {
      await api.deleteAntiGoal(id);
    } catch (e) {
      if (!(e instanceof AuthError)) console.warn(e);
    }
    setAntiGoals(prev => prev.filter(ag => ag.id !== id));
    showToast("Anti-Goal removed.");
  };

  // Profile Save Handler
  const handleSaveProfile = async (profileUpdates: Partial<UserProfile>) => {
    if (!user) return;
    const updated = { ...user, ...profileUpdates };
    setUser(updated);
    try {
      await api.updateUser(updated);
      showToast("Identity Base updated.");
    } catch (err) {
      if (!(err instanceof AuthError)) showToast("Identity Base saved locally.");
    }
  };

  // Flight Crew Handlers
  const handleAddCrewContact = async (data: Omit<FlightCrewContact, 'id' | 'created_at'>) => {
    try {
      const created = await api.createFlightCrewContact(data);
      setFlightCrew(prev => [...prev, created]);
      showToast("Contact added to the flight crew.");
    } catch (err) {
      if (!(err instanceof AuthError)) showToast("Could not add contact.");
    }
  };

  const handleUpdateCrewContact = async (id: string, updates: Partial<FlightCrewContact>) => {
    try {
      const updated = await api.updateFlightCrewContact(id, updates);
      setFlightCrew(prev => prev.map(c => c.id === id ? updated : c));
      showToast("Contact updated.");
    } catch (err) {
      if (!(err instanceof AuthError)) showToast("Could not update contact.");
    }
  };

  const handleDeleteCrewContact = async (id: string) => {
    try {
      await api.deleteFlightCrewContact(id);
      setFlightCrew(prev => prev.filter(c => c.id !== id));
      showToast("Contact removed from crew.");
    } catch (err) {
      if (!(err instanceof AuthError)) showToast("Could not remove contact.");
    }
  };

  const handleToggleAppTheme = () => {
    const next = cycleTheme();
    setTheme(next);
  };

  // ---------- Auth gate ----------
  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-cream-canvas text-stone-600 dark:bg-[#000a15] dark:text-stone-300">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-rose-600" />
          <p className="font-mono-code text-xs uppercase tracking-widest">Waking up the khaos…</p>
        </div>
      </main>
    );
  }

  if (oauthPending && !user) {
    return (
      <OAuthUsernameStep
        pendingKey={oauthPending.key}
        provider={oauthPending.provider}
        onAuthed={(authedUser) => {
          setOauthPending(null);
          setUser(authedUser);
          setActiveTab('dashboard');
          loadAll();
        }}
      />
    );
  }

  if (!user) {
    if (TRIAL_DEMO) {
      // Unreachable in practice — the demo always walks in as the
      // visitor — but the demo must never render an auth form. The
      // only door here is the download.
      return (
        <main className="flex min-h-screen items-center justify-center bg-cream-canvas text-stone-700 dark:bg-[#000a15] dark:text-stone-200 px-4">
          <div className="text-center max-w-sm">
            <p className="font-display-punch text-2xl font-black text-slate-900 dark:text-cream-canvas">Life OS: Off*Script</p>
            <p className="mt-2 text-sm">
              This demo browses without an account. The full app — accounts,
              posting, your people — is a free download.
            </p>
            <a
              href={APK_DOWNLOAD_URL}
              className="mt-5 inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-600 to-amber-600 text-white text-sm font-black shadow-md"
            >
              Download the free app
            </a>
          </div>
        </main>
      );
    }
    return (
      <AuthScreen
        onAuthed={(authedUser) => {
          setUser(authedUser);
          setActiveTab('dashboard');
          loadAll();
        }}
      />
    );
  }

  const onOpenDashboardDoor = (tab: DashboardTab) => {
    // "Today's mission" and the Daily Flight Log door mean TODAY: reset
    // the viewed date, otherwise the door reopens whatever date the
    // Trendline last left behind (Finding 2).
    if (tab === 'daily') setCurrentDate(localDateKey());
    setActiveTab(tab);
  };

  // Folder-tab navigation: core sections as planner dividers.
  // Field restored 2026-11-30 per Amber (FIELD_ENABLED=true) as part of
  // the OS hub; a stale 'field' tab falls through to 'daily' if the flag
  // is ever off again. The OS hub returns 2026-11-30 (Largest scope) as
  // its own 2D in-app version — not the 3D world removed 2026-11-25.
  const activeSection: FolderSection =
    activeTab === 'wall' ? 'wall'
    : activeTab === 'inbox' ? 'dms'
    : activeTab === 'diagnostic' ? 'snoopster'
    : activeTab === 'field' && FIELD_ENABLED ? 'field'
    : activeTab === 'world' ? 'world'
    : activeTab === 'daily' ? 'daily'
    : 'dashboard';

  const handleSelectSection = (s: FolderSection) => {
    // QA Dec 18: the Daily tab must open the Daily Flight Log itself
    // (same target as its dashboard door), not just highlight over the
    // dashboard. World tab and The OS door already share 'world'.
    if (s === 'daily') { setCurrentDate(localDateKey()); setActiveTab('daily'); return; }
    setActiveTab(
      s === 'wall' ? 'wall'
      : s === 'dms' ? 'inbox'
      : s === 'snoopster' ? 'diagnostic'
      : s === 'field' ? (FIELD_ENABLED ? 'field' : 'dashboard')
      : s === 'world' ? 'world'
      : 'dashboard',
    );
  };

  const menuItems = [
    // 2026-11-01 red-X cleanup: Flight Crew, Reminders, Drive Backup and
    // Unlock Packs are removed from the menu as well as the Dashboard grid.
    // Header shortcuts for Search / Inbox / Reminders and the FolderTabs
    // sections still exist — removing those is a separate, flagged decision.
    { id: 'profile', label: 'Profile' },
    { id: 'settings', label: 'Settings' },
    { id: 'identity', label: 'Identity Base' },
    { id: 'frontmatter', label: 'FrontMatter' },
    { id: 'expansions', label: 'Expansions' },
    { id: 'faq', label: 'FAQ' },
    // Admin panel: only for admins (server-gated via is_admin).
    ...(user.is_admin ? [{ id: 'admin', label: 'Admin' }] : []),
  ];
  const menuIds = menuItems.map(m => m.id);
  const activeMenuId = menuIds.includes(activeTab) ? activeTab : null;

  return (
    <div className="min-h-screen bg-cream-canvas text-stone-900 dark:bg-[#000a15] dark:text-cream-canvas flex flex-col font-sans selection:bg-rose-200 selection:text-rose-900 pb-[env(safe-area-inset-bottom)]">

      {/* LaunchDarkly first-flag test banner — shows only when the
          `hello-world` flag is on, otherwise renders nothing. */}
      <LaunchDarklyBanner />

      {/* Trial demo: no install banner, ever (owner rule) — the only
          install path in the demo is the gated download prompt. */}
      {!TRIAL_DEMO && <InstallBanner />}
      {TRIAL_DEMO && <TrialDownloadPrompt />}
      <UpdateBanner />
      <TestModeNotice />

      <Header
        username={user.khaos_name}
        profilePicture={user.profile_picture}
        pointsTotal={pointsTotal}
        activeTab={activeTab}
        theme={theme}
        dueCount={dueCount}
        unreadCount={unreadCount}
        toggleTheme={handleToggleAppTheme}
        onDashboard={() => setActiveTab('dashboard')}
        onOpenProfile={() => setActiveTab('profile')}
        onOpenPoints={() => setActiveTab('points')}
        onOpenSearch={() => setActiveTab('search')}
        onOpenInbox={() => setActiveTab('inbox')}
        onOpenReminders={() => setActiveTab('reminders')}
        onLogout={() => handleLogout()}
        buddy={buddy}
        onOpenBuddy={() => setBuddyCreatorOpen(true)}
        isVisitor={TRIAL_DEMO}
      />

      {/* Folder-divider navigation */}
      <FolderTabs
        activeSection={activeSection}
        onSelect={handleSelectSection}
        unreadCount={unreadCount}
        menuItems={menuItems}
        activeMenuId={activeMenuId}
        onSelectMenu={(id) => setActiveTab(id as ActiveTab)}
        rightSlot={<NotificationBell />}
      />

      {/* Email verification nudge */}
      {user.email && !user.emailVerified && (
        <div className="bg-amber-100 dark:bg-amber-950/60 border-b-2 border-amber-300 dark:border-amber-700/50 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              <Mail className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
              {user.email} isn't verified yet. Click the link we sent — it takes ten seconds.
            </p>
            <button
              onClick={async () => {
                try {
                  await api.resendVerification();
                  showToast('Verification email re-sent. Check your inbox.');
                } catch (e) {
                  showToast(e instanceof Error ? e.message : 'Could not resend.');
                }
              }}
              className="text-[11px] font-bold font-mono-code uppercase tracking-wider px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-white rounded-lg transition-colors"
            >
              Re-send email
            </button>
          </div>
        </div>
      )}

      {/* Main App Layout: Dashboard + section views */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">

        {/* Back to dashboard breadcrumb */}
        {activeTab !== 'dashboard' && (
          <button
            onClick={() => setActiveTab('dashboard')}
            className="mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold font-mono-code uppercase tracking-wider bg-stone-200 dark:bg-white/10 text-stone-700 dark:text-stone-200 hover:bg-stone-300 dark:hover:bg-white/20 transition-colors print:hidden"
          >
            <ChevronLeft className="w-4 h-4" /> All doors
          </button>
        )}

        <main className="min-w-0">
          <Suspense fallback={null}>
          {activeTab === 'dashboard' && (
            <DashboardView
              user={user}
              pointsTotal={pointsTotal}
              goalsCount={goals.length}
              crewCount={flightCrew.length}
              streak={streak}
              dueCount={dueCount}
              unreadCount={unreadCount}
              onOpen={onOpenDashboardDoor}
              onSaveProfile={handleSaveProfile}
              isVisitor={TRIAL_DEMO}
              todayMission={(() => {
                const todayKey = localDateKey();
                const todaysEntry =
                  allEntries.find((e) => e.entry_date === todayKey) ||
                  (currentDate === todayKey ? dailyEntry : null);
                const savedEntry = allEntries.find((e) => e.entry_date === todayKey);
                return {
                  morningIntention: todaysEntry?.morning_intention || '',
                  middayCheckin: todaysEntry?.midday_checkin || '',
                  eveningNotes: todaysEntry?.evening_notes || '',
                  // QA Dec 18: no saved entry = no score yet. The blank
                  // entry's slider default (5) must not pose as a rating
                  // next to a brand-new visitor's zeroes.
                  khaosScore: savedEntry ? savedEntry.khaos_score : null,
                };
              })()}
            />
          )}

          {activeTab === 'cover' && (
            <CoverArtView
              onOpenDaily={() => { setCurrentDate(localDateKey()); setActiveTab('daily'); }}
              wordOfTheYear={user.word_of_the_year}
              khaosName={user.khaos_name}
              slogan={user.slogan || "Boredom=Death"}
            />
          )}

          {activeTab === 'daily' && (
            <div className="space-y-8">
              {/* Daily OS 3-Part Component (Launch, Orbit, Landing / Rant Box) */}
              <DailyOSView
                entry={dailyEntry}
                onSaveEntry={handleSaveDailyEntry}
                onRunDiagnostic={handleRunDiagnostic}
                isDiagnosing={isDiagnosing}
                user={user}
                currentDate={currentDate}
                onDateChange={(d) => setCurrentDate(d)}
                onOpenStickers={() => setStickersModalOpen(true)}
                onOpenShare={handleOpenShare}
              />

              {/* Intent Card right below */}
              <IntentCard
                snapshot={latestSnapshot}
                onTriggerDiagnosis={handleRunDiagnostic}
                isLoading={isDiagnosing}
                hasLatestEntryContent={Boolean(dailyEntry.evening_notes && dailyEntry.evening_notes.length > 5)}
                buddy={buddy}
                onEditBuddy={() => setBuddyCreatorOpen(true)}
              />

              {/* Khaos Trendline Teaser Card */}
              <div className="bg-gradient-to-r from-stone-900 via-slate-900 to-rose-950 text-white rounded-3xl p-6 border-2 border-stone-800 shadow-md flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
                <div className="space-y-1 text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start space-x-2">
                    <span className="bg-rose-600 text-white text-[10px] font-mono-code font-bold uppercase px-2 py-0.5 rounded">
                      PATTERN MAP
                    </span>
                    <span className="text-xs text-amber-300 font-mono-code">DIPS &amp; SPIKES RADAR</span>
                  </div>
                  <h4 className="text-lg font-bold font-serif-display text-white">
                    30-Day Khaos Trajectory: Controlled vs. Uncontrolled
                  </h4>
                  <p className="text-xs text-stone-300">
                    See where your system operates in the sovereign sweet spot (4–7) versus reactionary overwhelm (8–10).
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('trendline')}
                  className="px-5 py-2.5 bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white text-xs font-bold font-mono-code rounded-xl shadow-sm transition-all whitespace-nowrap flex items-center space-x-1.5"
                >
                  <Activity className="w-4 h-4" />
                  <span>Open Khaos Trendline →</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'trendline' && (
            <div className="space-y-6">
              <KhaosTrendline
                entries={allEntries}
                currentDate={currentDate}
                onSelectDate={(selectedD) => {
                  setCurrentDate(selectedD);
                  setActiveTab('daily');
                  showToast(`Switched flight log date to ${selectedD}`);
                }}
              />
            </div>
          )}

          {activeTab === 'diagnostic' && (
            <div className="space-y-6">
              <IntentCard
                snapshot={latestSnapshot}
                onTriggerDiagnosis={handleRunDiagnostic}
                isLoading={isDiagnosing}
                hasLatestEntryContent={Boolean(dailyEntry.evening_notes && dailyEntry.evening_notes.length > 5)}
                buddy={buddy}
                onEditBuddy={() => setBuddyCreatorOpen(true)}
              />

              {/* Ask Snoopster — chat with the home-grown local engine. Lives here
                  on the Intent screen (the 'snoopster' folder tab), where Snoopster
                  already lives; no dashboard door, per the 2026-11-01
                  red-X cleanup that took the Intent off the doors grid. */}
              <AskSnoopsterView userId={user.id} />

              {/* Quick Jump back to write notes */}
              <div className="bg-white dark:bg-[#02142e] border border-stone-300 dark:border-white/10 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-cream-canvas font-serif-display">
                    Need to feed more raw notes to the diagnostic mirror?
                  </h4>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    Jump into today's Evening Rant Box to pour out your uncurated field notes.
                  </p>
                </div>
                <button
                  onClick={() => { setCurrentDate(localDateKey()); setActiveTab('daily'); }}
                  className="px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-black dark:hover:bg-amber-300 text-white dark:text-stone-950 text-xs font-bold rounded-xl transition-colors whitespace-nowrap"
                >
                  Go to Rant Box →
                </button>
              </div>
            </div>
          )}

          {activeTab === 'cosmic' && (
            <CosmicCornerView
              user={user}
              onEditProfile={() => setActiveTab('profile')}
              onSaveProfile={handleSaveProfile}
            />
          )}

          {activeTab === 'holidays' && (
            <HolidaysView />
          )}

          {activeTab === 'goals' && (
            <Big6GoalsTracker
              section="goals"
              goals={goals}
              onAddGoal={handleAddGoal}
              onToggleGoal={handleToggleGoal}
              onDeleteGoal={handleDeleteGoal}
              onOpenShare={handleOpenShare}
            />
          )}

          {activeTab === 'antigoals' && (
            <Big6GoalsTracker
              section="antigoals"
              goals={goals}
              onAddGoal={handleAddGoal}
              onToggleGoal={handleToggleGoal}
              onDeleteGoal={handleDeleteGoal}
              antiGoals={antiGoals}
              onAddAntiGoal={handleAddAntiGoal}
              onToggleAntiGoal={handleToggleAntiGoal}
              onDeleteAntiGoal={handleDeleteAntiGoal}
              onOpenShare={handleOpenShare}
            />
          )}

          {activeTab === 'weekly' && (
            <WeeklyDebriefView
              onSaveDebrief={async (debrief) => {
                try {
                  await api.saveWeeklyDebrief(debrief);
                  showToast("Weekly Flight Debrief committed.");
                  awardPoints('weekly_debrief', `weekly_debrief:${debrief.week_number}`, `Weekly Debrief · Week ${debrief.week_number}`);
                } catch (e) {
                  if (!(e instanceof AuthError)) showToast("Weekly Debrief saved locally.");
                }
              }}
            />
          )}

          {activeTab === 'money' && (
            <MonthlyMoneyMapView
              onSaveMoneyMap={async (m) => {
                try {
                  await api.saveMoneyMap(m);
                  showToast("Monthly Money Map saved.");
                } catch (e) {
                  if (!(e instanceof AuthError)) showToast("Money Map saved locally.");
                }
              }}
            />
          )}

          {activeTab === 'themes' && (
            <ThemesGalleryView />
          )}

          {activeTab === 'identity' && (
            <IdentityProfileView
              user={user}
              onSaveProfile={handleSaveProfile}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={user}
              onSaveProfile={handleSaveProfile}
              onOpenSettings={() => setActiveTab('settings')}
              onOpenPictures={() => setActiveTab('pictures')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              onSaveProfile={handleSaveProfile}
              onOpenPictures={() => setActiveTab('pictures')}
            />
          )}

          {activeTab === 'pictures' && (
            <MyPicturesView
              user={user}
              buddy={buddy}
              onSaveProfile={handleSaveProfile}
              onSaveBuddy={handleSaveBuddy}
              onBack={() => setActiveTab('profile')}
              onOpenProfile={() => setActiveTab('profile')}
            />
          )}

          {activeTab === 'points' && (
            <KhaosPointsView
              points={points}
              entryDates={allEntries.map((e) => e.entry_date)}
              onRefresh={loadAll}
            />
          )}

          {activeTab === 'crew' && (
            <FlightCrewView
              contacts={flightCrew}
              onAdd={handleAddCrewContact}
              onUpdate={handleUpdateCrewContact}
              onDelete={handleDeleteCrewContact}
            />
          )}

          {activeTab === 'backup' && (
            <DriveBackupView onRestored={loadAll} entries={allEntries} />
          )}

          {activeTab === 'unlock' && (
            <UnlockScreen
              onUnlocked={(packId) => showToast(`Pack unlocked: ${packId}`)}
            />
          )}

          {activeTab === 'tourguide' && (
            <TourGuideView />
          )}

          {activeTab === 'frontmatter' && (
            <FrontMatterView
              user={user}
              onSaveProfile={handleSaveProfile}
              onNavigateToGoals={() => setActiveTab('goals')}
              onNavigateToDaily={() => { setCurrentDate(localDateKey()); setActiveTab('daily'); }}
              onToast={showToast}
            />
          )}

          {activeTab === 'expansions' && (
            <ExpansionsView />
          )}

          {activeTab === 'faq' && (
            <FaqView user={user} />
          )}

          {activeTab === 'admin' && user.is_admin && (
            <AdminView />
          )}

          {activeTab === 'field' && FIELD_ENABLED && (
            <FieldView />
          )}

          {activeTab === 'world' && (
            <OsHubView
              user={user}
              onNavigate={onOpenDashboardDoor}
              onSaveProfile={handleSaveProfile}
            />
          )}

          {activeTab === 'wall' && (
            <CommunityView user={user} myUserId={user.id} />
          )}

          {activeTab === 'inbox' && (
            <InboxView
              user={user}
              myUserId={user.id}
              onUnreadChange={(n) => setUnreadCount(n)}
            />
          )}

          {activeTab === 'reminders' && (
            <RemindersView
              user={user}
              onSaveProfile={handleSaveProfile}
              onNavigate={() => setActiveTab('dashboard')}
            />
          )}

          {activeTab === 'search' && (
            <SearchView
              user={user}
              entries={allEntries}
              goals={goals}
              antiGoals={antiGoals}
              debriefs={debriefs}
              moneyMaps={moneyMaps}
              flightCrew={flightCrew}
              onNavigate={handleSearchNavigate}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* STICKERS SHEET MODAL */}
      <Suspense fallback={null}>
      <StickersSheetModal
        isOpen={stickersModalOpen}
        onClose={() => setStickersModalOpen(false)}
        onPasteStickerToNotes={(stk) => {
          const currentNotes = dailyEntry.evening_notes || '';
          const stamped = `${currentNotes}\n\n[STICKER STAMP: ${stk.emoji} ${stk.label}]`;
          handleSaveDailyEntry({ evening_notes: stamped });
          showToast(`Stamped ${stk.label} to field notes!`);
        }}
      />

      <SocialShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        user={user}
        dailyEntry={dailyEntry}
        snapshot={latestSnapshot}
        antiGoals={antiGoals}
        initialContext={shareContext}
        onToast={showToast}
        onShareFired={() => awardPoints('share_fired', `share_fired:${currentDate}`, `Shared the Khaos · ${currentDate}`)}
      />

      <OfflineIndicator />
      <BeastHost buddy={buddy} />
      <BuddyCreator
        open={buddyCreatorOpen}
        onClose={() => {
          setBuddyCreatorOpen(false);
          try { localStorage.setItem('offscript_buddy_onboarded', '1'); } catch { /* ignore */ }
        }}
        initial={buddy}
        onSave={handleSaveBuddy}
      />

      {/* Google Gemini consent gate + Android first-launch permission explainer.
          Both are passive overlays: declining/dismissing never blocks the app. */}
      <AiConsentGate userId={user.id} />
      <AndroidPermissionGate userId={user.id} />

      {/* First-run onboarding tour */}
      {showTour && (
        <OnboardingTour onDone={handleFinishOnboarding} />
      )}
      </Suspense>

      {/* FLOATING TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="pointer-events-none fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-mono-code flex items-center space-x-2 border border-stone-700 shadow-[0_0_28px_rgba(234,71,152,0.28)] animate-fade-in print:hidden">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* FOOTER */}
      <footer className="border-t border-stone-300 dark:border-white/10 bg-[#faf7f0] dark:bg-[#000a15] py-6 px-4 text-center text-xs text-stone-500 dark:text-stone-400 font-mono-code mt-auto print:hidden">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-slate-800 dark:text-stone-200">Life OS: Off*Script.</span>
            <span>·</span>
            <span>Boredom=Death</span>
          </div>
          <div className="text-stone-400 dark:text-stone-500">
            The Intent · Natural Language Personality Engine · No Toxic Positivity
          </div>
        </div>
      </footer>
    </div>
  );
}
