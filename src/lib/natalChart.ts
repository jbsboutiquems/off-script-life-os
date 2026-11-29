/**
 * Real natal chart — ephemeris calculations, computed on-device.
 *
 * Amber, Nov 27, 2026: the Moon and Rising stop being "for fun" guesses.
 * Sun, Moon, Rising, and the planets are calculated from the user's birth
 * date + birth time + birthplace with astronomy-engine (VSOP87/ELP, the
 * same grade of math professional ephemeris software uses), entirely in
 * the browser — no birth data is sent anywhere to draw the wheel.
 *
 * Verified against JPL DE421 (Skyfield) for Jason's test case
 * 1974-02-22 01:45 America/Chicago, Greenwood MS:
 *   Sun Pisces 3.27° · Moon Pisces 3.82° (New Moon) · Rising Sagittarius 1.44°
 *   (Skyfield J2000 values agree once precession to the 1974 equinox is
 *   accounted for: 0.36° over 26 years.)
 *
 * Honesty rules, enforced by the return type:
 * - No birth time or no birthplace (or an unknown place) → Rising is null,
 *   never invented. The card says exactly what is missing.
 * - Moon without a birth time is computed at local noon and flagged
 *   `exact: false`; if it sits within 6° of a sign boundary it is flagged
 *   `nearCusp`, because the true sign could be the neighbor.
 * - The tropical zodiac (equinox of the birth date) is used throughout.
 */

import * as Astronomy from 'astronomy-engine';
import { SUN_SIGNS, SunSign, isValidBirthDate } from '../data/cosmic';

// ---------- Birthplace gazetteer ----------
// Free-text birthplace ("Greenwood, Ms") -> coordinates + IANA time zone.
// The time zone matters: 1974 was year-round DST in the US, so a fixed
// -6h offset would be wrong for Jason. Intl resolves the real offset for
// the actual birth date. Unknown places resolve to null (never guessed).

export interface BirthplaceInfo {
  name: string;
  state: string;
  lat: number;
  lon: number;
  timeZone: string;
}

