/**
 * Virtual try-on rendering via the RunPod FASHN VTON worker (vaadrobe-fashn-worker).
 *
 * Security rules (do not weaken):
 *  - The twin photo is read from the signed-in user's own record, never from the request.
 *  - The garment is looked up by id on the server, never taken from the request.
 *  - Remote images may only come from an allow-listed host (no SSRF); data: URIs are preferred.
 *  - The RunPod API key lives only in server environment variables.
 *  - Rendered images are stored per user and only served back to that user.
 *  - Garments that do not fit the user's saved measurements are refused (saves GPU, avoids misleading renders).
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ApiError, getUser, lookupGarment, chargeTryOn, refundTryOn, sellerHasCredit } from './store';
import * as media from './media';
import { evaluateGarmentFit } from '../src/data/mockDatabase';

export type WorkerCategory = 'tops' | 'bottoms' | 'one-pieces';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const DEFAULT_DAILY_LIMIT = 10;
const DEFAULT_TIMEOUT_MS = 170_000;

const dataDir = () => process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const rendersDir = (userId: string) => path.join(dataDir(), 'renders', safeSegment(userId));
const usageFile = () => path.join(dataDir(), 'render-usage.json');

function safeSegment(s: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(s)) throw new ApiError(400, 'Bad identifier.');
  return s;
}

/** Map a Virdrobe category to a category the FASHN model understands, or null if unsupported. */
export function workerCategory(category: string): WorkerCategory | null {
  switch (category) {
    case 'tops':
    case 'outerwear':
      return 'tops';
    case 'bottoms':
      return 'bottoms';
    case 'dresses':
      return 'one-pieces';
    default:
      return null; // shoes, accessories: not supported by the model
  }
}

export function isConfigured(): boolean {
  return !!(process.env.RUNPOD_API_KEY && process.env.RUNPOD_ENDPOINT_ID);
}

function allowedHosts(): Set<string> {
  const hosts = new Set(['images.unsplash.com']);
  for (const h of (process.env.TRYON_IMAGE_HOSTS || '').split(',')) {
    const t = h.trim().toLowerCase();
    if (t) hosts.add(t);
  }
  return hosts;
}

/** Load an image as base64 (no data: prefix). data: URIs always allowed; https only from allow-listed hosts. */
export async function loadImageBase64(src: unknown, ownerId = ''): Promise<string> {
  if (typeof src !== 'string' || !src) throw new ApiError(400, 'Missing image.');
  if (src.startsWith('/')) {
    // our own stored image (private ones only for their owner)
    const buf = media.readLocalUrl(src, ownerId || '_');
    if (!buf) throw new ApiError(404, 'Image not found.');
    return buf.toString('base64');
  }
  if (src.startsWith('data:')) {
    const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(src);
    if (!m) throw new ApiError(400, 'Unsupported image format.');
    const b64 = m[2].replace(/\s/g, '');
    if (b64.length * 0.75 > MAX_IMAGE_BYTES) throw new ApiError(413, 'Image is too large.');
    return b64;
  }
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    throw new ApiError(400, 'Bad image address.');
  }
  if (url.protocol !== 'https:' || !allowedHosts().has(url.hostname.toLowerCase()) || url.port) {
    throw new ApiError(400, 'That image source is not allowed. Upload the photo instead.');
  }
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new ApiError(502, 'Could not load the image.');
  const type = res.headers.get('content-type') || '';
  if (!/^image\/(png|jpe?g|webp)/i.test(type)) throw new ApiError(400, 'Unsupported image format.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) throw new ApiError(413, 'Image is too large.');
  return buf.toString('base64');
}

// ---------------------------------------------------------------------------
// Daily usage cap (persisted so a restart does not reset it)
// ---------------------------------------------------------------------------
const today = () => new Date().toISOString().slice(0, 10);
export const dailyLimit = () => Math.max(0, parseInt(process.env.TRYON_DAILY_LIMIT || '', 10) || DEFAULT_DAILY_LIMIT);

function readUsage(): Record<string, Record<string, number>> {
  try {
    return JSON.parse(fs.readFileSync(usageFile(), 'utf8'));
  } catch {
    return {};
  }
}

export function rendersUsedToday(userId: string): number {
  return readUsage()[today()]?.[userId] || 0;
}

function addUsage(userId: string) {
  const all = readUsage();
  const day = today();
  // Keep only today to stop the file growing forever.
  const next: Record<string, Record<string, number>> = { [day]: all[day] || {} };
  next[day][userId] = (next[day][userId] || 0) + 1;
  fs.mkdirSync(dataDir(), { recursive: true });
  const tmp = usageFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next), { mode: 0o600 });
  fs.renameSync(tmp, usageFile());
}

// ---------------------------------------------------------------------------
// RunPod
// ---------------------------------------------------------------------------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runpod(pathPart: string, init: RequestInit = {}): Promise<any> {
  const base = process.env.RUNPOD_API_BASE || 'https://api.runpod.ai/v2';
  const res = await fetch(`${base}/${process.env.RUNPOD_ENDPOINT_ID}/${pathPart}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.RUNPOD_API_KEY}`,
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 401 || res.status === 403) {
    console.error('RunPod rejected the API key');
    throw new ApiError(503, 'Try-on is temporarily unavailable.');
  }
  if (!res.ok) throw new ApiError(502, 'The try-on service had a problem. Please try again.');
  return res.json();
}

