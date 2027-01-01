/**
 * Fiti Closet stylist: builds outfits from a person's closet (and, optionally, shop items
 * that fit them) using weather, occasion and colour rules.
 *
 * Deliberately a plain, deterministic rules engine: no AI key needed, no cost per outfit,
 * same input always gives the same output (so it can be unit tested). Pure functions only;
 * safe to import in the browser and on the server.
 */
import type { Garment } from '../types/schema';

export type Slot = 'dress' | 'top' | 'bottom' | 'outer' | 'shoes';
export type Vibe = 'warm' | 'cool' | 'rainy' | 'layered';

export interface StyleContext {
  tempC?: number | null;
  rain?: boolean;
  vibe?: Vibe | null;
  /** Free text such as "meeting at 2pm" or "rainy date night". */
  occasion?: string;
}

export interface Outfit {
  id: string;
  dress?: Garment;
  top?: Garment;
  bottom?: Garment;
  outer?: Garment;
  shoes?: Garment;
  score: number;
  reasons: string[];
}

export interface PoolItem {
  garment: Garment;
  /** true = already in the person's closet; false = a shop item that fits them. */
  owned: boolean;
}

export interface BuildOptions {
  /** A piece the outfit must be built around. */
  anchor?: Garment;
  /** Only return outfits containing at least one shop (not owned) item. */
  requireNew?: boolean;
  /** How many outfits to return. */
  count?: number;
}

export const SLOT_OF: Record<Garment['category'], Slot> = {
  tops: 'top',
  bottoms: 'bottom',
  outerwear: 'outer',
  shoes: 'shoes',
  dresses: 'dress',
};

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------
type Family =
  | 'neutral' | 'red' | 'pink' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'brown' | 'pattern';

const COLOUR_WORDS: [Family, RegExp][] = [
  ['pattern', /(print|pattern|floral|stripe|check|plaid|multi|kitenge|ankara|kanga|leopard|polka|tie.?dye)/],
  ['neutral', /(black|noir|white|ivory|alabaster|cream|off.?white|grey|gray|charcoal|beige|tan|camel|nude|navy|oatmeal|stone|taupe|khaki|silver|denim|ecru|sand)/],
  ['red', /(red|burgundy|maroon|wine|crimson|scarlet|cherry)/],
  ['pink', /(pink|rose|blush|fuchsia|magenta|salmon)/],
  ['orange', /(orange|rust|terracotta|coral|amber|peach|apricot)/],
  ['yellow', /(yellow|mustard|gold|lemon|butter)/],
  ['green', /(green|olive|sage|emerald|mint|forest|lime|teal)/],
  ['blue', /(blue|cobalt|turquoise|sky|indigo|aqua|royal)/],
  ['purple', /(purple|lilac|lavender|violet|plum|mauve)/],
  ['brown', /(brown|chocolate|coffee|mocha|chestnut|cognac|walnut)/],
];

export function colourFamily(name: string): Family {
  const n = String(name || '').toLowerCase();
  for (const [fam, re] of COLOUR_WORDS) if (re.test(n)) return fam;
  return 'neutral'; // unknown colour: do not punish it
}

const GOOD_PAIRS = new Set(
  [
    'blue|orange', 'blue|brown', 'blue|yellow', 'green|brown', 'green|pink', 'purple|yellow',
    'red|green', 'orange|brown', 'yellow|brown', 'green|orange', 'pink|brown', 'purple|green',
  ].map((k) => k.split('|').sort().join('|')) // keys are looked up alphabetically
);

/** 0..1: how well two garments' colours sit together. */
export function harmony(a: string, b: string): number {
  const fa = colourFamily(a);
  const fb = colourFamily(b);
  if (fa === 'neutral' || fb === 'neutral') return 1;
  if (fa === 'pattern' && fb === 'pattern') return 0.1;
  if (fa === 'pattern' || fb === 'pattern') return 0.35;
  if (fa === fb) return 0.75;
  const key = [fa, fb].sort().join('|');
  return GOOD_PAIRS.has(key) ? 0.7 : 0.3;
}

// ---------------------------------------------------------------------------
// Garment attributes from words (title, fabric, tags, fit)
// ---------------------------------------------------------------------------
const words = (g: Garment) =>
  `${g.title} ${g.fabric} ${g.fitType} ${(g.tags || []).join(' ')}`.toLowerCase();

const HEAVY = /(wool|fleece|knit|leather|puffer|down|coat|parka|cashmere|corduroy|tweed|flannel|sweater|hoodie|turtleneck|sweat)/;
const LIGHT = /(linen|cotton|silk|satin|chiffon|tank|sleeveless|short|sandal|vest|cami|crop|summer|jersey|viscose|rayon)/;
const DELICATE_WET = /(suede|silk|satin|linen|canvas|chiffon|velvet|sandal|espadrille)/;
const RAIN_OUTER = /(trench|raincoat|rain|waterproof|parka|windbreaker|anorak|mac)/;

