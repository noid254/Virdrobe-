/** Run: npx tsx --test server/stylist.test.ts */
import { evaluateGarmentFit, discoverMarketGarments, initialUserProfile } from '../src/data/mockDatabase';
import { profileSizeFor, rangeForSizeRun, isSizeLabel } from '../src/lib/sizes';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOutfits, colourFamily, harmony, formality, warmth, readOccasion, needsFrom, lookOfTheDay, closetGaps, outfitItems,
} from '../src/lib/stylist';
import type { Garment } from '../src/types/schema';

let n = 0;
function g(category: Garment['category'], title: string, color: string, extra: Partial<Garment> = {}): Garment {
  n++;
  return {
    id: `g${n}`, sellerId: 'u', sellerName: 'u', sellerBoutiqueType: 'personal_closet',
    sellerLocation: { city: 'Nairobi', distanceMiles: 0 }, title, brand: '', category, color, fabric: 'Cotton',
    condition: 'mint', price: 10, originalRetailPrice: 10,
    measurements: { chestMin: 0, chestMax: 99, waistMin: 0, waistMax: 99, hipsMin: 0, hipsMax: 99, labelSize: 'M' },
    fitType: 'regular', imageUrl: '/x', inStock: true, tags: [], createdAt: '2026-01-01', ...extra,
  } as Garment;
}
const own = (garments: Garment[]) => garments.map((garment) => ({ garment, owned: true }));

test('colour families and harmony', () => {
  assert.equal(colourFamily('Alabaster Ivory'), 'neutral');
  assert.equal(colourFamily('Burgundy'), 'red');
  assert.equal(colourFamily('Kitenge print'), 'pattern');
  assert.equal(colourFamily('???'), 'neutral');
  assert.equal(harmony('black', 'red'), 1);
  assert.ok(harmony('red', 'green') > harmony('red', 'purple'));
  assert.ok(harmony('kitenge print', 'floral') < 0.2, 'two prints clash');
  assert.ok(harmony('blue', 'blue') > harmony('blue', 'pink'));
});

test('formality and warmth read the words', () => {
  assert.ok(formality(g('outerwear', 'Tailored wool blazer', 'black')) > 0.7);
  assert.ok(formality(g('tops', 'Graphic tee', 'white')) < 0.35);
  assert.ok(warmth(g('outerwear', 'Wool coat', 'camel', { fabric: 'Wool' })) > 0.8);
  assert.ok(warmth(g('tops', 'Linen tank', 'white', { fabric: 'Linen' })) < 0.3);
});

test('occasion and needs', () => {
  assert.equal(readOccasion('meeting at 2pm')?.name, 'formal');
  assert.equal(readOccasion('rainy date night')?.name, 'dressy');
  assert.equal(readOccasion('hello'), null);
  assert.deepEqual(needsFrom({ tempC: 14 }), { cold: true, hot: false, rain: false, layered: false });
  assert.equal(needsFrom({ tempC: 30 }).hot, true);
  assert.equal(needsFrom({ tempC: 14, vibe: 'warm' }).cold, false, 'explicit chip beats the number');
  assert.equal(needsFrom({ occasion: 'date night in the rain' }).rain, true);
});

test('needs a full outfit: no bottoms means no outfit', () => {
  assert.deepEqual(buildOutfits(own([g('tops', 'Tee', 'white')])), []);
  assert.equal(buildOutfits(own([g('dresses', 'Sun dress', 'blue')])).length, 1, 'a dress is a full outfit');
  assert.deepEqual(buildOutfits([]), []);
});

test('cold or rainy weather brings the jacket; heat leaves it', () => {
  const pool = own([
    g('tops', 'Cotton tee', 'white'), g('bottoms', 'Chinos', 'beige'),
    g('outerwear', 'Trench raincoat', 'khaki', { fabric: 'Waterproof cotton' }),
  ]);
  assert.ok(buildOutfits(pool, { tempC: 12 })[0].outer, 'cold: jacket');
  assert.ok(buildOutfits(pool, { rain: true, tempC: 22 })[0].outer, 'rain: jacket');
  assert.ok(buildOutfits(pool, { vibe: 'layered' })[0].outer, 'layered chip: jacket');
  assert.equal(buildOutfits(pool, { tempC: 31 })[0].outer, undefined, 'hot: no jacket');
});

test('formal occasion picks the smart pieces, casual picks the relaxed ones', () => {
  const pool = own([
    g('tops', 'Crisp button shirt', 'white'), g('tops', 'Graphic tee', 'white'),
    g('bottoms', 'Tailored trousers', 'black', { fitType: 'tailored' }), g('bottoms', 'Denim jeans', 'blue'),
  ]);
  const work = buildOutfits(pool, { occasion: 'meeting at 2pm' })[0];
  assert.equal(work.top!.title, 'Crisp button shirt');
  assert.equal(work.bottom!.title, 'Tailored trousers');
  const weekend = buildOutfits(pool, { occasion: 'weekend coffee' })[0];
  assert.equal(weekend.top!.title, 'Graphic tee');
  assert.equal(weekend.bottom!.title, 'Denim jeans');
});