// lat/lon are town centers, good to ~0.05 deg. Ascendant error from that
// is ~0.2 deg — irrelevant unless the Rising sits exactly on a cusp.
const PLACES: BirthplaceInfo[] = [
  // Mississippi — home turf first.
  { name: 'Greenwood', state: 'MS', lat: 33.52, lon: -90.18, timeZone: 'America/Chicago' },
  { name: 'Kosciusko', state: 'MS', lat: 33.05, lon: -89.59, timeZone: 'America/Chicago' },
  { name: 'Gulfport', state: 'MS', lat: 30.37, lon: -89.09, timeZone: 'America/Chicago' },
  { name: 'Biloxi', state: 'MS', lat: 30.40, lon: -88.89, timeZone: 'America/Chicago' },
  { name: 'Jackson', state: 'MS', lat: 32.30, lon: -90.18, timeZone: 'America/Chicago' },
  { name: 'Winona', state: 'MS', lat: 33.49, lon: -89.73, timeZone: 'America/Chicago' },
  { name: 'Grenada', state: 'MS', lat: 33.77, lon: -89.81, timeZone: 'America/Chicago' },
  { name: 'Columbus', state: 'MS', lat: 33.50, lon: -88.43, timeZone: 'America/Chicago' },
  { name: 'Hattiesburg', state: 'MS', lat: 31.33, lon: -89.29, timeZone: 'America/Chicago' },
  { name: 'Tupelo', state: 'MS', lat: 34.26, lon: -88.70, timeZone: 'America/Chicago' },
  { name: 'Oxford', state: 'MS', lat: 34.37, lon: -89.52, timeZone: 'America/Chicago' },
  { name: 'Starkville', state: 'MS', lat: 33.45, lon: -88.82, timeZone: 'America/Chicago' },
  { name: 'Meridian', state: 'MS', lat: 32.36, lon: -88.70, timeZone: 'America/Chicago' },
  { name: 'Vicksburg', state: 'MS', lat: 32.35, lon: -90.88, timeZone: 'America/Chicago' },
  { name: 'Natchez', state: 'MS', lat: 31.56, lon: -91.40, timeZone: 'America/Chicago' },
  { name: 'Greenville', state: 'MS', lat: 33.41, lon: -91.06, timeZone: 'America/Chicago' },
  { name: 'Clarksdale', state: 'MS', lat: 34.20, lon: -90.57, timeZone: 'America/Chicago' },
  { name: 'Cleveland', state: 'MS', lat: 33.74, lon: -90.72, timeZone: 'America/Chicago' },
  { name: 'Batesville', state: 'MS', lat: 34.31, lon: -89.95, timeZone: 'America/Chicago' },
  { name: 'Senatobia', state: 'MS', lat: 34.62, lon: -89.97, timeZone: 'America/Chicago' },
  { name: 'Corinth', state: 'MS', lat: 34.93, lon: -88.52, timeZone: 'America/Chicago' },
  { name: 'Laurel', state: 'MS', lat: 31.69, lon: -89.13, timeZone: 'America/Chicago' },
  { name: 'McComb', state: 'MS', lat: 31.24, lon: -90.45, timeZone: 'America/Chicago' },
  { name: 'Pascagoula', state: 'MS', lat: 30.37, lon: -88.56, timeZone: 'America/Chicago' },
  { name: 'Ocean Springs', state: 'MS', lat: 30.39, lon: -88.83, timeZone: 'America/Chicago' },
  { name: 'Madison', state: 'MS', lat: 32.46, lon: -90.11, timeZone: 'America/Chicago' },
  { name: 'Ridgeland', state: 'MS', lat: 32.42, lon: -90.13, timeZone: 'America/Chicago' },
  { name: 'Flowood', state: 'MS', lat: 32.32, lon: -90.12, timeZone: 'America/Chicago' },
  { name: 'Brandon', state: 'MS', lat: 32.27, lon: -89.99, timeZone: 'America/Chicago' },
  { name: 'Pearl', state: 'MS', lat: 32.27, lon: -90.10, timeZone: 'America/Chicago' },
  { name: 'Clinton', state: 'MS', lat: 32.34, lon: -90.32, timeZone: 'America/Chicago' },
  { name: 'Southaven', state: 'MS', lat: 34.99, lon: -90.01, timeZone: 'America/Chicago' },
  { name: 'Olive Branch', state: 'MS', lat: 34.96, lon: -89.83, timeZone: 'America/Chicago' },
  { name: 'Horn Lake', state: 'MS', lat: 34.95, lon: -90.03, timeZone: 'America/Chicago' },
  // Major US cities.
  { name: 'New York', state: 'NY', lat: 40.71, lon: -74.01, timeZone: 'America/New_York' },
  { name: 'Los Angeles', state: 'CA', lat: 34.05, lon: -118.24, timeZone: 'America/Los_Angeles' },
  { name: 'Chicago', state: 'IL', lat: 41.88, lon: -87.63, timeZone: 'America/Chicago' },
  { name: 'Houston', state: 'TX', lat: 29.76, lon: -95.37, timeZone: 'America/Chicago' },
  { name: 'Phoenix', state: 'AZ', lat: 33.45, lon: -112.07, timeZone: 'America/Phoenix' },
  { name: 'Philadelphia', state: 'PA', lat: 39.95, lon: -75.17, timeZone: 'America/New_York' },
  { name: 'San Antonio', state: 'TX', lat: 29.42, lon: -98.49, timeZone: 'America/Chicago' },
  { name: 'San Diego', state: 'CA', lat: 32.72, lon: -117.16, timeZone: 'America/Los_Angeles' },
  { name: 'Dallas', state: 'TX', lat: 32.78, lon: -96.80, timeZone: 'America/Chicago' },
  { name: 'Austin', state: 'TX', lat: 30.27, lon: -97.74, timeZone: 'America/Chicago' },
  { name: 'Memphis', state: 'TN', lat: 35.15, lon: -90.05, timeZone: 'America/Chicago' },
  { name: 'Nashville', state: 'TN', lat: 36.16, lon: -86.78, timeZone: 'America/Chicago' },
  { name: 'Atlanta', state: 'GA', lat: 33.75, lon: -84.39, timeZone: 'America/New_York' },
  { name: 'New Orleans', state: 'LA', lat: 29.95, lon: -90.07, timeZone: 'America/Chicago' },
  { name: 'Birmingham', state: 'AL', lat: 33.52, lon: -86.80, timeZone: 'America/Chicago' },
  { name: 'Little Rock', state: 'AR', lat: 34.75, lon: -92.29, timeZone: 'America/Chicago' },
  { name: 'St. Louis', state: 'MO', lat: 38.63, lon: -90.20, timeZone: 'America/Chicago' },
  { name: 'Kansas City', state: 'MO', lat: 39.10, lon: -94.58, timeZone: 'America/Chicago' },
  { name: 'Denver', state: 'CO', lat: 39.74, lon: -104.99, timeZone: 'America/Denver' },
  { name: 'Las Vegas', state: 'NV', lat: 36.17, lon: -115.14, timeZone: 'America/Los_Angeles' },
  { name: 'Seattle', state: 'WA', lat: 47.61, lon: -122.33, timeZone: 'America/Los_Angeles' },
  { name: 'Portland', state: 'OR', lat: 45.52, lon: -122.68, timeZone: 'America/Los_Angeles' },
  { name: 'San Francisco', state: 'CA', lat: 37.77, lon: -122.42, timeZone: 'America/Los_Angeles' },
  { name: 'Miami', state: 'FL', lat: 25.76, lon: -80.19, timeZone: 'America/New_York' },
  { name: 'Orlando', state: 'FL', lat: 28.54, lon: -81.38, timeZone: 'America/New_York' },
  { name: 'Tampa', state: 'FL', lat: 27.95, lon: -82.46, timeZone: 'America/New_York' },
  { name: 'Charlotte', state: 'NC', lat: 35.23, lon: -80.84, timeZone: 'America/New_York' },
  { name: 'Raleigh', state: 'NC', lat: 35.78, lon: -78.64, timeZone: 'America/New_York' },
  { name: 'Boston', state: 'MA', lat: 42.36, lon: -71.06, timeZone: 'America/New_York' },
  { name: 'Washington', state: 'DC', lat: 38.91, lon: -77.04, timeZone: 'America/New_York' },
  { name: 'Detroit', state: 'MI', lat: 42.33, lon: -83.05, timeZone: 'America/Detroit' },
  { name: 'Minneapolis', state: 'MN', lat: 44.98, lon: -93.27, timeZone: 'America/Chicago' },
  { name: 'Cleveland', state: 'OH', lat: 41.50, lon: -81.69, timeZone: 'America/New_York' },
  { name: 'Pittsburgh', state: 'PA', lat: 40.44, lon: -79.99, timeZone: 'America/New_York' },
  { name: 'Cincinnati', state: 'OH', lat: 39.10, lon: -84.51, timeZone: 'America/New_York' },
  { name: 'Indianapolis', state: 'IN', lat: 39.77, lon: -86.16, timeZone: 'America/Indiana/Indianapolis' },
  { name: 'Milwaukee', state: 'WI', lat: 43.04, lon: -87.91, timeZone: 'America/Chicago' },
  { name: 'Sacramento', state: 'CA', lat: 38.58, lon: -121.49, timeZone: 'America/Los_Angeles' },
  { name: 'Salt Lake City', state: 'UT', lat: 40.76, lon: -111.89, timeZone: 'America/Denver' },
  { name: 'Albuquerque', state: 'NM', lat: 35.08, lon: -106.65, timeZone: 'America/Denver' },
  { name: 'Tucson', state: 'AZ', lat: 32.22, lon: -110.93, timeZone: 'America/Phoenix' },
  { name: 'El Paso', state: 'TX', lat: 31.76, lon: -106.49, timeZone: 'America/Denver' },
  { name: 'Honolulu', state: 'HI', lat: 21.31, lon: -157.86, timeZone: 'Pacific/Honolulu' },
  { name: 'Anchorage', state: 'AK', lat: 61.21, lon: -149.90, timeZone: 'America/Anchorage' },
];

