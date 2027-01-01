/**
 * Seller listing from a real photo:
 *   1. read the photo for tags (category, colour, fabric, a short title, any size on the label),
 *   2. optionally make a clean studio product render of the same piece (Gemini image model).
 * Plain HTTPS to the Gemini API, key in a header, never sent to the browser.
 *
 * Cost (Google list prices; check your AI Studio billing): one render is one image output from
 * the image model (about US$0.04 on gemini-2.5-flash-image); the tag read is a small text call.
 * Each seller gets LISTING_RENDERS_PER_DAY renders a day (default 20).
 */
import { ApiError } from './store';
import { geminiModel, sniffMime } from './gemini';
import { metaGet, metaSet } from './db';

export const tagModel = () => process.env.GEMINI_TAG_MODEL || 'gemini-2.5-flash';
export const rendersPerDay = () => {
  const n = parseInt(process.env.LISTING_RENDERS_PER_DAY || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 20;
};

const CATEGORIES = ['tops', 'bottoms', 'outerwear', 'dresses', 'shoes'] as const;
const SIZE_LABELS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;

export interface ListingTags {
  title: string;
  category: (typeof CATEGORIES)[number];
  color: string;
  fabric: string;
  labelSize: string; // as printed on the label, '' if none visible
  sizeRun: string[]; // XS..XXL guessed from the label only
  tags: string[];
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Pure: turn the model's JSON (or something like it) into safe tags. Exported for tests. */
export function parseTags(raw: string): ListingTags {
  let j: any = {};
  try {
    const m = /\{[\s\S]*\}/.exec(raw);
    j = m ? JSON.parse(m[0]) : {};
  } catch {
    j = {};
  }
  const category = CATEGORIES.includes(String(j.category).toLowerCase() as any) ? (String(j.category).toLowerCase() as ListingTags['category']) : 'tops';
  const labelSize = clean(j.labelSize, 24);
  const fromLabel = labelSize.toUpperCase().replace(/\s+/g, '');
  const sizeRun = SIZE_LABELS.filter((s) => fromLabel === s || fromLabel.split(/[\/,-]/).includes(s));
  const tags = Array.isArray(j.tags) ? [...new Set(j.tags.map((t: unknown) => clean(t, 24).toLowerCase()).filter(Boolean))].slice(0, 8) as string[] : [];
  return {
    title: clean(j.title, 80),
    category,
    color: clean(j.color, 40),
    fabric: clean(j.fabric, 40),
    labelSize,
    sizeRun: [...sizeRun],
    tags,
  };
}

const TAG_PROMPT = [
  'You catalogue clothing for a Kenyan fashion marketplace. Look at this product photo and return JSON only, no other text:',
  '{"title": short plain product name (max 6 words, no brand unless printed on it),',
  ' "category": one of "tops", "bottoms", "outerwear", "dresses", "shoes",',
  ' "color": main colour in plain words,',
  ' "fabric": likely fabric in one or two words,',
  ' "labelSize": the size printed on a visible label exactly as written, or "" if no label is readable,',
  ' "tags": up to 6 short lowercase style words (e.g. "linen", "oversized", "ankara", "streetwear")}',
  'Do not guess a size that is not printed on the garment.',
].join('\n');

const RENDER_PROMPT = [
  'Image 1 is a real photo of one clothing item for sale.',
  'Make a clean e-commerce product photo of this EXACT item: same colour, pattern, print, fabric texture, logos, buttons, collar, sleeve and overall length.',
  'Show it alone, front view, centred, on a seamless soft light-grey studio background with gentle even lighting and a soft shadow.',
  'Shape it as if on an invisible mannequin (ghost mannequin) for tops, dresses and outerwear; neatly laid out for bottoms; a side view pair for shoes.',
  'Remove any hanger, person, mannequin, room, tags and clutter. Do not invent details. No text, borders or watermarks. Return one image only.',
].join('\n');

async function callGemini(model: string, parts: any[], modalities: ('TEXT' | 'IMAGE')[]): Promise<any> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ApiError(503, 'AI listing help is not switched on yet.');
  const base = (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
  const timeout = parseInt(process.env.GEMINI_TIMEOUT_MS || '', 10) || 90_000;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: modalities } }),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new ApiError(504, 'The AI took too long. Please try again.');
  }
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* fall through */
  }
  if (!res.ok) {
    console.error('gemini listing error', model, res.status, String(body?.error?.message || '').slice(0, 300));
    if (res.status === 429) throw new ApiError(429, 'The AI is busy right now. Please try again in a minute.');
    throw new ApiError(502, 'The AI had a problem with this photo. Please try again.');
  }
  if (body?.promptFeedback?.blockReason) throw new ApiError(422, 'This photo could not be used. Try a clear photo of the item alone.');
  return body;
}

export async function readTags(b64: string): Promise<ListingTags> {
  const body = await callGemini(tagModel(), [{ text: TAG_PROMPT }, { inline_data: { mime_type: sniffMime(b64), data: b64 } }], ['TEXT']);
  const text = (body?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
  return parseTags(text);
}

export async function renderProduct(b64: string): Promise<string> {
  const body = await callGemini(geminiModel(), [{ text: RENDER_PROMPT }, { inline_data: { mime_type: sniffMime(b64), data: b64 } }], ['IMAGE']);
  for (const p of body?.candidates?.[0]?.content?.parts || []) {
    const d = p.inlineData || p.inline_data;
    if (d?.data) return String(d.data);
  }
  throw new ApiError(502, 'The AI returned no picture. Please try again.');
}

const dayKey = (sellerId: string) => `listing_renders:${sellerId}:${new Date().toISOString().slice(0, 10)}`;

/** How many renders this seller has left today. */
export function rendersLeft(sellerId: string): number {
  const used = parseInt(metaGet(dayKey(sellerId)) || '0', 10) || 0;
  return Math.max(0, rendersPerDay() - used);
}

/** Count one render against today's allowance, or refuse. */
export function takeRender(sellerId: string) {
  if (rendersLeft(sellerId) <= 0) throw new ApiError(429, `You have used today's ${rendersPerDay()} AI renders. Your own photo still works, or try again tomorrow.`);
  const k = dayKey(sellerId);
  metaSet(k, String((parseInt(metaGet(k) || '0', 10) || 0) + 1));
}

/** Give a render back when it failed. */
export function returnRender(sellerId: string) {
  const k = dayKey(sellerId);
  metaSet(k, String(Math.max(0, (parseInt(metaGet(k) || '0', 10) || 0) - 1)));
}
