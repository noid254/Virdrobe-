/**
 * Turn "I wear a M top and a L bottom" into the measurements the fit engine uses.
 * These are typical garment-size body measurements in inches: good enough to filter a feed,
 * and the person can fine-tune them later in Profile. Never presented as a tape measurement.
 */
export type SizeLabel = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
export const SIZES: SizeLabel[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
export type Gender = 'women' | 'men';

const CHEST: Record<Gender, Record<SizeLabel, number>> = {
  women: { XS: 32, S: 34, M: 36, L: 38, XL: 40, XXL: 43 },
  men: { XS: 34, S: 36, M: 38, L: 40, XL: 43, XXL: 46 },
};
const WAIST: Record<Gender, Record<SizeLabel, number>> = {
  women: { XS: 25, S: 27, M: 29, L: 31, XL: 33, XXL: 36 },
  men: { XS: 28, S: 30, M: 32, L: 34, XL: 37, XXL: 40 },
};
const HIPS: Record<Gender, Record<SizeLabel, number>> = {
  women: { XS: 35, S: 37, M: 39, L: 41, XL: 43, XXL: 46 },
  men: { XS: 35, S: 37, M: 39, L: 41, XL: 44, XXL: 47 },
};

export const cmToInches = (cm: number) => Math.round((cm / 2.54) * 2) / 2;

export interface SizeInput {
  gender: Gender;
  heightCm: number;
  topSize: SizeLabel;
  bottomSize: SizeLabel;
}

export function measurementsFromSizes(i: SizeInput) {
  const heightCm = Math.max(120, Math.min(220, Math.round(i.heightCm) || 165));
  const heightInches = cmToInches(heightCm);
  return {
    heightInches,
    chestInches: CHEST[i.gender][i.topSize],
    waistInches: WAIST[i.gender][i.bottomSize],
    hipsInches: HIPS[i.gender][i.bottomSize],
    inseamInches: Math.round(heightInches * 0.45),
  };
}

const nearest = (table: Record<SizeLabel, number>, inches: number): SizeLabel =>
  SIZES.reduce((best, k) => (Math.abs(table[k] - inches) < Math.abs(table[best] - inches) ? k : best), SIZES[0]);

const tableGender = (g: string): Gender => (g === 'men' ? 'men' : 'women');

/** The size label a person wears for a category, from their saved measurements. Shoes have their own size. */
export function profileSizeFor(profile: { gender?: string; chestInches: number; waistInches: number }, category: string): SizeLabel | null {
  const g = tableGender(profile.gender || 'women');
  if (category === 'bottoms') return nearest(WAIST[g], profile.waistInches);
  if (category === 'tops' || category === 'outerwear' || category === 'dresses') return nearest(CHEST[g], profile.chestInches);
  return null;
}

export const isSizeLabel = (x: unknown): x is SizeLabel => typeof x === 'string' && (SIZES as string[]).includes(x);

/** Body-measurement ranges (inches) covered by a size run, across both sizing tables (for listings sold in many sizes). */
export function rangeForSizeRun(run: SizeLabel[]) {
  const pick = (a: Record<Gender, Record<SizeLabel, number>>) => {
    const v = run.flatMap((k) => [a.women[k], a.men[k]]);
    return { min: Math.min(...v) - 1, max: Math.max(...v) + 1 };
  };
  const c = pick(CHEST), w = pick(WAIST), h = pick(HIPS);
  return { chestMin: c.min, chestMax: c.max, waistMin: w.min, waistMax: w.max, hipsMin: h.min, hipsMax: h.max };
}