const FORMAL_WORDS = /(smart|blazer|suit|tailored|trouser|shirt|oxford|loafer|derby|heel|pump|silk|satin|wool|dress|pleated|chino|button|crisp|slack|waistcoat|brogue)/;
const CASUAL_WORDS = /(casual|tee|t-shirt|tshirt|hoodie|jean|denim|sneaker|sweat|jogger|short|tank|jersey|cargo|slides|flip|tracksuit|crop)/;
const SPORT_WORDS = /(sport|gym|running|training|legging|trainer|athletic|jogger|track)/;

/** 0 (very casual) .. 1 (very formal). */
export function formality(g: Garment): number {
  const w = words(g);
  let f = 0.5;
  if (FORMAL_WORDS.test(w)) f += 0.22;
  if (CASUAL_WORDS.test(w)) f -= 0.25;
  if (SPORT_WORDS.test(w)) f -= 0.2;
  if (g.fitType === 'tailored') f += 0.1;
  if (g.fitType === 'oversized' || g.fitType === 'relaxed') f -= 0.1;
  if (g.category === 'dresses') f += 0.05;
  return Math.max(0, Math.min(1, f));
}

/** 0 (light/breezy) .. 1 (warm/heavy). */
export function warmth(g: Garment): number {
  const w = words(g);
  let t = g.category === 'outerwear' ? 0.7 : 0.5;
  if (HEAVY.test(w)) t += 0.25;
  if (LIGHT.test(w)) t -= 0.25;
  return Math.max(0, Math.min(1, t));
}

// ---------------------------------------------------------------------------
// Occasion text -> target formality
// ---------------------------------------------------------------------------
const OCCASIONS: { name: string; re: RegExp; target: number }[] = [
  { name: 'formal', re: /(work|office|meeting|interview|formal|business|presentation|conference|wedding|church|funeral|graduation|court)/, target: 0.8 },
  { name: 'dressy', re: /(date|dinner|night|party|cocktail|club|birthday|evening|gala|celebration|anniversary)/, target: 0.65 },
  { name: 'sporty', re: /(gym|run|sport|workout|hike|training)/, target: 0.1 },
  { name: 'casual', re: /(casual|weekend|errand|coffee|brunch|campus|class|relax|walk|shopping|lunch|friends|chill|hangout)/, target: 0.25 },
];

export function readOccasion(text: string | undefined): { name: string; target: number } | null {
  const t = String(text || '').toLowerCase();
  if (!t.trim()) return null;
  for (const o of OCCASIONS) if (o.re.test(t)) return { name: o.name, target: o.target };
  return null;
}

