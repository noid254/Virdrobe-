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
import { ApiError, getUser, lookupGarment, chargeTryOn, chargePlacement, refundTryOn, sellerHasCredit } from './store';
import * as media from './media';
import { geminiConfigured, geminiModel, geminiTryOn } from './gemini';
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

/**
 * How the garment photo was taken. This matters a lot: telling the model a hanger or product photo is
 * "worn by a model" makes it look for a person, find none, and hand back the shopper unchanged.
 * Product and hanger photos are the norm, so that is the default; sellers and shoppers mark worn photos.
 */
export function garmentPhotoType(g: any): 'flat-lay' | 'model' {
  return g?.photoKind === 'model' ? 'model' : 'flat-lay';
}

/** Diffusion steps per pass: more is sharper and slower. Tunable on the server without a deploy. */
export function renderSteps(): number {
  const n = parseInt(process.env.TRYON_STEPS || '', 10);
  return Number.isFinite(n) ? Math.max(10, Math.min(50, n)) : 30;
}

const runpodConfigured = () => !!(process.env.RUNPOD_API_KEY && process.env.RUNPOD_ENDPOINT_ID);

/** Which engine renders: Gemini when its key is set (TRYON_ENGINE=runpod forces the old GPU worker). */
export function engine(): 'gemini' | 'runpod' {
  if (process.env.TRYON_ENGINE === 'runpod' && runpodConfigured()) return 'runpod';
  return geminiConfigured() ? 'gemini' : 'runpod';
}
const engineTag = () => (engine() === 'gemini' ? `gemini:${geminiModel()}` : `runpod:${renderSteps()}`);

/** Gemini draws any clothing, shoes included, and layers jackets over tops in one go. */
const GEMINI_CATEGORIES = new Set(['tops', 'outerwear', 'bottoms', 'dresses', 'shoes']);