const STATE_NAMES: Record<string, string> = {
  mississippi: 'MS', alabama: 'AL', tennessee: 'TN', louisiana: 'LA', arkansas: 'AR',
  georgia: 'GA', florida: 'FL', texas: 'TX', california: 'CA', newyork: 'NY',
  illinois: 'IL', arizona: 'AZ', pennsylvania: 'PA', missouri: 'MO', colorado: 'CO',
  nevada: 'NV', washington: 'WA', oregon: 'OR', northcarolina: 'NC', massachusetts: 'MA',
  michigan: 'MI', minnesota: 'MN', ohio: 'OH', indiana: 'IN', wisconsin: 'WI',
  utah: 'UT', newmexico: 'NM', hawaii: 'HI', alaska: 'AK', virginia: 'VA',
  maryland: 'MD', kentucky: 'KY', oklahoma: 'OK', kansas: 'KS', nebraska: 'NE',
  iowa: 'IA', southcarolina: 'SC', westvirginia: 'WV', delaware: 'DE', vermont: 'VT',
  newhampshire: 'NH', maine: 'ME', rhodeisland: 'RI', connecticut: 'CT', newjersey: 'NJ',
  northdakota: 'ND', southdakota: 'SD', montana: 'MT', wyoming: 'WY', idaho: 'ID',
};

