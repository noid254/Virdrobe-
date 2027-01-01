/**
 * Try-on through Google's Gemini image model ("Nano Banana"). One call dresses a whole outfit:
 * the person photo plus every garment photo go in together, one image comes out.
 *
 * - Plain HTTPS to the Gemini API (no SDK needed); the key is sent in a header, never in a URL or to the browser.
 * - Use a PAID-tier key in production: on the free tier Google may use inputs to improve its products,
 *   and these are customers' full-body photos.
 */
import { ApiError } from './store';

export const geminiModel = () => process.env.GEMINI_TRYON_MODEL || 'gemini-2.5-flash-image';
export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;

export interface GeminiGarment {
  b64: string;
  category: string; // tops | outerwear | bottoms | dresses | shoes
  title: string;
  color?: string;
}

/** The kind of image from its first bytes (Gemini needs the right mime type). */
export function sniffMime(b64: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  const head = Buffer.from(b64.slice(0, 24), 'base64');
  if (head[0] === 0x89 && head[1] === 0x50) return 'image/png';
  if (head.slice(0, 4).toString() === 'RIFF' && head.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return 'image/jpeg';
}

const AREA: Record<string, string> = {
  tops: 'top (shirt, tee, blouse or sweater) on the upper body',
  outerwear: 'outer layer (jacket, coat or scarf) worn OVER the top',
  bottoms: 'bottoms (trousers, jeans, shorts or skirt) on the lower body',
  dresses: 'one-piece (dress or jumpsuit) replacing both top and bottoms',
  shoes: 'shoes on the feet',
};

export function buildPrompt(garments: GeminiGarment[]): string {
  const list = garments
    .map((g, i) => `- Image ${i + 2}: ${g.title}${g.color ? ` (${g.color})` : ''}. Wear it as the ${AREA[g.category] || 'garment'}.`)
    .join('\n');
  return [
    'Virtual try-on. Image 1 is a photo of a real person. The other images are clothing product photos.',
    'Edit image 1 so the SAME person is wearing the listed clothing:',
    list,
    '',
    'Keep exactly the same: face, identity, skin tone, hair, body shape and proportions, pose, hands, background, lighting, camera angle and framing.',
    'Do not slim, enlarge, beautify or otherwise change the body or face.',
    'Copy each garment faithfully: same colour, pattern, fabric texture, logos, collar, sleeve length and overall length. Ignore hangers, mannequins, tags and backgrounds in the product photos.',
    'Fit the clothes naturally to this body with realistic folds and shadows. Any clothing not listed stays as it is in image 1.',
    'Return one photorealistic image only. No text, borders or watermarks.',
  ].join('\n');
}

/** Returns the rendered image as base64. Throws ApiError with a message the shopper can read. */
export async function geminiTryOn(personB64: string, garments: GeminiGarment[]): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ApiError(503, 'Try-on is not switched on yet.');
  if (!garments.length) throw new ApiError(422, 'Nothing to try on.');

  const parts: any[] = [{ text: buildPrompt(garments) }, { inline_data: { mime_type: sniffMime(personB64), data: personB64 } }];
  for (const g of garments) parts.push({ inline_data: { mime_type: sniffMime(g.b64), data: g.b64 } });

  const base = (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const url = `${base}/models/${encodeURIComponent(geminiModel())}:generateContent`;
  const timeout = parseInt(process.env.GEMINI_TIMEOUT_MS || '', 10) || 90_000;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'] } }),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new ApiError(504, 'The try-on service took too long. Please try again.');
  }

  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* fall through */
  }
  if (!res.ok) {
    const msg = String(body?.error?.message || '');
    console.error('gemini try-on error', res.status, msg.slice(0, 300));
    if (res.status === 429) throw new ApiError(429, 'Try-on is busy right now. Please try again in a minute.');
    if (res.status === 400 && /safety|blocked/i.test(msg)) throw new ApiError(422, 'This photo could not be used for a try-on. Try a different photo.');
    throw new ApiError(502, 'The try-on service had a problem. Please try again.');
  }

  if (body?.promptFeedback?.blockReason) {
    throw new ApiError(422, 'This photo could not be used for a try-on. Try a clear, everyday full-body photo.');
  }
  const cand = body?.candidates?.[0];
  for (const p of cand?.content?.parts || []) {
    const d = p.inlineData || p.inline_data;
    if (d?.data) return String(d.data);
  }
  const reason = String(cand?.finishReason || '');
  if (/SAFETY|PROHIBITED|BLOCK/i.test(reason)) {
    throw new ApiError(422, 'This photo could not be used for a try-on. Try a clear, everyday full-body photo.');
  }
  throw new ApiError(502, 'The try-on service returned no image. Please try again.');
}
