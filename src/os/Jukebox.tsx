import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Shuffle, Volume2, Music } from 'lucide-react';

/**
 * The OS jukebox (Amber, Dec 14 2026: "Start the playlist running" → "Os").
 * Streams the public YouTube playlist "Off*Script World — Master Broadcast"
 * (100 songs) through the YouTube IFrame embed. Streamed only — no audio
 * is downloaded or hosted by the app; real-world music, explicit lyrics
 * possible (app is already rated Teen for streamed lyrics).
 *
 * Browsers block unmuted autoplay, so playback starts on Amber's tap of
 * the big play button. The component stays mounted across OS hub spots
 * (yard / residents / games / deck / avatar) as a compact sticky bar,
 * so the music keeps running while she moves around The OS. Leaving
 * The OS tab unmounts it and the music stops — said plainly in the UI.
 */

const PLAYLIST_ID = 'PLZQ-daf7Q57E';
const PREFS_KEY = 'lifeos-os-jukebox-v1';

interface YtPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  nextVideo: () => void;
  previousVideo: () => void;
  setShuffle: (shuffle: boolean) => void;
  setLoop: (loop: boolean) => void;
  setVolume: (volume: number) => void;
  getPlayerState: () => number;
  getVideoData: () => { title?: string; video_id?: string };
  getPlaylistIndex: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement, opts: Record<string, unknown>) => YtPlayer;
      PlayerState: { PLAYING: number; PAUSED: number; ENDED: number; BUFFERING: number; CUED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(); };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return apiPromise;
}

function loadPrefs(): { shuffle: boolean; volume: number } {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<{ shuffle: boolean; volume: number }>;
      return { shuffle: !!p.shuffle, volume: typeof p.volume === 'number' ? p.volume : 80 };
    }
  } catch { /* fresh prefs */ }
  return { shuffle: false, volume: 80 };
}

