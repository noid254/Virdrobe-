/**
 * Where a listing is, and how far it is from the shopper.
 * Sellers save an area name and, if they allow it, their shop's position (rounded to about 100 m).
 * Shoppers' positions stay on their own phone (localStorage); they are never sent to the server.
 */
import { useCallback, useEffect, useState } from 'react';

export interface LatLng { lat: number; lng: number }

const KEY = 'vd_pos';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function validLatLng(lat: unknown, lng: unknown): LatLng | null {
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  if (a === 0 && b === 0) return null;
  return { lat: round3(a), lng: round3(b) };
}

/** Great-circle distance in miles. */
export function milesBetween(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

interface HasLocation { sellerLocation?: { city?: string; area?: string; lat?: number; lng?: number; distanceMiles?: number } }

/**
 * Miles from the shopper to the piece, or null when it can't be known
 * (the shop saved no position, or the shopper hasn't shared theirs). Demo pieces keep their fixed distance.
 */
export function distanceTo(g: HasLocation, me: LatLng | null): number | null {
  const loc = g.sellerLocation;
  if (!loc) return null;
  const there = validLatLng(loc.lat, loc.lng);
  if (there) return me ? Math.round(milesBetween(me, there) * 10) / 10 : null;
  return typeof loc.distanceMiles === 'number' && loc.distanceMiles > 0 ? loc.distanceMiles : null;
}

export function placeLabel(g: HasLocation, me: LatLng | null): string {
  const d = distanceTo(g, me);
  const place = g.sellerLocation?.area || g.sellerLocation?.city || '';
  return [d != null ? `${d < 1 ? '<1' : d} mi` : '', place].filter(Boolean).join(' • ');
}

/** Ask the device for its position (rounded). Rejects with a readable message. */
export function currentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return reject(new Error('This device cannot share its location.'));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const v = validLatLng(p.coords.latitude, p.coords.longitude);
        v ? resolve(v) : reject(new Error('Could not read your location.'));
      },
      (e) => reject(new Error(e.code === 1 ? 'Location is blocked. Allow it in your browser settings.' : 'Could not read your location. Try again outside or near a window.')),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 }
    );
  });
}

function readCached(): LatLng | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!v || Date.now() - v.at > MAX_AGE_MS) return null;
    return validLatLng(v.lat, v.lng);
  } catch {
    return null;
  }
}

/** The shopper's own position for the distance filter. Only asks when they tap, or if they already allowed it. */
export function useMyPosition(): { pos: LatLng | null; locate: () => Promise<void>; error: string } {
  const [pos, setPos] = useState<LatLng | null>(() => (typeof window === 'undefined' ? null : readCached()));
  const [error, setError] = useState('');

  const locate = useCallback(async () => {
    try {
      const p = await currentPosition();
      localStorage.setItem(KEY, JSON.stringify({ ...p, at: Date.now() }));
      setPos(p);
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (pos || typeof navigator === 'undefined' || !(navigator as any).permissions?.query) return;
    (navigator as any).permissions
      .query({ name: 'geolocation' })
      .then((s: any) => { if (s.state === 'granted') locate(); })
      .catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { pos, locate, error };
}
