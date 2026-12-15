import React, { useCallback, useEffect, useState } from 'react';
import { UserProfile } from '../types';
import { SUN_SIGNS } from '../data/cosmic';
import { localDateKey } from '../lib/dates';
import { api } from '../services/api';
import { MoonStar, RefreshCw } from 'lucide-react';

/**
 * Leia's live sky — Zodiacs horoscope integration (Amber, Dec 14, 2026).
 *
 * The sign horoscope needs no personal data and loads through our own
 * server proxy. The personal reading is opt-in per tap: birth details
 * already on the profile are sent only after the consent box is checked,
 * used for one calculation, and stored nowhere (not here, not server-side).
 * Everything is entertainment framing — Leia reads the sky, she does not
 * run your life. Today's mission still does that.
 */

interface LeiaSkyCardProps {
  user: UserProfile;
  /** Lowercase sun sign from the profile birthday, if known. */
  initialSign: string | null;
}

function paragraphsOf(data: any): string[] {
  const paras = data?.reading?.paragraphs;
  if (Array.isArray(paras)) {
    return paras.map((p: any) => (typeof p === 'string' ? p : p?.text)).filter(Boolean);
  }
  return [];
}

function factsOf(data: any): string[] {
  const facts = data?.why?.facts || data?.reading?.facts || data?.facts;
  const lines: string[] = [];
  if (Array.isArray(facts)) {
    lines.push(...facts.map((f: any) => (typeof f === 'string' ? f : f?.text)).filter(Boolean));
  }
  if (Array.isArray(data?.why?.houses)) lines.push(...data.why.houses.filter(Boolean));
  return lines;
}