export const Jukebox: React.FC<{ compact: boolean }> = ({ compact }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingPlay, setPendingPlay] = useState(false);
  const pendingPlayRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [title, setTitle] = useState('');
  const [trackNo, setTrackNo] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [prefs, setPrefs] = useState(loadPrefs);

  // Create the player once; it lives as long as The OS hub is open.
  useEffect(() => {
    let cancelled = false;
    loadYouTubeApi().then(() => {
      if (cancelled || !hostRef.current || playerRef.current || !window.YT) return;
      playerRef.current = new window.YT.Player(hostRef.current, {
        width: '100%',
        height: '100%',
        playerVars: {
          listType: 'playlist',
          list: PLAYLIST_ID,
          autoplay: 0,
          controls: 1,
          rel: 0,
          playsinline: 1,
        },
        events: {
          onReady: (e: { target: YtPlayer }) => {
            e.target.setLoop(true);
            e.target.setVolume(loadPrefs().volume);
            if (loadPrefs().shuffle) e.target.setShuffle(true);
            setReady(true);
            // QA Dec 18: a play tap that landed while YouTube was still
            // loading starts playback the moment the player is ready,
            // instead of the tap being swallowed by a disabled button.
            if (pendingPlayRef.current) {
              pendingPlayRef.current = false;
              setPendingPlay(false);
              e.target.playVideo();
              setStarted(true);
            }
          },
          onStateChange: (e: { data: number; target: YtPlayer }) => {
            const YT = window.YT;
            if (!YT) return;
            setPlaying(e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING);
            if (e.data === YT.PlayerState.PLAYING) {
              setStarted(true);
              setError('');
              const t = e.target.getVideoData()?.title;
              if (t) setTitle(t);
              const idx = e.target.getPlaylistIndex();
              if (idx >= 0) setTrackNo(idx + 1);
            }
          },
          onError: () => {
            setError('That track would not play in the embed — tap next and it rolls on.');
          },
        },
      });
    });
    return () => { cancelled = true; };
  }, []);

  // Keep the title fresh (playlist auto-advances between state events).
  useEffect(() => {
    if (!started) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const t = p.getVideoData()?.title;
        if (t) setTitle((prev) => (prev === t ? prev : t));
        const idx = p.getPlaylistIndex();
        if (idx >= 0) setTrackNo(idx + 1);
      } catch { /* player mid-swap */ }
    }, 2000);
    return () => window.clearInterval(id);
  }, [started]);

  const savePrefs = (next: { shuffle: boolean; volume: number }) => {
    setPrefs(next);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* device-local only */ }
  };

  const togglePlay = () => {
    const p = playerRef.current;
    if (!ready || !p) {
      // Queue the intent; onReady fires it. Second tap cancels the queue.
      pendingPlayRef.current = !pendingPlayRef.current;
      setPendingPlay(pendingPlayRef.current);
      return;
    }
    if (playing) p.pauseVideo();
    else { p.playVideo(); setStarted(true); }
  };
  const toggleShuffle = () => {
    const next = { ...prefs, shuffle: !prefs.shuffle };
    savePrefs(next);
    playerRef.current?.setShuffle(next.shuffle);
  };
  const changeVolume = (v: number) => {
    savePrefs({ ...prefs, volume: v });
    playerRef.current?.setVolume(v);
  };

  const controls = (
    <div className="flex items-center gap-1.5">
      <button onClick={() => playerRef.current?.previousVideo()} disabled={!ready} aria-label="Previous track"
        className="p-2 rounded-full bg-white/10 text-white disabled:opacity-40 hover:bg-white/20">
        <SkipBack className="w-4 h-4" />
      </button>
      <button onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}
        className="p-2.5 rounded-full bg-[#f01457] text-white disabled:opacity-40 hover:bg-[#c40f47]">
        {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
      </button>
      <button onClick={() => playerRef.current?.nextVideo()} disabled={!ready} aria-label="Next track"
        className="p-2 rounded-full bg-white/10 text-white disabled:opacity-40 hover:bg-white/20">
        <SkipForward className="w-4 h-4" />
      </button>
      <button onClick={toggleShuffle} disabled={!ready} aria-label="Shuffle" aria-pressed={prefs.shuffle}
        className={`p-2 rounded-full disabled:opacity-40 ${prefs.shuffle ? 'bg-[#007d7a] text-white' : 'bg-white/10 text-white hover:bg-white/20'}`}>
        <Shuffle className="w-4 h-4" />
      </button>
    </div>
  );

  const nowPlaying = (
    <div className="min-w-0 flex-1">
      <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-teal-300 flex items-center gap-1">
        <Music className="w-3 h-3" /> JB's jukebox · Master Broadcast
      </div>
      <div className="text-sm font-bold text-white truncate">
        {title || (started ? 'Rolling…' : '100 songs, ready when you are')}
      </div>
      <div className="text-[11px] text-stone-300">
        {trackNo ? `Track ${trackNo} of 100 · ` : ''}{playing ? 'Playing' : started ? 'Paused' : 'Tap play to start it running'}
      </div>
    </div>
  );

  return (
    <section
      className={compact
        ? 'sticky top-2 z-40 rounded-2xl bg-stone-900 border-2 border-[#007d7a] shadow-lg px-3 py-2'
        : 'rounded-3xl bg-stone-900 border-2 border-stone-800 shadow-md p-4'}
      aria-label="The OS jukebox">
      <div className={compact ? 'flex items-center gap-3' : ''}>
        {/* Video stays visible (YouTube embed rules) — small in compact bar */}
        <div className={compact
          ? 'relative w-28 shrink-0 aspect-video rounded-lg overflow-hidden bg-black'
          : 'relative w-full max-w-xl mx-auto aspect-video rounded-2xl overflow-hidden bg-black'}>
          <div ref={hostRef} className="absolute inset-0 [&>iframe]:w-full [&>iframe]:h-full" />
          {!started && (
            <button onClick={togglePlay} aria-label="Start the playlist"
              className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 text-white">
              <span className="p-3 rounded-full bg-[#f01457]">
                <Play className="w-6 h-6" />
              </span>
              <span className="text-[11px] font-mono-code font-bold uppercase tracking-widest">
                {pendingPlay ? 'Starting…' : 'Start the playlist'}
              </span>
            </button>
          )}
        </div>
        {compact ? (
          <>
            {nowPlaying}
            {controls}
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 mt-3">
              {nowPlaying}
              {controls}
            </div>
            <div className="flex items-center gap-2 mt-3">
              <Volume2 className="w-4 h-4 text-stone-300" />
              <input type="range" min={0} max={100} value={prefs.volume} aria-label="Volume"
                onChange={(e) => changeVolume(Number(e.target.value))}
                className="flex-1 accent-[#f01457]" />
              <span className="text-[11px] font-mono-code text-stone-300 w-8 text-right">{prefs.volume}</span>
            </div>
            <p className="text-[11px] text-stone-400 italic mt-2">
              Streams from YouTube — real-world songs, explicit lyrics possible. Keeps playing while you
              move around The OS; leaving The OS stops it. Loops the whole 100.
            </p>
          </>
        )}
      </div>
      {error && <p className="text-[11px] text-amber-300 mt-1.5">{error}</p>}
    </section>
  );
};