test('a clashing pair loses to a neutral pair', () => {
  const pool = own([
    g('tops', 'Red tee', 'red'), g('tops', 'White tee', 'white'),
    g('bottoms', 'Purple skirt', 'purple'),
  ]);
  assert.equal(buildOutfits(pool, {})[0].top!.title, 'White tee');
});

test('anchor piece is always included', () => {
  const jacket = g('outerwear', 'Leather jacket', 'black', { fabric: 'Leather' });
  const pool = own([
    g('tops', 'Tee', 'white'), g('tops', 'Shirt', 'cream'), g('bottoms', 'Jeans', 'blue'), g('bottoms', 'Chinos', 'beige'), jacket,
  ]);
  const out = buildOutfits(pool, { tempC: 30 }, { anchor: jacket, count: 3 });
  assert.ok(out.length >= 1);
  for (const o of out) assert.equal(o.outer!.id, jacket.id, 'even in the heat the anchor stays');
  const top = pool[0].garment;
  for (const o of buildOutfits(pool, {}, { anchor: top, count: 3 })) assert.equal(o.top!.id, top.id);
});

test('a dress anchor never gets a separate top or bottom', () => {
  const dress = g('dresses', 'Wrap dress', 'green');
  const pool = own([dress, g('tops', 'Tee', 'white'), g('bottoms', 'Jeans', 'blue')]);
  for (const o of buildOutfits(pool, {}, { anchor: dress })) {
    assert.equal(o.dress!.id, dress.id);
    assert.equal(o.top, undefined);
    assert.equal(o.bottom, undefined);
  }
});

test('results are varied and deterministic', () => {
  const pool = own([
    g('tops', 'A', 'white'), g('tops', 'B', 'black'), g('tops', 'C', 'cream'),
    g('bottoms', 'D', 'blue'), g('bottoms', 'E', 'beige'), g('bottoms', 'F', 'grey'),
  ]);
  const a = buildOutfits(pool, {}, { count: 3 });
  const b = buildOutfits(pool, {}, { count: 3 });
  assert.deepEqual(a.map((o) => o.id), b.map((o) => o.id));
  assert.equal(new Set(a.map((o) => o.id)).size, 3);
  assert.ok(new Set(a.map((o) => o.top!.id)).size >= 2, 'not the same top three times');
});

test('"mix with new items" always includes something new, and ignores out-of-stock', () => {
  const closet = own([g('tops', 'Tee', 'white'), g('bottoms', 'Jeans', 'blue')]);
  const shopTop = g('tops', 'Shop shirt', 'cream');
  const soldOut = g('bottoms', 'Sold-out skirt', 'black', { inStock: false });
  const pool = [...closet, { garment: shopTop, owned: false }, { garment: soldOut, owned: false }];
  const out = buildOutfits(pool, {}, { requireNew: true, count: 3 });
  assert.ok(out.length >= 1);
  for (const o of out) {
    assert.ok(outfitItems(o).some((x) => x.id === shopTop.id));
    assert.ok(!outfitItems(o).some((x) => x.id === soldOut.id));
  }
  assert.deepEqual(buildOutfits(closet, {}, { requireNew: true }), [], 'nothing new in the pool: no result');
});

test('look of the day rotates by date but stays valid', () => {
  const pool = [
    g('tops', 'A', 'white'), g('tops', 'B', 'black'), g('tops', 'C', 'cream'),
    g('bottoms', 'D', 'blue'), g('bottoms', 'E', 'beige'), g('bottoms', 'F', 'grey'),
  ];
  const seen = new Set<string>();
  for (let d = 1; d <= 6; d++) seen.add(lookOfTheDay(pool, { tempC: 24 }, new Date(2026, 10, d))!.id);
  assert.ok(seen.size >= 2, 'changes from day to day');
  assert.equal(lookOfTheDay([], {}), null);
});

test('closet gaps', () => {
  assert.deepEqual(closetGaps([]), ['a top', 'trousers, a skirt or shorts']);
  assert.deepEqual(closetGaps([g('tops', 'T', 'white')]), ['trousers, a skirt or shorts']);
  assert.deepEqual(closetGaps([g('dresses', 'D', 'blue')]), []);
});

import { parseForecast, suggestVibe, describeCode } from '../src/lib/weather';

test('weather: parses Open-Meteo, suggests a chip, survives junk', () => {
  const w = parseForecast({ current: { temperature_2m: 14.6, weather_code: 61 }, daily: { precipitation_probability_max: [80], temperature_2m_max: [17.2], temperature_2m_min: [11.1] } }, 'Nairobi')!;
  assert.equal(w.tempC, 15);
  assert.equal(w.rain, true);
  assert.equal(w.label, 'Rain');
  assert.equal(suggestVibe(w), 'rainy');
  const hot = parseForecast({ current: { temperature_2m: 29, weather_code: 0 }, daily: { precipitation_probability_max: [5] } }, 'x')!;
  assert.equal(hot.rain, false);
  assert.equal(suggestVibe(hot), 'warm');
  assert.equal(suggestVibe(parseForecast({ current: { temperature_2m: 22, weather_code: 3 }, daily: {} }, 'x')), null, 'mild day: no forced chip');
  assert.equal(parseForecast({}, 'x'), null);
  assert.equal(parseForecast(null, 'x'), null);
  assert.equal(suggestVibe(null), null);
  assert.equal(describeCode(95), 'Thunderstorm');
});