export function isConfigured(): boolean {
  return geminiConfigured() || runpodConfigured();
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
// Pre-warming: wake the GPU when someone opens the app so their first render skips the cold start.
// A job with no photos fails in milliseconds, but the worker has to boot and load its model first,
// and it then stays up for the endpoint's idle timeout. Throttled and capped so it cannot run up a bill.
// ---------------------------------------------------------------------------
let lastWarm = 0;
let warmDay = '';
let warmCount = 0;

export function warmGpu(now = Date.now()): { warming: boolean } {
  if (!runpodConfigured() || engine() !== 'runpod') return { warming: false }; // Gemini needs no warming
  const gap = parseInt(process.env.WARM_MIN_INTERVAL_MS || '', 10) || 240_000;
  const maxPerDay = parseInt(process.env.WARM_MAX_PER_DAY || '', 10) || 200;
  const day = new Date(now).toISOString().slice(0, 10);
  if (day !== warmDay) {
    warmDay = day;
    warmCount = 0;
  }
  if (now - lastWarm < gap || warmCount >= maxPerDay) return { warming: false };
  lastWarm = now;
  warmCount++;
  runpod('run', { method: 'POST', body: JSON.stringify({ input: { warmup: true }, policy: { executionTimeout: 60_000 } }) }).catch(() => undefined);
  return { warming: true };
}

export function _resetWarmForTests() {
  lastWarm = 0;
  warmDay = '';
  warmCount = 0;
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
/**
 * One render at a time per person (the GPU worker handles one job at a time anyway), but a second request
 * WAITS its turn instead of failing: Home dresses you while you tap "Try on me" on a jacket, and both must work.
 * At most 3 are queued per person so one account cannot pile up GPU work.
 */
const turns = new Map<string, { tail: Promise<void>; waiting: number }>();
async function takeTurn(userId: string): Promise<() => void> {
  const t = turns.get(userId) || { tail: Promise.resolve(), waiting: 0 };
  if (t.waiting >= 3) throw new ApiError(429, 'You have several try-ons waiting already. Give them a moment to finish.');
  t.waiting++;
  const prev = t.tail;
  let done!: () => void;
  t.tail = new Promise<void>((r) => (done = r));
  turns.set(userId, t);
  await prev;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    t.waiting--;
    if (t.waiting === 0 && turns.get(userId) === t) turns.delete(userId);
    done();
  };
}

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
  const useGemini = engine() === 'gemini';
  const category = useGemini ? (GEMINI_CATEGORIES.has(g.category) ? g.category : null) : workerCategory(g.category);
  if (!category) throw new ApiError(422, 'Try-on is available for clothing and shoes only.');

  // Fit gate: only render what fits the user's saved measurements.
  const fitProfile = user.fit as any;
  if (!fitProfile || typeof fitProfile.chestInches !== 'number') {
    throw new ApiError(400, 'Add your measurements first so we can check the fit.');
  }
  const fit = evaluateGarmentFit(fitProfile, g);
  if (!fit.isMatch) throw new ApiError(409, fit.failReason || 'This item does not fit your measurements.');

  const garmentSrc = g.cutoutImageUrl || g.imageUrl;
  const garmentType = garmentPhotoType(g);

  const personB64 = await loadImageBase64(photo, userId);
  const key = crypto
    .createHash('sha256')
    .update(personB64)
    .update('|' + garmentId + '|' + String(garmentSrc).length + '|' + category + '|' + garmentType + '|' + engineTag())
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
  let charge: ReturnType<typeof chargeTryOn> | null = null;
  const release = await takeTurn(userId);
  try {
    if (fs.existsSync(file)) return result(true); // an earlier request finished this look while we waited
    if (rendersUsedToday(userId) >= limit) throw new ApiError(429, `You have used your ${limit} try-ons for today. Come back tomorrow.`);
    const garmentB64 = await loadImageBase64(garmentSrc, g.sellerId || '');
    charge = chargeTryOn(userId, garmentId); // 1 credit from the seller, taken before the GPU runs
    const out = useGemini
      ? await geminiTryOn(personB64, [{ b64: garmentB64, category, title: String(g.title || 'garment'), color: g.color }])
      : await callWorker({
          person_image: personB64,
          garment_image: garmentB64,
          category,
          garment_photo_type: garmentType,
          num_timesteps: renderSteps(),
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
    release();
  }
}

// ---------------------------------------------------------------------------
// Outfit try-on (Fiti Closet): up to two passes on one photo (bottom, then top or one-piece)
// ---------------------------------------------------------------------------
export interface OutfitRenderResult {
  imageKey: string;
  imageUrl: string;
  cached: boolean;
  passes: number;
  remainingToday: number;
  rendered: { id: string; title: string }[];
  skipped: { id: string; title: string; reason: string }[];
  notes: string[];
}

interface Resolved {
  id: string;
  garment: any;
  own: boolean;
}

/**
 * Decide which pieces the model can actually draw. FASHN VTON dresses the person with ONE
 * upper-body garment, ONE lower-body garment or ONE one-piece per pass, so a jacket plus a top
 * cannot both be shown and shoes are not supported. Everything else is listed, not rendered.
 */
export function planOutfitPasses(items: Resolved[]): {
  passes: { item: Resolved; category: WorkerCategory }[];
  skipped: { id: string; title: string; reason: string }[];
} {
  const skipped: { id: string; title: string; reason: string }[] = [];
  const skip = (r: Resolved, reason: string) => skipped.push({ id: r.id, title: String(r.garment.title || ''), reason });
  const cat = (r: Resolved) => String(r.garment.category);
  const dress = items.find((r) => cat(r) === 'dresses');
  const outer = items.find((r) => cat(r) === 'outerwear');
  const top = items.find((r) => cat(r) === 'tops');
  const bottom = items.find((r) => cat(r) === 'bottoms');
  const passes: { item: Resolved; category: WorkerCategory }[] = [];

  if (dress) {
    passes.push({ item: dress, category: 'one-pieces' });
    for (const r of items) {
      if (r === dress) continue;
      skip(r, cat(r) === 'shoes' ? 'Shoes are not shown in the preview yet.' : 'The preview shows the dress on its own.');
    }
    return { passes, skipped };
  }
  if (bottom) passes.push({ item: bottom, category: 'bottoms' });
  // Draw the top, not the jacket: one pass can only draw one upper layer, and a shirt the person
  // picked silently replaced by a jacket is what made looks not match their thumbnails.
  const upper = top || outer;
  if (upper) passes.push({ item: upper, category: 'tops' });
  for (const r of items) {
    if (passes.some((p) => p.item === r)) continue;
    if (cat(r) === 'shoes') skip(r, 'Shoes are not shown in the preview yet.');
    else if (r === outer && top) skip(r, 'Jackets are listed but not drawn over a top yet.');
    else if (!workerCategory(cat(r))) skip(r, 'The preview supports clothing only.');
    else skip(r, 'Only one piece per body area is shown.');
  }
  return { passes, skipped };
}

/** Gemini dresses everything in one call: a dress replaces top and bottoms; jackets layer over tops; shoes are drawn. */
export function planGeminiOutfit(items: Resolved[]) {
  const skipped: { id: string; title: string; reason: string }[] = [];
  const cat = (r: Resolved) => String(r.garment.category);
  const dress = items.find((r) => cat(r) === 'dresses');
  const passes: { item: Resolved; category: string }[] = [];
  const seen = new Set<string>();
  for (const r of items) {
    const c = cat(r);
    if (!GEMINI_CATEGORIES.has(c)) { skipped.push({ id: r.id, title: String(r.garment.title || ''), reason: 'The preview supports clothing and shoes only.' }); continue; }
    if (dress && r !== dress && (c === 'tops' || c === 'bottoms')) { skipped.push({ id: r.id, title: String(r.garment.title || ''), reason: 'The preview shows the dress instead.' }); continue; }
    if (seen.has(c)) { skipped.push({ id: r.id, title: String(r.garment.title || ''), reason: 'Only one piece per body area is shown.' }); continue; }
    seen.add(c);
    passes.push({ item: r, category: c });
  }
  return { passes, skipped };
}

export async function renderOutfit(userId: string, garmentIds: unknown, opts: { placement?: boolean } = {}): Promise<OutfitRenderResult> {
  if (!isConfigured()) throw new ApiError(503, 'Try-on is not switched on yet.');
  if (!Array.isArray(garmentIds) || garmentIds.length < 1 || garmentIds.length > 6) {
    throw new ApiError(400, 'Choose between one and six pieces.');
  }
  const ids = [...new Set(garmentIds.map((x) => (typeof x === 'string' ? x : '')))];
  if (ids.some((x) => !x || x.length > 120)) throw new ApiError(400, 'Bad garment id.');

  const user = getUser(userId);
  if (!user) throw new ApiError(401, 'Please sign in.');
  const photo = (user.twin as any)?.photoUrl;
  if (!photo) throw new ApiError(400, 'Create your digital twin first.');

  const closet = Array.isArray(user.closet) ? (user.closet as any[]) : [];
  const fitProfile = user.fit as any;
  const resolved: Resolved[] = [];
  for (const id of ids) {
    const mine = closet.find((g) => g && g.id === id);
    if (mine) {
      resolved.push({ id, garment: mine, own: true });
      continue;
    }
    const info = lookupGarment(id);
    if (!info) throw new ApiError(404, 'One of those pieces is no longer available.');
    resolved.push({ id, garment: info.garment, own: false });
  }

  const useGemini = engine() === 'gemini';
  const { passes, skipped } = useGemini ? planGeminiOutfit(resolved) : planOutfitPasses(resolved);
  if (!passes.length) throw new ApiError(422, 'Try-on is available for clothing only.');
  const units = useGemini ? 1 : passes.length; // Gemini: one call for the whole look

  // Shop items are fit-gated and paid for by their seller; the person's own clothes are not.
  const shop = passes.filter((p) => !p.item.own);
  if (shop.length) {
    if (!fitProfile || typeof fitProfile.chestInches !== 'number') {
      throw new ApiError(400, 'Add your measurements first so we can check the fit.');
    }
    for (const p of shop) {
      const fit = evaluateGarmentFit(fitProfile, p.item.garment);
      if (!fit.isMatch) throw new ApiError(409, fit.failReason || 'This item does not fit your measurements.');
    }
  }

  const sources = passes.map((p) => {
    const g = p.item.garment;
    const src = g.cutoutImageUrl || g.imageUrl;
    const type = garmentPhotoType(g);
    return { src, type, category: p.category, id: p.item.id, own: p.item.own, ownerId: p.item.own ? userId : String(g.sellerId || '') };
  });

  const personB64 = await loadImageBase64(photo, userId);
  const hash = crypto.createHash('sha256').update(personB64);
  for (const s of sources) hash.update(`|${s.id}|${String(s.src).length}|${s.category}|${s.type}`);
  hash.update('|' + engineTag());
  const key = hash.digest('hex');
  const dir = rendersDir(userId);
  const file = path.join(dir, `${key}.jpg`);
  const limit = dailyLimit();

  const notes: string[] = [];
  if (skipped.length) notes.push('Some pieces are listed but not drawn on the preview.');
  notes.push('The preview is an AI image: fabric drape and exact length are approximate.');
  const rendered = passes.map((p) => ({ id: p.item.id, title: String(p.item.garment.title || '') }));
  const result = (cached: boolean): OutfitRenderResult => ({
    imageKey: key,
    imageUrl: `/api/renders/${key}`,
    cached,
    passes: units,
    remainingToday: Math.max(0, limit - rendersUsedToday(userId)),
    rendered,
    skipped,
    notes,
  });

  if (fs.existsSync(file)) return result(true);

  for (const p of shop) {
    const sellerId = (lookupGarment(p.item.id) || ({} as any)).sellerId;
    if (sellerId && sellerId !== userId && !sellerHasCredit(sellerId)) {
      throw new ApiError(402, 'A boutique in this outfit has no try-on credits right now. Try it without that piece.');
    }
  }
  if (rendersUsedToday(userId) + units > limit) {
    throw new ApiError(429, `This look needs ${units} try-ons and you have ${Math.max(0, limit - rendersUsedToday(userId))} left today.`);
  }
  const charges: ReturnType<typeof chargeTryOn>[] = [];
  const release = await takeTurn(userId);
  try {
    if (fs.existsSync(file)) return result(true); // an earlier request finished this look while we waited
    if (rendersUsedToday(userId) + units > limit) {
      throw new ApiError(429, `This look needs ${units} try-ons and you have ${Math.max(0, limit - rendersUsedToday(userId))} left today.`);
    }
    const garmentB64 = await Promise.all(sources.map((s) => loadImageBase64(s.src, s.ownerId)));
    let current = personB64;
    if (useGemini) {
      for (const src of sources) {
        if (src.own) continue;
        charges.push(chargeTryOn(userId, src.id)); // before any paid work runs
        if (opts.placement) charges.push(chargePlacement(userId, src.id));
      }
      current = await geminiTryOn(
        personB64,
        sources.map((src, i) => {
          const g = passes[i].item.garment;
          return { b64: garmentB64[i], category: src.category, title: String(g.title || 'garment'), color: g.color };
        })
      );
    }
    for (let i = 0; !useGemini && i < sources.length; i++) {
      if (!sources[i].own) {
        charges.push(chargeTryOn(userId, sources[i].id)); // before the GPU runs
        if (opts.placement) charges.push(chargePlacement(userId, sources[i].id)); // sponsored pieces only
      }
      current = await callWorker({
        person_image: current,
        garment_image: garmentB64[i],
        category: sources[i].category,
        garment_photo_type: sources[i].type,
        num_timesteps: renderSteps(),
      });
    }
    const bytes = Buffer.from(current, 'base64');
    if (bytes.length < 1000 || bytes.length > 20 * 1024 * 1024) throw new ApiError(502, 'The try-on service returned a bad image.');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, bytes, { mode: 0o600 });
    for (let i = 0; i < units; i++) addUsage(userId);
    return result(false);
  } catch (e) {
    for (const c of charges) refundTryOn(c); // the shopper got nothing: give every credit back
    throw e;
  } finally {
    release();
  }
}

/** Absolute path of a rendered image owned by this user, or null. */
export function renderPath(userId: string, key: string): string | null {
  if (!/^[a-f0-9]{64}$/.test(key)) return null;
  const file = path.join(rendersDir(userId), `${key}.jpg`);
  return fs.existsSync(file) ? file : null;
}