/** Does the free text ask for rain, even if the weather feed did not? */
export function textMentions(text: string | undefined): { rain: boolean; cold: boolean; hot: boolean } {
  const t = String(text || '').toLowerCase();
  return {
    rain: /(rain|drizzle|wet|storm|umbrella)/.test(t),
    cold: /(cold|chilly|freez|cool)/.test(t),
    hot: /(hot|sunny|heat|summer|beach)/.test(t),
  };
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------
interface Needs {
  cold: boolean;
  hot: boolean;
  rain: boolean;
  layered: boolean;
}

export function needsFrom(ctx: StyleContext): Needs {
  const m = textMentions(ctx.occasion);
  const t = ctx.tempC;
  const vibe = ctx.vibe;
  const cold = vibe === 'cool' || m.cold || (vibe == null && t != null && t <= 18);
  const hot = vibe === 'warm' || m.hot || (vibe == null && t != null && t >= 26);
  const rain = vibe === 'rainy' || m.rain || !!ctx.rain;
  const layered = vibe === 'layered';
  // Cold and hot together make no sense: an explicit chip wins over a guess from the number.
  if (cold && hot) return { cold: vibe === 'cool', hot: vibe === 'warm', rain, layered };
  return { cold, hot, rain, layered };
}

const byId = (a: PoolItem, b: PoolItem) => (a.garment.id < b.garment.id ? -1 : a.garment.id > b.garment.id ? 1 : 0);

/** Cheap single-garment relevance, used to keep the combination search small. */
function solo(g: Garment, needs: Needs, target: number | null): number {
  let s = 0;
  if (target != null) s += 1 - Math.abs(formality(g) - target);
  const w = warmth(g);
  if (needs.cold) s += w - 0.5;
  if (needs.hot) s += 0.5 - w;
  if (needs.rain && DELICATE_WET.test(words(g))) s -= 0.5;
  return s;
}

function topN(items: PoolItem[], n: number, needs: Needs, target: number | null): PoolItem[] {
  return [...items]
    .sort((a, b) => solo(b.garment, needs, target) - solo(a.garment, needs, target) || byId(a, b))
    .slice(0, n);
}

type Draft = { dress?: PoolItem; top?: PoolItem; bottom?: PoolItem; outer?: PoolItem; shoes?: PoolItem };

function scoreDraft(d: Draft, needs: Needs, occ: { name: string; target: number } | null, hasOuterInPool: boolean, hasShoesInPool: boolean): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const parts = [d.dress, d.top, d.bottom, d.outer, d.shoes].filter(Boolean) as PoolItem[];
  const gs = parts.map((p) => p.garment);

  // Colour: average harmony across every pair of pieces.
  let pairs = 0;
  let h = 0;
  for (let i = 0; i < gs.length; i++) {
    for (let j = i + 1; j < gs.length; j++) {
      h += harmony(gs[i].color, gs[j].color);
      pairs++;
    }
  }
  const colour = pairs ? h / pairs : 1;
  score += colour * 3;
  if (colour >= 0.95) reasons.push('Colours sit together easily');
  else if (colour < 0.5) reasons.push('Bold colour mix');

  // Occasion
  if (occ) {
    const avg = gs.reduce((s, g) => s + formality(g), 0) / gs.length;
    const fit = 1 - Math.abs(avg - occ.target);
    score += fit * 3;
    if (fit >= 0.8) {
      reasons.push(
        occ.name === 'formal' ? 'Smart enough for work' :
        occ.name === 'dressy' ? 'Dressed up for the evening' :
        occ.name === 'sporty' ? 'Easy to move in' : 'Relaxed and easy'
      );
    }
  }

  // Weather
  const body = [d.dress, d.top, d.bottom].filter(Boolean) as PoolItem[];
  const bodyWarmth = body.length ? body.reduce((s, p) => s + warmth(p.garment), 0) / body.length : 0.5;
  if (needs.cold) {
    score += (bodyWarmth - 0.5) * 2;
    if (bodyWarmth >= 0.6) reasons.push('Warm fabrics for the cold');
  }
  if (needs.hot) {
    score += (0.5 - bodyWarmth) * 2;
    if (bodyWarmth <= 0.4) reasons.push('Light fabrics for the heat');
  }

  const wantsOuter = needs.cold || needs.rain || needs.layered;
  if (wantsOuter && hasOuterInPool) {
    if (d.outer) {
      score += 2;
      reasons.push(needs.rain && RAIN_OUTER.test(words(d.outer.garment)) ? 'Rain-ready jacket' : 'Layered with a jacket');
      if (needs.rain && RAIN_OUTER.test(words(d.outer.garment))) score += 1;
    } else score -= 1.5;
  }
  if (needs.hot && !needs.layered && d.outer) score -= 1.5;

  if (needs.rain) {
    for (const g of gs) if (DELICATE_WET.test(words(g))) score -= 0.8;
  }

  if (hasShoesInPool) score += d.shoes ? 0.5 : -0.3;

  // A little credit for owned pieces so closets get used before shopping.
  const owned = parts.filter((p) => p.owned).length;
  score += owned * 0.05;

  return { score, reasons };
}

const outfitId = (o: Pick<Outfit, 'dress' | 'top' | 'bottom' | 'outer' | 'shoes'>) =>
  [o.dress, o.top, o.bottom, o.outer, o.shoes].filter(Boolean).map((g) => g!.id).join('+');

/**
 * Build up to `count` varied outfits. Returns [] when the pool cannot make a complete outfit
 * (a dress, or a top and a bottom).
 */