export const LeiaSkyCard: React.FC<LeiaSkyCardProps> = ({ user, initialSign }) => {
  const today = localDateKey();
  const zone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';
    } catch {
      return 'America/Chicago';
    }
  })();

  const [sign, setSign] = useState<string>(initialSign || 'libra');
  const [focus, setFocus] = useState<'general' | 'love' | 'career'>('general');
  const [period, setPeriod] = useState<'day' | 'week'>('day');
  const [sky, setSky] = useState<any | null>(null);
  const [skyError, setSkyError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [consent, setConsent] = useState(false);
  const [personal, setPersonal] = useState<any | null>(null);
  const [chart, setChart] = useState<any | null>(null);
  const [personalError, setPersonalError] = useState<string | null>(null);
  const [personalLoading, setPersonalLoading] = useState(false);

  const loadSky = useCallback(async () => {
    setLoading(true);
    setSkyError(null);
    try {
      const data = await api.horoscope(sign, today, zone, focus, period);
      setSky(data);
    } catch (err: any) {
      setSky(null);
      setSkyError(err?.message || 'Leia\'s sky line is quiet right now.');
    } finally {
      setLoading(false);
    }
  }, [sign, today, zone, focus, period]);

  useEffect(() => {
    void loadSky();
  }, [loadSky]);

  const birthPayload = () => ({
    consent: true as const,
    birthDate: user.birthday || '',
    ...(user.birth_time ? { time: user.birth_time } : {}),
    ...(user.birthplace ? { place: user.birthplace } : {}),
  });

  const loadPersonal = async () => {
    if (!consent || !user.birthday) return;
    setPersonalLoading(true);
    setPersonalError(null);
    try {
      const [day, natal] = await Promise.all([
        api.horoscopePersonal({ ...birthPayload(), date: today, currentZone: zone }),
        api.horoscopeChart(birthPayload()),
      ]);
      setPersonal(day);
      setChart(natal);
    } catch (err: any) {
      setPersonalError(err?.message || 'Leia\'s sky line is quiet right now.');
    } finally {
      setPersonalLoading(false);
    }
  };

  const signGlyph = SUN_SIGNS.find((s) => s.name.toLowerCase() === sign)?.glyph || '✨';
  const paras = paragraphsOf(sky);
  const facts = factsOf(sky);

  return (
    <div className="bg-white dark:bg-[#02142e] border-2 border-indigo-300 dark:border-indigo-400/40 rounded-2xl p-6 shadow-sm space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <MoonStar className="w-5 h-5 text-indigo-500" />
          <h3 className="font-bold font-serif-display text-slate-900 dark:text-cream-canvas">
            Leia&rsquo;s live sky {signGlyph}
          </h3>
        </div>
        <span className="text-[10px] font-mono-code uppercase tracking-widest text-stone-400 dark:text-stone-500">
          via zodiacs.org · for fun, not fate
        </span>
      </div>

      <p className="text-xs text-stone-600 dark:text-stone-400">
        Leia checked the real sky positions for today. Take one line of this into
        today&rsquo;s mission — the mission is still the boss of the day.
      </p>

      {/* Sign / focus / period pickers — no personal data involved */}
      <div className="flex flex-wrap gap-2">
        <select
          value={sign}
          onChange={(e) => setSign(e.target.value)}
          aria-label="Sun sign"
          className="px-3 py-2 rounded-xl bg-stone-100 dark:bg-white/10 text-xs font-bold text-stone-700 dark:text-stone-200"
        >
          {SUN_SIGNS.map((s) => (
            <option key={s.name} value={s.name.toLowerCase()}>
              {s.glyph} {s.name}
            </option>
          ))}
        </select>
        {(['general', 'love', 'career'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFocus(f)}
            className={`px-3 py-2 rounded-xl text-[10px] font-black font-mono-code uppercase tracking-wider transition-all ${
              focus === f
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-stone-100 dark:bg-white/10 text-stone-500 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/20'
            }`}
          >
            {f}
          </button>
        ))}
        {(['day', 'week'] as const).map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`px-3 py-2 rounded-xl text-[10px] font-black font-mono-code uppercase tracking-wider transition-all ${
              period === p
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-stone-100 dark:bg-white/10 text-stone-500 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/20'
            }`}
          >
            {p === 'day' ? 'Today' : 'This week'}
          </button>
        ))}
        <button
          onClick={() => void loadSky()}
          disabled={loading}
          className="px-3 py-2 rounded-xl text-[10px] font-black font-mono-code uppercase tracking-wider bg-stone-100 dark:bg-white/10 text-stone-500 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/20 disabled:opacity-50 flex items-center gap-1"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {loading && !sky && (
        <p className="text-sm text-stone-500 dark:text-stone-400 italic">Leia is looking up…</p>
      )}
      {skyError && (
        <p className="text-sm text-rose-600 dark:text-rose-300">
          {skyError} Your app-written horoscope above still works offline.
        </p>
      )}
      {sky && (
        <div className="space-y-3">
          {sky.reading?.title && (
            <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-300">
              {sky.reading.title}
            </div>
          )}
          {paras.map((text, i) => (
            <p key={i} className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              {text}
            </p>
          ))}
          {sky.disclosure && (
            <p className="text-[11px] italic text-stone-400 dark:text-stone-500">{sky.disclosure}</p>
          )}
          {facts.length > 0 && (
            <div className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-400/30 rounded-xl px-3 py-2">
              <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-indigo-700 dark:text-indigo-300">
                Sky facts behind the reading
              </div>
              <ul className="text-xs text-stone-600 dark:text-stone-400 mt-1 space-y-0.5">
                {facts.map((fact, i) => (
                  <li key={i}>· {fact}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Personal reading — explicit opt-in, nothing stored */}
      <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-3">
        <h4 className="text-xs font-bold font-mono-code uppercase tracking-widest text-stone-500 dark:text-stone-400">
          Your personal sky (optional)
        </h4>
        {!user.birthday ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Add your birthday in your Identity Base first — Leia will not guess it.
          </p>
        ) : (
          <>
            <label className="flex items-start gap-2 text-xs text-stone-600 dark:text-stone-400 cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Yes, send my birth date{user.birth_time ? ', time' : ''}
                {user.birthplace ? ' and birthplace' : ''} to zodiacs.org for this one
                reading. I know it is not stored by Life OS or by them, and it is
                entertainment, not advice.
              </span>
            </label>
            <button
              onClick={() => void loadPersonal()}
              disabled={!consent || personalLoading}
              className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-rose-600 hover:from-indigo-500 hover:to-rose-500 disabled:opacity-40 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
            >
              {personalLoading ? 'Leia is calculating…' : 'Read my personal sky'}
            </button>
          </>
        )}
        {personalError && <p className="text-sm text-rose-600 dark:text-rose-300">{personalError}</p>}
        {personal && (
          <div className="space-y-2">
            {personal.theme && (
              <p className="text-sm font-serif-display text-slate-900 dark:text-cream-canvas leading-relaxed">
                {personal.theme}
              </p>
            )}
            {personal.moon?.line && (
              <p className="text-sm text-stone-700 dark:text-stone-300">☽ {personal.moon.line}</p>
            )}
            {Array.isArray(personal.contacts) &&
              personal.contacts.slice(0, 3).map((c: any, i: number) => (
                <div key={i} className="border-l-4 border-indigo-400 pl-3">
                  <div className="text-xs font-bold text-slate-900 dark:text-cream-canvas">
                    {c.title}
                    {c.confidenceLabel ? (
                      <span className="font-normal text-stone-400 dark:text-stone-500"> · {c.confidenceLabel}</span>
                    ) : null}
                  </div>
                  {c.line && <p className="text-xs text-stone-600 dark:text-stone-400">{c.line}</p>}
                </div>
              ))}
          </div>
        )}
        {chart && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(['sun', 'moon', 'rising'] as const).map((key) =>
              chart[key]?.sign ? (
                <div key={key} className="bg-stone-50 dark:bg-white/5 rounded-lg px-3 py-2">
                  <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-400 dark:text-stone-500">
                    {key}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-cream-canvas capitalize">
                    {chart[key].sign}
                  </div>
                  {chart[key].meaning && (
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">{chart[key].meaning}</p>
                  )}
                </div>
              ) : null
            )}
          </div>
        )}
      </div>
    </div>
  );
};