async function callWorker(input: Record<string, unknown>): Promise<string> {
  const deadline = Date.now() + (parseInt(process.env.RENDER_TIMEOUT_MS || '', 10) || DEFAULT_TIMEOUT_MS);
  const job = await runpod('run', { method: 'POST', body: JSON.stringify({ input, policy: { executionTimeout: 120_000 } }) });
  if (!job?.id) throw new ApiError(502, 'The try-on service had a problem. Please try again.');

  let delay = 1000;
  while (Date.now() < deadline) {
    const s = await runpod(`status/${encodeURIComponent(job.id)}`);
    if (s.status === 'COMPLETED') {
      if (s.output?.error) throw new ApiError(422, String(s.output.error).slice(0, 200));
      if (!s.output?.image) throw new ApiError(502, 'The try-on service returned no image.');
      return s.output.image as string;
    }
    if (s.status === 'FAILED' || s.status === 'CANCELLED' || s.status === 'TIMED_OUT') {
      throw new ApiError(502, 'The try-on could not be completed. Please try again.');
    }
    await sleep(delay);
    delay = Math.min(delay + 500, 3000);
  }
  runpod(`cancel/${encodeURIComponent(job.id)}`, { method: 'POST' }).catch(() => undefined);
  throw new ApiError(504, 'The try-on server is warming up. Please try again in a minute.');
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
const inFlight = new Set<string>();

export interface RenderResult {
  imageKey: string;
  imageUrl: string;
  cached: boolean;
  commentary: string;
  remainingToday: number;
}

export async function renderTryOn(userId: string, garmentId: unknown): Promise<RenderResult> {
  if (!isConfigured()) throw new ApiError(503, 'Try-on is not switched on yet.');
  if (typeof garmentId !== 'string' || !garmentId) throw new ApiError(400, 'Choose a garment.');

  const user = getUser(userId);
  if (!user) throw new ApiError(401, 'Please sign in.');
  const photo = (user.twin as any)?.photoUrl;
  if (!photo) throw new ApiError(400, 'Create your digital twin first.');

  const info = lookupGarment(garmentId);
  if (!info) throw new ApiError(404, 'That garment is no longer available.');
  const g = info.garment;
  const category = workerCategory(g.category);
  if (!category) throw new ApiError(422, 'Try-on is available for clothing (tops, bottoms, dresses) only.');

  // Fit gate: only render what fits the user's saved measurements.
  const fitProfile = user.fit as any;
  if (!fitProfile || typeof fitProfile.chestInches !== 'number') {
    throw new ApiError(400, 'Add your measurements first so we can check the fit.');
  }
  const fit = evaluateGarmentFit(fitProfile, g);
  if (!fit.isMatch) throw new ApiError(409, fit.failReason || 'This item does not fit your measurements.');

  const garmentSrc = g.cutoutImageUrl || g.imageUrl;
  const garmentType = g.cutoutImageUrl ? 'flat-lay' : 'model';

  const personB64 = await loadImageBase64(photo, userId);
  const key = crypto
    .createHash('sha256')
    .update(personB64)
    .update('|' + garmentId + '|' + String(garmentSrc).length + '|' + category + '|' + garmentType)
    .digest('hex');

  const dir = rendersDir(userId);
  const file = path.join(dir, `${key}.jpg`);
  const limit = dailyLimit();
  const commentary = `Fit check passed: ${fit.matchReasons.join('; ')}. Fabric drape in the preview is approximate.`;
  const result = (cached: boolean): RenderResult => ({
    imageKey: key,
    imageUrl: `/api/renders/${key}`,
    cached,
    commentary,
    remainingToday: Math.max(0, limit - rendersUsedToday(userId)),
  });

  if (fs.existsSync(file)) return result(true); // repeat views are free

  // The seller pays for new renders. No credits = no try-on (their catalogue stays viewable).
  if (info.sellerId && info.sellerId !== userId && !sellerHasCredit(info.sellerId)) {
    throw new ApiError(402, 'This boutique has no try-on credits right now. You can still browse and contact the shop.');
  }

  if (rendersUsedToday(userId) >= limit) {
    throw new ApiError(429, `You have used your ${limit} try-ons for today. Come back tomorrow.`);
  }
  if (inFlight.has(userId)) throw new ApiError(429, 'Your previous try-on is still rendering.');
  inFlight.add(userId);
  let charge: ReturnType<typeof chargeTryOn> | null = null;
  try {
    const garmentB64 = await loadImageBase64(garmentSrc, g.sellerId || '');
    charge = chargeTryOn(userId, garmentId); // 1 credit from the seller, taken before the GPU runs
    const out = await callWorker({
      person_image: personB64,
      garment_image: garmentB64,
      category,
      garment_photo_type: garmentType,
      num_timesteps: 20,
    });
    const bytes = Buffer.from(out, 'base64');
    if (bytes.length < 1000 || bytes.length > 20 * 1024 * 1024) {
      throw new ApiError(502, 'The try-on service returned a bad image.');
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, bytes, { mode: 0o600 });
    addUsage(userId);
    return result(false);
  } catch (e) {
    if (charge) refundTryOn(charge); // the shopper never got an image: give the credit back
    throw e;
  } finally {
    inFlight.delete(userId);
  }
}

/** Absolute path of a rendered image owned by this user, or null. */
export function renderPath(userId: string, key: string): string | null {
  if (!/^[a-f0-9]{64}$/.test(key)) return null;
  const file = path.join(rendersDir(userId), `${key}.jpg`);
  return fs.existsSync(file) ? file : null;
}