function normalizePlace(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Resolve free-text birthplace to coordinates. Returns null for unknown places — never guessed. */
export function resolveBirthplace(input?: string): BirthplaceInfo | null {
  const norm = normalizePlace(input || '');
  if (!norm) return null;
  const words = norm.split(' ');
  // Last word may be a state abbr ("ms") or full state name ("mississippi").
  let state = '';
  let city = norm;
  const last = words[words.length - 1];
  if (last.length === 2 && /^[a-z]{2}$/.test(last)) {
    state = last.toUpperCase();
    city = words.slice(0, -1).join(' ');
  } else if (STATE_NAMES[last.replace(/\s/g, '')]) {
    state = STATE_NAMES[last.replace(/\s/g, '')];
    city = words.slice(0, -1).join(' ');
  }
  const cityNorm = city.replace(/\s/g, '');
  const byCityState = PLACES.find(
    (p) => p.name.toLowerCase().replace(/\s/g, '') === cityNorm && (!state || p.state === state)
  );
  if (byCityState) return byCityState;
  if (!state) {
    const byCity = PLACES.filter((p) => p.name.toLowerCase().replace(/\s/g, '') === cityNorm);
    if (byCity.length === 1) return byCity[0];
  }
  return null;
}

// ---------- Local wall time -> UTC (historical DST handled by Intl) ----------

function tzOffsetMinutes(timeZone: string, utcDate: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(utcDate);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const wallAsUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return (wallAsUTC - utcDate.getTime()) / 60000;
}

/** Convert a local wall-clock time in `timeZone` to a UTC Date. Returns null if Intl can't do it. */
export function localToUTC(y: number, mo: number, d: number, h: number, mi: number, timeZone: string): Date | null {
  try {
    let guess = Date.UTC(y, mo - 1, d, h, mi);
    for (let i = 0; i < 3; i++) {
      const off = tzOffsetMinutes(timeZone, new Date(guess));
      guess = Date.UTC(y, mo - 1, d, h, mi) - off * 60000;
    }
    return new Date(guess);
  } catch {
    return null;
  }
}

// ---------- Ephemeris helpers ----------

function norm360(lon: number): number {
  return ((lon % 360) + 360) % 360;
}

export function signFromLongitude(lon: number): { sign: SunSign; degreeInSign: number } {
  const l = norm360(lon);
  const idx = Math.floor(l / 30);
  return { sign: SUN_SIGNS[idx], degreeInSign: l - idx * 30 };
}

/** Mean obliquity of the ecliptic (deg) for an AstroTime. */
function meanObliquity(date: Astronomy.AstroTime): number {
  const T = date.tt / 36525; // tt is J2000 days
  return 23.43929111 - 0.013004167 * T - 0.00000016667 * T * T + 0.0000005027 * T * T * T;
}

/** RA (deg) / Dec (deg) -> geocentric ecliptic longitude (deg). */
function raDecToEclipticLon(raDeg: number, decDeg: number, epsDeg: number): number {
  const a = (raDeg * Math.PI) / 180;
  const d = (decDeg * Math.PI) / 180;
  const e = (epsDeg * Math.PI) / 180;
  const lam = Math.atan2(Math.sin(a) * Math.cos(e) + Math.tan(d) * Math.sin(e), Math.cos(a));
  return norm360((lam * 180) / Math.PI);
}

function geocentricPlanetLon(body: Astronomy.Body, date: Astronomy.AstroTime, obs: Astronomy.Observer, epsDeg: number): number {
  const eq = Astronomy.Equator(body, date, obs, true, true);
  return raDecToEclipticLon(eq.ra * 15, eq.dec, epsDeg);
}

/**
 * Ascendant: the ecliptic longitude on the eastern horizon. Solved
 * numerically (scan + bisection on altitude) instead of a closed-form
 * formula, so there is no quadrant-branch bug to get wrong: the answer
 * is the longitude whose altitude is 0 and whose azimuth is eastern.
 * Geometric horizon ('jplhor' = no refraction correction), as astrology
 * uses. Returns null when the ecliptic never meets the horizon
 * (circumpolar ecliptic at extreme latitudes).
 */
function findAscendant(date: Astronomy.AstroTime, lat: number, lon: number): number | null {
  const obs = new Astronomy.Observer(lat, lon, 0);
  const eps = (meanObliquity(date) * Math.PI) / 180;
  const altAz = (lamDeg: number): { alt: number; az: number } => {
    const lam = (lamDeg * Math.PI) / 180;
    const ra = Math.atan2(Math.sin(lam) * Math.cos(eps), Math.cos(lam));
    const dec = (Math.asin(Math.sin(lam) * Math.sin(eps)) * 180) / Math.PI;
    const raHours = (((ra * 180) / Math.PI / 15 + 24) % 24) as number;
    const h = Astronomy.Horizon(date, obs, raHours, dec, 'jplhor');
    return { alt: h.altitude, az: h.azimuth };
  };
  // Scan for a rising crossing: as ecliptic longitude increases, a point's
  // hour angle shrinks, so altitude DECREASES through the eastern horizon
  // crossing (alt + to -, azimuth eastern). The opposite crossing (alt -
  // to +, western azimuth) is the Descendant and is rejected by the az test.
  let prevLam = 0;
  let prev = altAz(0);
  for (let lam = 0.5; lam <= 360; lam += 0.5) {
    const cur = altAz(lam % 360);
    if (prev.alt >= 0 && cur.alt < 0 && cur.az > 1 && cur.az < 179) {
      let lo = prevLam; // alt >= 0
      let hi = lam; // alt < 0
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (altAz(mid % 360).alt > 0) lo = mid;
        else hi = mid;
      }
      return norm360((lo + hi) / 2);
    }
    prevLam = lam;
    prev = cur;
  }
  return null;
}

