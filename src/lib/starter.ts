import type { Garment } from '../types/schema';

export type Interest = 'dresses' | 'tops' | 'bottoms' | 'outerwear' | 'shoes';

/**
 * A small "sample closet" so a new person sees outfits and try-on straight away, before they have
 * photographed any real clothes. Sample pieces are stock photos, flagged `demo`, never count toward
 * the wardrobe limit, and can be cleared in one tap.
 */
export function starterCloset(
  catalogue: Garment[],
  interests: Interest[],
  gender: 'women' | 'men',
  owner: { userId: string; name: string; city: string; chest: number; waist: number; hips: number },
  perCategory = 2,
  max = 8
): Garment[] {
  const want = new Set<Interest>(interests.filter((i) => !(gender === 'men' && i === 'dresses')));
  // A look needs a top and bottom (or a dress): always include what makes a complete outfit.
  if (want.has('tops') && !want.has('bottoms')) want.add('bottoms');
  if (want.has('bottoms') && !want.has('tops')) want.add('tops');
  const out: Garment[] = [];
  const seen = new Set<string>();
  const counts: Record<string, number> = {};
  for (const g of catalogue) {
    if (out.length >= max) break;
    if (!want.has(g.category as Interest) || g.inStock === false) continue;
    if (/_bad_|out of stock/i.test(`${g.id} ${g.title}`)) continue;
    if (seen.has(g.id) || (counts[g.category] || 0) >= perCategory) continue;
    seen.add(g.id);
    counts[g.category] = (counts[g.category] || 0) + 1;
    out.push({
      ...g,
      id: `demo_${g.id}`,
      sellerId: owner.userId,
      sellerName: `${owner.name} (Sample closet)`,
      sellerBoutiqueType: 'personal_closet',
      sellerLocation: { city: owner.city, distanceMiles: 0 },
      price: 0,
      originalRetailPrice: 0,
      measurements: {
        chestMin: owner.chest - 2, chestMax: owner.chest + 2,
        waistMin: owner.waist - 2, waistMax: owner.waist + 2,
        hipsMin: owner.hips - 2, hipsMax: owner.hips + 2,
        labelSize: 'Sample',
      },
      photoKind: 'model',
      isOwnedByUser: true,
      demo: true,
      resaleStatus: 'not_listed',
    } as Garment);
  }
  return out;
}
