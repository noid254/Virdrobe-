/**
 * Add wardrobe slots after a shopper has paid KES 1,000 for a bundle of 50 (run on the server).
 *   npx tsx scripts/wardrobe.ts <handle> <slots> <receipt>      e.g. tsx scripts/wardrobe.ts claire-1a2b 50 QK12AB34CD
 * The receipt can only be used once.
 */
import 'dotenv/config';
import * as store from '../server/store';

const [handle, slotsRaw, receipt] = process.argv.slice(2);
if (!handle || !slotsRaw || !receipt) {
  console.error('Usage: tsx scripts/wardrobe.ts <handle> <slots> <receipt>');
  process.exit(1);
}
try {
  const r = store.adminAddWardrobeSlots(handle, Number(slotsRaw), receipt);
  console.log(r.duplicate ? `Already applied. Wardrobe cap: ${r.cap}` : `Done. Wardrobe cap is now ${r.cap}.`);
} catch (e: any) {
  console.error('Failed:', e.message);
  process.exit(1);
}