export function buildOutfits(pool: PoolItem[], ctx: StyleContext = {}, opts: BuildOptions = {}): Outfit[] {
  const count = Math.max(1, Math.min(6, opts.count ?? 3));
  const needs = needsFrom(ctx);
  const occ = readOccasion(ctx.occasion);
  const target = occ ? occ.target : null;

  // De-duplicate by id (a garment may be both in the closet list and the shop list).
  const seen = new Set<string>();
  const items = pool.filter((p) => p.garment.inStock !== false && !seen.has(p.garment.id) && seen.add(p.garment.id));

  const slotItems = (slot: Slot) => items.filter((p) => SLOT_OF[p.garment.category] === slot);
  const anchorSlot = opts.anchor ? SLOT_OF[opts.anchor.category] : null;
  const anchorItem: PoolItem | null = opts.anchor
    ? items.find((p) => p.garment.id === opts.anchor!.id) || { garment: opts.anchor, owned: true }
    : null;

  const pick = (slot: Slot, n: number): (PoolItem | undefined)[] => {
    if (anchorItem && anchorSlot === slot) return [anchorItem];
    return topN(slotItems(slot), n, needs, target);
  };

  const hasOuter = slotItems('outer').length > 0 || anchorSlot === 'outer';
  const hasShoes = slotItems('shoes').length > 0 || anchorSlot === 'shoes';

  const outers: (PoolItem | undefined)[] = anchorSlot === 'outer' ? [anchorItem!] : [undefined, ...topN(slotItems('outer'), 6, needs, target)];
  const shoes: (PoolItem | undefined)[] = anchorSlot === 'shoes' ? [anchorItem!] : [undefined, ...topN(slotItems('shoes'), 6, needs, target)];

  const drafts: Draft[] = [];
  const withAccessories = (base: Draft) => {
    for (const outer of outers) for (const sh of shoes) drafts.push({ ...base, outer, shoes: sh });
  };

  // Dress-based outfits (not when the anchor is a top or bottom).
  if (anchorSlot !== 'top' && anchorSlot !== 'bottom') {
    for (const dress of pick('dress', 14)) if (dress) withAccessories({ dress });
  }
  // Top + bottom outfits (not when the anchor is a dress).
  if (anchorSlot !== 'dress') {
    const tops = pick('top', 14);
    const bottoms = pick('bottom', 14);
    for (const top of tops) for (const bottom of bottoms) if (top && bottom) withAccessories({ top, bottom });
  }

  const scored: Outfit[] = [];
  for (const d of drafts) {
    const parts = [d.dress, d.top, d.bottom, d.outer, d.shoes].filter(Boolean) as PoolItem[];
    if (opts.requireNew && !parts.some((p) => !p.owned)) continue;
    const { score, reasons } = scoreDraft(d, needs, occ, hasOuter, hasShoes);
    const o: Outfit = {
      id: '',
      dress: d.dress?.garment,
      top: d.top?.garment,
      bottom: d.bottom?.garment,
      outer: d.outer?.garment,
      shoes: d.shoes?.garment,
      score,
      reasons,
    };
    o.id = outfitId(o);
    scored.push(o);
  }

  scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // Greedy pick with a penalty for reusing pieces, so the three results look different.
  const chosen: Outfit[] = [];
  const used = new Map<string, number>();
  const pool2 = scored.slice(0, 400);
  while (chosen.length < count && pool2.length) {
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < pool2.length; i++) {
      const o = pool2[i];
      const ids = [o.dress, o.top, o.bottom, o.outer, o.shoes].filter(Boolean).map((g) => g!.id);
      const overlap = ids.reduce((s, id) => s + (used.get(id) || 0), 0);
      const val = o.score - overlap * 0.9;
      if (val > bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }
    const [o] = pool2.splice(bestIdx, 1);
    chosen.push(o);
    for (const g of [o.dress, o.top, o.bottom, o.outer, o.shoes]) if (g) used.set(g.id, (used.get(g.id) || 0) + 1);
  }
  return chosen;
}

/** Garments of an outfit in display order. */
export function outfitItems(o: Pick<Outfit, 'dress' | 'top' | 'bottom' | 'outer' | 'shoes'>): Garment[] {
  return [o.outer, o.dress, o.top, o.bottom, o.shoes].filter(Boolean) as Garment[];
}

/** Short human title for a result. */
export function outfitTitle(ctx: StyleContext): string {
  const needs = needsFrom(ctx);
  const occ = readOccasion(ctx.occasion);
  const mood = needs.rain ? 'Rain-ready' : needs.cold ? 'Warm and layered' : needs.hot ? 'Light and easy' : needs.layered ? 'Layered' : 'Easy';
  const when =
    occ?.name === 'formal' ? ' for work' : occ?.name === 'dressy' ? ' for tonight' : occ?.name === 'sporty' ? ' for moving' : occ?.name === 'casual' ? ' for the day' : '';
  return `${mood}${when}`;
}

/**
 * One look per day from the closet, weather-aware. Rotates through the best three by date so
 * the Home screen does not show the same outfit every morning.
 */
export function lookOfTheDay(closet: Garment[], ctx: StyleContext, date = new Date()): Outfit | null {
  const outfits = buildOutfits(closet.map((garment) => ({ garment, owned: true })), ctx, { count: 3 });
  if (!outfits.length) return null;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return outfits[day % outfits.length];
}

/** What the person can still add to get a full outfit. */
export function closetGaps(closet: Garment[]): string[] {
  const has = (c: Garment['category']) => closet.some((g) => g.category === c);
  const gaps: string[] = [];
  if (!has('dresses')) {
    if (!has('tops')) gaps.push('a top');
    if (!has('bottoms')) gaps.push('trousers, a skirt or shorts');
  } else if (!has('tops') && !has('bottoms')) {
    // a dress alone is a full outfit
  }
  return gaps;
}
