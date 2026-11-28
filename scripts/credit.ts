/**
 * Add try-on credits to a seller after they have paid (run on the server).
 *   npx tsx scripts/credit.ts <seller-handle>                       -> show balance and last entries
 *   npx tsx scripts/credit.ts <seller-handle> <credits> <receipt>   -> add credits (1 credit = 1 try-on = KES 10)
 * The receipt (e.g. the M-Pesa code QK12AB34CD) can only be used ONCE per seller, so a double-run never double-credits.
 */
import 'dotenv/config';
import * as store from '../server/store';
import * as credits from '../server/credits';

const [handle, amountRaw, receipt, ...note] = process.argv.slice(2);
if (!handle) {
  console.error('Usage: tsx scripts/credit.ts <seller-handle> [<credits> <receipt> [note]]');
  process.exit(1);
}
const user = store.getUserByHandle(handle);
if (!user?.seller) {
  console.error(`No seller with handle "${handle}".`);
  process.exit(1);
}
if (amountRaw === undefined) {
  console.log(`${user.seller.shopName} (@${user.handle}): ${credits.balanceOf(user.id)} credits`);
  for (const r of credits.ledgerFor(user.id, 10)) console.log(`  ${r.createdAt}  ${String(r.amount).padStart(5)}  ${r.type}  ${r.description}`);
  process.exit(0);
}
try {
  const r = store.adminAddCredits(handle, Number(amountRaw), receipt || '', note.join(' '));
  console.log(r.duplicate ? `Already applied (receipt ${receipt}). Balance: ${r.balance}` : `Added ${amountRaw} credits. Balance: ${r.balance}`);
} catch (e: any) {
  console.error('Failed:', e.message);
  process.exit(1);
}
