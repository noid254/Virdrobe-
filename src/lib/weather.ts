/**
 * Today's weather from Open-Meteo (free, no API key). Uses the phone's location if the person
 * allows it, otherwise Nairobi. Never throws: returns null when the weather cannot be read, and
 * the app simply styles without it.
 */
import type { Vibe } from './stylist';

export interface Weather {
  tempC: number;
  maxC: number;
  minC: number;
  rainChance: number; // 0..100
  rain: boolean;
  label: string;
  place: string;
}

const NAIROBI = { lat: -1.2921, lng: 36.8219, place: 'Nairobi' };
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

export function describeCode(code: number): string {
  if (code === 0) return 'Clear';
  if ([1, 2].includes(code)) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if ([45, 48].includes(code)) return 'Foggy';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Mixed';
}

/** Pure: turn the Open-Meteo JSON into our shape. Exported for tests. */
export function parseForecast(json: any, place: string): Weather | null {
  const cur = json?.current;
  const day = json?.daily;
  const temp = Number(cur?.temperature_2m);
  if (!Number.isFinite(temp)) return null;
  const code = Number(cur?.weather_code);
  const chance = Number(day?.precipitation_probability_max?.[0]);
  const rainChance = Number.isFinite(chance) ? chance : 0;
  const max = Number(day?.temperature_2m_max?.[0]);
  const min = Number(day?.temperature_2m_min?.[0]);
  return {
    tempC: Math.round(temp),
    maxC: Number.isFinite(max) ? Math.round(max) : Math.round(temp),
    minC: Number.isFinite(min) ? Math.round(min) : Math.round(temp),
    rainChance,
    rain: rainChance >= 50 || RAIN_CODES.has(code),
    label: describeCode(code),
    place,
  };
}

/** Which style chip suits today. Rain beats temperature; mild days default to none. */
export function suggestVibe(w: Weather | null): Vibe | null {
  if (!w) return null;
  if (w.rain) return 'rainy';
  if (w.tempC <= 18) return 'cool';
  if (w.tempC >= 26) return 'warm';
  return null;
}

function position(): Promise<{ lat: number; lng: number; place: string }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(NAIROBI);
    const timer = setTimeout(() => resolve(NAIROBI), 6000);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer);
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude, place: 'Near you' });
      },
      () => {
        clearTimeout(timer);
        resolve(NAIROBI);
      },
      { timeout: 5000, maximumAge: 30 * 60_000 }
    );
  });
}

let cache: { at: number; value: Weather | null } | null = null;

export async function loadWeather(): Promise<Weather | null> {
  if (cache && Date.now() - cache.at < 30 * 60_000) return cache.value;
  try {
    const pos = await position();
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat.toFixed(2)}&longitude=${pos.lng.toFixed(2)}` +
      `&current=temperature_2m,weather_code&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min` +
      `&timezone=auto&forecast_days=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('weather');
    const value = parseForecast(await res.json(), pos.place);
    cache = { at: Date.now(), value };
    return value;
  } catch {
    return null; // do not cache failures: try again next time
  }
}
