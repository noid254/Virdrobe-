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