import { measurementsFromSizes, cmToInches } from '../src/lib/sizes';
import { starterCloset } from '../src/lib/starter';
import { realPieces } from './store';

test('sizes: letters and height become measurements', () => {
  const m = measurementsFromSizes({ gender: 'women', heightCm: 165, topSize: 'M', bottomSize: 'L' });
  assert.deepEqual(m, { heightInches: 65, chestInches: 36, waistInches: 31, hipsInches: 41, inseamInches: 29 });
  assert.equal(measurementsFromSizes({ gender: 'men', heightCm: 999, topSize: 'XL', bottomSize: 'XL' }).heightInches, cmToInches(220), 'height is clamped');
  assert.equal(measurementsFromSizes({ gender: 'men', heightCm: NaN, topSize: 'S', bottomSize: 'S' }).heightInches, cmToInches(165), 'junk height falls back');
});

test('starter closet: follows choices, always completes an outfit, men get no dresses, flagged as samples', () => {
  const cat = [
    g('tops', 'T1', 'white'), g('tops', 'T2', 'black'), g('tops', 'T3', 'cream'),
    g('bottoms', 'B1', 'blue'), g('dresses', 'D1', 'green'), g('dresses', 'D2', 'red'), g('shoes', 'S1', 'black'),
    g('tops', 'Out of Stock Silk Blouse', 'white'), g('bottoms', 'Gone', 'black', { inStock: false }),
  ];
  const owner = { userId: 'u1', name: 'Amina', city: 'Nairobi', chest: 36, waist: 29, hips: 39 };
  const dresses = starterCloset(cat, ['dresses'], 'women', owner);
  assert.deepEqual(dresses.map((x) => x.category), ['dresses', 'dresses']);
  assert.ok(dresses.every((x) => x.demo && x.id.startsWith('demo_') && x.price === 0 && x.sellerId === 'u1'));
  const tops = starterCloset(cat, ['tops'], 'women', owner);
  assert.ok(tops.some((x) => x.category === 'bottoms'), 'tops alone also brings a bottom, so a look is possible');
  assert.ok(tops.every((x) => !/out of stock/i.test(x.title) && x.inStock !== false));
  assert.equal(starterCloset(cat, ['dresses'], 'men', owner).length, 0, 'no dresses for men');
  assert.ok(starterCloset(cat, ['tops', 'bottoms', 'dresses', 'shoes'], 'women', owner, 5, 3).length <= 3, 'max respected');
});

test('wardrobe count: samples are free, but the flag cannot be abused', () => {
  const sample = (i: number) => ({ id: `demo_x${i}`, demo: true, imageUrl: 'https://images.unsplash.com/a.jpg' });
  assert.equal(realPieces([sample(1), sample(2), { id: 'mine', imageUrl: 'data:image/jpeg;base64,AA' }]), 1);
  assert.equal(realPieces([{ id: 'fake', demo: true, imageUrl: 'data:image/jpeg;base64,AA' }]), 1, 'demo flag on a real photo still counts');
  assert.equal(realPieces([{ id: 'demo_y', demo: true, imageUrl: 'https://evil.example/x.jpg' }]), 1, 'only our stock host');
  assert.equal(realPieces(Array.from({ length: 20 }, (_, i) => sample(i))), 8, 'more than 12 samples: the rest count');
});

test('size runs: fits anyone whose size is on the shelf, uses the right body part, unisex demo pieces exist', () => {
  const hoodie: any = { ...discoverMarketGarments.find((g) => g.id === 'g_mkt_u1'), sizeRun: ['M', 'L'] };
  const m = { ...initialUserProfile, gender: 'women' as const, chestInches: 36, waistInches: 29 };
  assert.equal(profileSizeFor(m, 'tops'), 'M');
  assert.equal(evaluateGarmentFit(m, hoodie).isMatch, true);
  assert.equal(evaluateGarmentFit({ ...m, chestInches: 32 }, hoodie).isMatch, false, 'XS is not on the shelf');
  // bottoms are judged on the waist, not the chest
  const jeans: any = { ...hoodie, category: 'bottoms', sizeRun: ['XL'] };
  assert.equal(evaluateGarmentFit({ ...m, chestInches: 40, waistInches: 33 }, jeans).isMatch, true);
  assert.equal(evaluateGarmentFit(m, { ...hoodie, inStock: false }).isMatch, false);
  const r = rangeForSizeRun(['S', 'M']);
  assert.ok(r.chestMin < r.chestMax && r.waistMin < r.waistMax);
  assert.equal(isSizeLabel('M'), true);
  assert.equal(isSizeLabel('huge'), false);
  assert.ok(discoverMarketGarments.filter((g) => g.unisex && g.sizeRun?.length).length >= 3);
});