/**
 * Midheaven: ecliptic longitude on the meridian. Needs LOCAL sidereal time
 * (Greenwich + longitude/15), not Greenwich alone.
 */
function findMC(date: Astronomy.AstroTime, lonDeg: number): number {
  const lstHours = Astronomy.SiderealTime(date) + lonDeg / 15; // local sidereal time
  const ramc = norm360(lstHours * 15);
  const eps = (meanObliquity(date) * Math.PI) / 180;
  const th = (ramc * Math.PI) / 180;
  let mc = (Math.atan2(Math.tan(th), Math.cos(eps)) * 180) / Math.PI;
  mc = norm360(mc);
  if (Math.abs(norm360(mc - ramc + 540) - 180) > 90) mc = norm360(mc + 180);
  return mc;
}

// ---------- Public API ----------

export interface PlanetPlacement {
  body: string;
  glyph: string;
  longitude: number;
  sign: SunSign;
  degreeInSign: number;
}

export interface SignPlacement {
  sign: SunSign;
  longitude: number;
  degreeInSign: number;
}

export interface RealPlacements {
  sun: SignPlacement;
  /** Moon computed from the birth date; `exact` is false when no birth time was given (local noon used). */
  moon: SignPlacement & { exact: boolean; nearCusp: boolean };
  /** Null when birth time or a resolvable birthplace is missing — never invented. */
  rising: SignPlacement | null;
  mc: SignPlacement | null;
  /** Whole-sign house cusps, house 1 = Rising sign. Empty when no Rising. */
  houses: SunSign[];
  planets: PlanetPlacement[];
  /** True when Sun and Moon are within 6 deg — born under a New Moon. */
  newMoon: boolean;
  place: BirthplaceInfo | null;
  /** The UTC instant the chart was calculated for (exact time, or local noon fallback). */
  utcISO: string;
  /** What is missing, so the UI can say so plainly. */
  missing: { birthTime: boolean; birthplace: boolean; unknownPlace: boolean };
}

const PLANET_DEFS: { body: Astronomy.Body; name: string; glyph: string }[] = [
  { body: Astronomy.Body.Mercury, name: 'Mercury', glyph: '☿' },
  { body: Astronomy.Body.Venus, name: 'Venus', glyph: '♀' },
  { body: Astronomy.Body.Mars, name: 'Mars', glyph: '♂' },
  { body: Astronomy.Body.Jupiter, name: 'Jupiter', glyph: '♃' },
  { body: Astronomy.Body.Saturn, name: 'Saturn', glyph: '♄' },
  { body: Astronomy.Body.Uranus, name: 'Uranus', glyph: '♅' },
  { body: Astronomy.Body.Neptune, name: 'Neptune', glyph: '♆' },
  { body: Astronomy.Body.Pluto, name: 'Pluto', glyph: '♇' },
];

const TIME_RE = /^(\d{2}):(\d{2})$/;

export function computeRealPlacements(birthday: string, birthTime?: string, birthplace?: string): RealPlacements | null {
  if (!isValidBirthDate(birthday)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday || '');
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);

  const timeMatch = TIME_RE.exec(birthTime || '');
  const timeValid = !!timeMatch && Number(timeMatch[1]) <= 23 && Number(timeMatch[2]) <= 59;
  const hour = timeValid ? Number(timeMatch![1]) : 12;
  const minute = timeValid ? Number(timeMatch![2]) : 0;

  const place = resolveBirthplace(birthplace);
  const missing = {
    birthTime: !timeValid,
    birthplace: !birthplace?.trim(),
    unknownPlace: !!birthplace?.trim() && !place,
  };

  // UTC instant: exact birth time in the birthplace zone when we have both,
  // otherwise local noon at the birthplace, otherwise UTC noon.
  // `usedExactTime` tracks whether the exact moment was really applied —
  // if Intl fails, we fall back to noon and the Moon is flagged not-exact.
  let utc: Date | null = null;
  let usedExactTime = false;
  if (timeValid && place) {
    utc = localToUTC(year, month, day, hour, minute, place.timeZone);
    usedExactTime = utc !== null;
  }
  if (!utc && place) utc = localToUTC(year, month, day, 12, 0, place.timeZone);
  if (!utc) utc = new Date(Date.UTC(year, month - 1, day, 12, 0));

  const date = Astronomy.MakeTime(utc);
  const obs = new Astronomy.Observer(place ? place.lat : 0, place ? place.lon : 0, 0);
  const eps = meanObliquity(date);

  const sunLon = Astronomy.SunPosition(date).elon;
  const moonLon = Astronomy.EclipticGeoMoon(date).lon;
  const sun = { ...signFromLongitude(sunLon), longitude: norm360(sunLon) };
  const moonBase = signFromLongitude(moonLon);
  const moonDistToCusp = Math.min(moonBase.degreeInSign, 30 - moonBase.degreeInSign);
  // "Exact" only when the birth time could actually be applied (needs a
  // resolvable place for the time zone, and a working Intl conversion).
  // Without a time the Moon is a local-noon value, and near a sign edge
  // it could be the neighbor sign.
  const moonExact = usedExactTime;
  const moon = {
    ...moonBase,
    longitude: norm360(moonLon),
    exact: moonExact,
    nearCusp: !moonExact && moonDistToCusp < 6,
  };

  let rising: SignPlacement | null = null;
  let mc: SignPlacement | null = null;
  let houses: SunSign[] = [];
  if (timeValid && place) {
    const ascLon = findAscendant(date, place.lat, place.lon);
    if (ascLon !== null) {
      const r = signFromLongitude(ascLon);
      rising = { ...r, longitude: norm360(ascLon) };
      const startIdx = SUN_SIGNS.findIndex((s) => s.name === rising!.sign.name);
      houses = Array.from({ length: 12 }, (_, i) => SUN_SIGNS[(startIdx + i) % 12]);
    }
    const mcLon = findMC(date, place.lon);
    const mcSign = signFromLongitude(mcLon);
    mc = { ...mcSign, longitude: norm360(mcLon) };
  }

  const planets: PlanetPlacement[] = PLANET_DEFS.map((p) => {
    const lon = geocentricPlanetLon(p.body, date, obs, eps);
    const s = signFromLongitude(lon);
    return { body: p.name, glyph: p.glyph, longitude: norm360(lon), sign: s.sign, degreeInSign: s.degreeInSign };
  });

  // Angular separation Sun-Moon in [0, 180]; under 6 deg = born under a New Moon.
  const sunMoonSep = Math.abs(norm360(sunLon - moonLon + 540) - 180);
  const newMoon = sunMoonSep < 6;

  return { sun, moon, rising, mc, houses, planets, newMoon, place, utcISO: utc.toISOString(), missing };
}
