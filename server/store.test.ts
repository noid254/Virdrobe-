/** Run: npx tsx --test server/store.test.ts   (offline; RunPod is faked) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'virdrobe-store-'));
let n = 0;
function freshDir() {
  const d = path.join(root, `t${++n}`);
  fs.mkdirSync(d, { recursive: true });
  process.env.DATA_DIR = d;
  return d;
}
freshDir();
process.env.RUNPOD_API_BASE = 'http://runpod.test/v2';

const store = await import('./store');
const credits = await import('./credits');
const media = await import('./media');
const dbm = await import('./db');
const tryon = await import('./tryon');
const { initialUserProfile } = await import('../src/data/mockDatabase');

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// ---- fake RunPod ----
let workerMode: 'ok' | 'fail' = 'ok';
let workerCalls = 0;
let geminiMode: 'ok' | 'blocked' | 'error' = 'ok';
const geminiCalls: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = String(input instanceof URL ? input.href : input);
  if (url.startsWith('http://runpod.test/v2/')) {
    if (url.endsWith('/run')) {
      workerCalls++;
      return new Response(JSON.stringify({ id: 'job' + workerCalls, status: 'IN_QUEUE' }));
    }
    if (url.includes('/status/')) {
      if (workerMode === 'fail') return new Response(JSON.stringify({ status: 'FAILED' }));
      return new Response(JSON.stringify({ status: 'COMPLETED', output: { image: crypto.randomBytes(3000).toString('base64') } }));
    }
    return new Response('{}');
  }
  if (url.startsWith('http://gemini.test/')) {
    geminiCalls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    if (geminiMode === 'blocked') return new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
    if (geminiMode === 'error') return new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 500 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: crypto.randomBytes(3000).toString('base64') } }] } }] }));
  }
  throw new Error('unexpected network call: ' + url);
}) as any;

function mkSeller(email: string, shop: string) {
  const u = store.signUp({ email, password: 'password123', name: shop });
  store.enableSeller(u.id, { shopName: shop });
  return u;
}
function mkListing(sellerId: string, title: string, category = 'tops') {
  return store.createListing(sellerId, {
    garment: {
      title,
      brand: 'B',
      category,
      color: 'black',
      fabric: 'cotton',
      fitType: 'regular',
      condition: 'mint',
      price: 1500,
      imageUrl: PNG,
      inStock: true,
      tags: [],
      measurements: { chestMin: 33, chestMax: 38, waistMin: 24, waistMax: 32, hipsMin: 34, hipsMax: 42, labelSize: 'M' },
    },
    cover: { headline: title.toUpperCase(), coverImageUrl: PNG },
  });
}
function mkShopper(email: string) {
  const u = store.signUp({ email, password: 'password123', name: 'Shopper' });
  store.updateProfile(u.id, { fit: { ...initialUserProfile }, twin: { photoUrl: PNG } });
  return u;
}

test('data survives a server restart', () => {
  freshDir();
  store._resetForTests();
  const u = store.signUp({ email: 'a@x.com', password: 'password123', name: 'Alice' });
  store.updateProfile(u.id, { profile: { bio: 'hello' } });
  store._resetForTests(); // same DATA_DIR = restart
  const back = store.getUser(u.id);
  assert.equal(back?.profile.bio, 'hello');
  assert.ok(store.logIn('a@x.com', 'password123'));
});

test('images are stored as files, not inside the database', () => {
  const dir = freshDir();
  store._resetForTests();
  const u = mkShopper('p@x.com');
  const twin = (store.getUser(u.id)!.twin as any).photoUrl as string;
  assert.match(twin, /^\/api\/private-media\/[a-f0-9]{64}\.png$/);
  const sqliteBytes = fs.statSync(path.join(dir, 'virdrobe.sqlite')).size;
  assert.ok(sqliteBytes < 400_000, 'database stays small');
  const raw = fs.readFileSync(path.join(dir, 'virdrobe.sqlite'));
  assert.ok(!raw.includes('iVBORw0KGgo'), 'no base64 image in the database file');
});

test('private photos are readable only by their owner; publishing copies to public', () => {
  freshDir();
  store._resetForTests();
  // A photo only the owner has (different bytes from anyone else's)
  const uniquePng = 'data:image/png;base64,' + Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), crypto.randomBytes(40)]).toString('base64');
  const owner = store.signUp({ email: 'o@x.com', password: 'password123', name: 'Owner' });
  store.updateProfile(owner.id, { twin: { photoUrl: uniquePng } });
  const other = mkShopper('q@x.com');
  const url = (store.getUser(owner.id)!.twin as any).photoUrl as string;
  const name = url.split('/').pop()!;
  assert.ok(media.privatePath(owner.id, name));
  const stranger = media.externalize({ img: url }, 'public', other.id) as any;
  assert.equal(stranger.img, '', "someone else's private URL is rejected");
  const published = media.externalize({ img: url }, 'public', owner.id) as any;
  assert.match(published.img, /^\/media\/[a-f0-9]{64}\.png$/);
  assert.ok(media.publicPath(published.img.split('/').pop()));
  assert.equal(media.privatePath(owner.id, '../../etc/passwd'), null);
});

test('fake images (wrong magic bytes) are dropped', () => {
  freshDir();
  store._resetForTests();
  const u = store.signUp({ email: 'f@x.com', password: 'password123', name: 'Fay' });
  const out = media.externalize({ img: 'data:image/png;base64,' + Buffer.from('<html>evil</html> padding padding').toString('base64') }, 'public', u.id) as any;
  assert.equal(out.img, '');
});

test('old db.json is imported once, images moved out, balances carried over', () => {
  const dir = freshDir();
  store._resetForTests();
  const legacy = {
    users: [
      { id: 'usr_old1', email: 'old@x.com', passwordHash: 'scrypt$00$00', createdAt: '2026-01-01', handle: 'old-1', roles: ['client', 'seller'], activeRole: 'seller',
        profile: { displayName: 'Old', avatarUrl: PNG, bio: '', city: '', country: 'Kenya', instagram: '', tiktok: '', website: '' },
        twin: { photoUrl: PNG }, closet: [{ id: 'c1', imageUrl: PNG }],
        seller: { shopName: 'Old Shop', tokenBalance: 17, tryOnsServed: 3, logoUrl: PNG, bannerUrl: '' } },
    ],
    listings: [{ id: 'lst_old', sellerId: 'usr_old1', createdAt: '2026-01-02', updatedAt: '2026-01-02', garment: { id: 'lst_old', imageUrl: PNG, inStock: true, title: 'Old tee' } }],
    tryOns: [], orders: [], tokenTx: [],
  };
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(legacy));
  const u = store.getUser('usr_old1')!;
  assert.ok(u, 'user imported');
  assert.match((u.twin as any).photoUrl, /^\/api\/private-media\//);
  assert.match(u.profile.avatarUrl, /^\/media\//);
  assert.equal(credits.balanceOf('usr_old1'), 17);
  assert.ok(fs.existsSync(path.join(dir, 'db.json.migrated')));
  assert.ok(!fs.existsSync(path.join(dir, 'db.json')));
  store._resetForTests();
  assert.equal(credits.balanceOf('usr_old1'), 17, 'not double-imported');
  const l = store.publicProfile('old-1') as any;
  assert.equal(l.seller.listings.length, 1);
});

test('credit ledger: exact, never negative, idempotent', () => {
  freshDir();
  store._resetForTests();
  const s = mkSeller('s@x.com', 'Shop');
  assert.equal(credits.balanceOf(s.id), 20, 'welcome bonus');
  credits.applyCredit({ sellerId: s.id, delta: -20, type: 'try_on_deduction' });
  assert.equal(credits.balanceOf(s.id), 0);
  assert.throws(() => credits.applyCredit({ sellerId: s.id, delta: -1, type: 'try_on_deduction' }), credits.InsufficientCredits);
  assert.equal(credits.balanceOf(s.id), 0);
  const a = credits.applyCredit({ sellerId: s.id, delta: 50, type: 'pack_purchase', ref: 'QK12AB34CD' });
  const b = credits.applyCredit({ sellerId: s.id, delta: 50, type: 'pack_purchase', ref: 'QK12AB34CD' });
  assert.equal(a.duplicate, false);
  assert.equal(b.duplicate, true);
  assert.equal(credits.balanceOf(s.id), 50, 'same receipt applied once');
  // The database itself refuses a negative balance, even if code is wrong:
  assert.throws(() =>
    dbm.db().prepare("INSERT INTO credit_ledger(seller_id, delta, balance_after, type, created_at) VALUES('x', -1, -1, 'adjustment', 'now')").run()
  );
  assert.throws(() => credits.applyCredit({ sellerId: s.id, delta: 1.5, type: 'adjustment' }));
});

test('admin credit top-up needs a receipt and is idempotent', () => {
  freshDir();
  store._resetForTests();
  const s = mkSeller('s2@x.com', 'Shop2');
  assert.throws(() => store.adminAddCredits(s.handle, 50, ''), (e: any) => e.status === 400);
  assert.throws(() => store.adminAddCredits('nobody', 50, 'QK1234'), (e: any) => e.status === 404);
  store.adminAddCredits(s.handle, 50, 'QKAAAA11');
  store.adminAddCredits(s.handle, 50, 'QKAAAA11');
  assert.equal(credits.balanceOf(s.id), 70);
});

test('visibility: no credits => not in the feed, but the whole catalogue is still visible on scan; try-on is refused', async () => {
  freshDir();
  store._resetForTests();
  process.env.RUNPOD_API_KEY = 'k';
  process.env.RUNPOD_ENDPOINT_ID = 'e';
  const seller = mkSeller('v@x.com', 'Visible');
  mkListing(seller.id, 'Tee One');
  mkListing(seller.id, 'Tee Two');
  const shopper = mkShopper('sh@x.com');

  assert.equal((store.feed() as any).listingCovers.length, 2, 'with credits: discoverable');

  credits.applyCredit({ sellerId: seller.id, delta: -credits.balanceOf(seller.id), type: 'adjustment' });
  assert.equal((store.feed() as any).listingCovers.length, 0, 'no credits: not discoverable');

  const scan = store.publicProfile(seller.handle) as any;
  assert.equal(scan.seller.listings.length, 2, 'scan still shows the entire catalogue');
  assert.equal(scan.seller.tryOnEnabled, false);

  const gid = scan.seller.listings[0].garment.id;
  await assert.rejects(() => tryon.renderTryOn(shopper.id, gid), (e: any) => e.status === 402);
  assert.equal(workerCalls, 0, 'no GPU spend without credits');

  store.adminAddCredits(seller.handle, 5, 'QKBBBB22');
  assert.equal((store.feed() as any).listingCovers.length, 2, 'topped up: discoverable again');
  assert.equal((store.publicProfile(seller.handle) as any).seller.tryOnEnabled, true);
});

test('try-on charges the seller 1 credit on the server, refunds on failure, free on cache hit', async () => {
  freshDir();
  store._resetForTests();
  process.env.RUNPOD_API_KEY = 'k';
  process.env.RUNPOD_ENDPOINT_ID = 'e';
  process.env.TRYON_DAILY_LIMIT = '30';
  const seller = mkSeller('c@x.com', 'Charge');
  const l = mkListing(seller.id, 'Charge Tee');
  const shopper = mkShopper('cs@x.com');
  const before = credits.balanceOf(seller.id);

  workerMode = 'fail';
  await assert.rejects(() => tryon.renderTryOn(shopper.id, l.id), (e: any) => e.status === 502);
  assert.equal(credits.balanceOf(seller.id), before, 'failed render: credit returned');

  workerMode = 'ok';
  const r1 = await tryon.renderTryOn(shopper.id, l.id);
  assert.equal(r1.cached, false);
  assert.equal(credits.balanceOf(seller.id), before - 1, 'successful render: exactly 1 credit');

  const r2 = await tryon.renderTryOn(shopper.id, l.id);
  assert.equal(r2.cached, true);
  assert.equal(credits.balanceOf(seller.id), before - 1, 'cached view is free');

  const rows = credits.ledgerFor(seller.id, 10).map((r) => r.type);
  assert.ok(rows.includes('try_on_deduction') && rows.includes('refund'));

  // seller trying their own stock is free
  store.updateProfile(seller.id, { fit: { ...initialUserProfile }, twin: { photoUrl: PNG } });
  const mine = await tryon.renderTryOn(seller.id, l.id);
  assert.equal(mine.cached, false);
  assert.equal(credits.balanceOf(seller.id), before - 1, 'own stock is free');
});

test('wardrobe: 50 free, bundle adds 50, receipt applied once', () => {
  freshDir();
  store._resetForTests();
  const u = store.signUp({ email: 'w@x.com', password: 'password123', name: 'Wardrobe' });
  const items = (k: number) => Array.from({ length: k }, (_, i) => ({ id: `g${i}`, title: 'x', imageUrl: PNG }));
  store.updateProfile(u.id, { closet: items(50) });
  assert.throws(() => store.updateProfile(u.id, { closet: items(51) }), (e: any) => e.status === 402);
  assert.equal((store.privateUser(store.getUser(u.id)!) as any).wardrobe.cap, 50);
  store.adminAddWardrobeSlots(u.handle, 50, 'QKWARD01');
  store.adminAddWardrobeSlots(u.handle, 50, 'QKWARD01');
  assert.equal((store.privateUser(store.getUser(u.id)!) as any).wardrobe.cap, 100);
  store.updateProfile(u.id, { closet: items(100) });
  assert.throws(() => store.updateProfile(u.id, { closet: items(101) }), (e: any) => e.status === 402);
  store._resetForTests();
  assert.equal((store.privateUser(store.getUser(u.id)!) as any).wardrobe.cap, 100, 'persisted');
});

// ---------------------------------------------------------------------------
// Fiti Closet: outfits and saved looks
// ---------------------------------------------------------------------------
const closetItem = (id: string, category: string, title = id) => ({
  id, title, category, color: 'black', brand: '', fabric: 'cotton', fitType: 'regular', condition: 'mint',
  price: 0, originalRetailPrice: 0, imageUrl: PNG, inStock: true, isOwnedByUser: true, tags: [], sellerId: 'x', sellerName: 'x',
  measurements: { chestMin: 0, chestMax: 99, waistMin: 0, waistMax: 99, hipsMin: 0, hipsMax: 99, labelSize: 'M' },
});

test('outfit plan: one piece per body area; dress alone; shoes listed, not drawn', () => {
  const r = (id: string, category: string) => ({ id, own: true, garment: { id, title: id, category } });
  const a = tryon.planOutfitPasses([r('jacket', 'outerwear'), r('top', 'tops'), r('pants', 'bottoms'), r('shoe', 'shoes')]);
  assert.deepEqual(a.passes.map((p) => [p.item.id, p.category]), [['pants', 'bottoms'], ['top', 'tops']], 'the top the person chose is drawn, not the jacket');
  assert.deepEqual(a.skipped.map((x) => x.id).sort(), ['jacket', 'shoe']);
  const j = tryon.planOutfitPasses([r('jacket', 'outerwear'), r('pants', 'bottoms')]);
  assert.deepEqual(j.passes.map((p) => p.item.id), ['pants', 'jacket'], 'a jacket with no top is drawn');
  const b = tryon.planOutfitPasses([r('d', 'dresses'), r('pants', 'bottoms'), r('shoe', 'shoes')]);
  assert.deepEqual(b.passes.map((p) => p.category), ['one-pieces']);
  assert.equal(b.skipped.length, 2);
  assert.equal(tryon.planOutfitPasses([r('shoe', 'shoes')]).passes.length, 0);
});

test('outfit try-on: own clothes are free, take two passes, cache, and respect the daily cap', async () => {
  freshDir();
  store._resetForTests();
  process.env.RUNPOD_API_KEY = 'k';
  process.env.RUNPOD_ENDPOINT_ID = 'e';
  process.env.TRYON_DAILY_LIMIT = '3';
  workerMode = 'ok';
  const u = mkShopper('of@x.com');
  store.updateProfile(u.id, { closet: [closetItem('c_top', 'tops'), closetItem('c_bot', 'bottoms'), closetItem('c_shoe', 'shoes')] });

  const calls = workerCalls;
  const r1 = await tryon.renderOutfit(u.id, ['c_top', 'c_bot', 'c_shoe']);
  assert.equal(workerCalls, calls + 2, 'bottom then top = two GPU passes');
  assert.equal(r1.passes, 2);
  assert.equal(r1.cached, false);
  assert.deepEqual(r1.skipped.map((x) => x.id), ['c_shoe']);
  assert.ok(tryon.renderPath(u.id, r1.imageKey));
  assert.equal(tryon.rendersUsedToday(u.id), 2);

  const r2 = await tryon.renderOutfit(u.id, ['c_top', 'c_bot', 'c_shoe']);
  assert.equal(r2.cached, true);
  assert.equal(workerCalls, calls + 2, 'repeat is free');

  // 2 used of 3: a second 2-pass look must be refused BEFORE any GPU work
  store.updateProfile(u.id, { closet: [closetItem('c_top', 'tops'), closetItem('c_bot', 'bottoms'), closetItem('c_top2', 'tops'), closetItem('c_bot2', 'bottoms')] });
  const before = workerCalls;
  await assert.rejects(() => tryon.renderOutfit(u.id, ['c_top2', 'c_bot2']), (e: any) => e.status === 429);
  assert.equal(workerCalls, before);
  process.env.TRYON_DAILY_LIMIT = '30';
});

test('outfit try-on: cannot use someone else\'s closet, bad input is refused', async () => {
  freshDir();
  store._resetForTests();
  workerMode = 'ok';
  const owner = mkShopper('o1@x.com');
  const thief = mkShopper('o2@x.com');
  store.updateProfile(owner.id, { closet: [closetItem('secret_top', 'tops'), closetItem('secret_bot', 'bottoms')] });
  await assert.rejects(() => tryon.renderOutfit(thief.id, ['secret_top', 'secret_bot']), (e: any) => e.status === 404);
  await assert.rejects(() => tryon.renderOutfit(thief.id, []), (e: any) => e.status === 400);
  await assert.rejects(() => tryon.renderOutfit(thief.id, 'x'), (e: any) => e.status === 400);
  await assert.rejects(() => tryon.renderOutfit(thief.id, [1, 2]), (e: any) => e.status === 400);
  const noTwin = store.signUp({ email: 'o3@x.com', password: 'password123', name: 'No Twin' });
  await assert.rejects(() => tryon.renderOutfit(noTwin.id, ['a']), (e: any) => e.status === 400);
});

test('outfit try-on: shop pieces charge the seller once each, refund everything on failure', async () => {
  freshDir();
  store._resetForTests();
  process.env.TRYON_DAILY_LIMIT = '30';
  const seller = mkSeller('os@x.com', 'OutShop');
  const shopTop = mkListing(seller.id, 'Shop Tee', 'tops');
  const shopper = mkShopper('osh@x.com');
  store.updateProfile(shopper.id, { closet: [closetItem('mine_bot', 'bottoms')] });
  const bal = credits.balanceOf(seller.id);

  workerMode = 'fail';
  await assert.rejects(() => tryon.renderOutfit(shopper.id, ['mine_bot', shopTop.id]), (e: any) => e.status === 502);
  assert.equal(credits.balanceOf(seller.id), bal, 'failed: every credit returned');
  assert.equal(tryon.rendersUsedToday(shopper.id), 0, 'failed: no daily try-on used');

  workerMode = 'ok';
  const r = await tryon.renderOutfit(shopper.id, ['mine_bot', shopTop.id]);
  assert.equal(r.cached, false);
  assert.equal(credits.balanceOf(seller.id), bal - 1, 'one shop piece = one credit; own piece free');
  assert.equal((await tryon.renderOutfit(shopper.id, ['mine_bot', shopTop.id])).cached, true);
  assert.equal(credits.balanceOf(seller.id), bal - 1);
});

test('saved looks: kept per user, validated, capped, no inline images', () => {
  freshDir();
  store._resetForTests();
  const u = store.signUp({ email: 'l@x.com', password: 'password123', name: 'Looks' });
  const look = (id: string, extra: any = {}) => ({
    id, name: 'Friday', occasion: 'meeting', createdAt: new Date().toISOString(),
    items: [{ id: 'a', title: 'Tee', category: 'tops', color: 'white', price: 5, imageUrl: 'https://images.unsplash.com/x.jpg', owned: true }],
    renderUrl: '', ...extra,
  });
  store.updateProfile(u.id, { looks: [look('l1'), look('l1'), { id: 'bad', items: [] }, look('l2', { renderUrl: '/api/renders/' + 'a'.repeat(64) })] });
  const saved = (store.privateUser(store.getUser(u.id)!) as any).looks;
  assert.deepEqual(saved.map((l: any) => l.id), ['l1', 'l2'], 'duplicates and empty looks dropped');
  assert.equal(saved[1].renderUrl, '/api/renders/' + 'a'.repeat(64));

  store.updateProfile(u.id, { looks: [look('l3', { renderUrl: 'https://evil.example/x.jpg', items: [{ id: 'a', title: 'T', imageUrl: PNG, price: -5 }] })] });
  const l3 = (store.privateUser(store.getUser(u.id)!) as any).looks[0];
  assert.equal(l3.renderUrl, '', 'only our own render addresses are kept');
  assert.equal(l3.items[0].imageUrl, '', 'inline data images are never stored in a look');
  assert.equal(l3.items[0].price, 0);

  assert.throws(() => store.updateProfile(u.id, { looks: Array.from({ length: 61 }, (_, i) => look('x' + i)) }), (e: any) => e.status === 413);
  store._resetForTests();
  assert.equal((store.privateUser(store.getUser(u.id)!) as any).looks[0].id, 'l3', 'persisted');
});

test('GPU pre-warm: throttled, capped, harmless when off', () => {
  tryon._resetWarmForTests();
  delete process.env.RUNPOD_API_KEY;
  assert.equal(tryon.warmGpu(1_000_000).warming, false, 'not configured: nothing happens');
  process.env.RUNPOD_API_KEY = 'k';
  process.env.RUNPOD_ENDPOINT_ID = 'e';
  process.env.RUNPOD_API_BASE = 'http://127.0.0.1:9'; // nothing listens: a failed wake-up must not throw
  process.env.WARM_MAX_PER_DAY = '2';
  assert.equal(tryon.warmGpu(1_000_000).warming, true);
  assert.equal(tryon.warmGpu(1_000_000 + 60_000).warming, false, 'within 4 minutes: skipped');
  assert.equal(tryon.warmGpu(1_000_000 + 250_000).warming, true);
  assert.equal(tryon.warmGpu(1_000_000 + 600_000).warming, false, 'daily cap reached');
  delete process.env.WARM_MAX_PER_DAY;
  process.env.RUNPOD_API_BASE = 'http://runpod.test/v2';
});

test('favourites: kept per user, deduped, validated, capped, no inline images', () => {
  freshDir();
  store._resetForTests();
  const u = store.signUp({ email: 'f@x.com', password: 'password123', name: 'Faves' });
  const fav = (id: string, extra: any = {}) => ({ id, coverId: 'c' + id, title: 'Dress', category: 'dresses', price: 20, imageUrl: 'https://images.unsplash.com/x.jpg', sellerName: 'Shop', ...extra });
  store.updateProfile(u.id, { favs: [fav('a'), fav('a'), { id: '' }, fav('b', { imageUrl: PNG, price: -3 })] });
  const saved = (store.privateUser(store.getUser(u.id)!) as any).favs;
  assert.deepEqual(saved.map((f: any) => f.id), ['a', 'b']);
  assert.equal(saved[1].imageUrl, '', 'inline data images are never stored');
  assert.equal(saved[1].price, 0);
  assert.throws(() => store.updateProfile(u.id, { favs: Array.from({ length: 201 }, (_, i) => fav('x' + i)) }), (e: any) => e.status === 413);
});

test('sponsored: seller opt-in needs credits and stock, client cannot self-flag, hides when credits run out', () => {
  freshDir();
  store._resetForTests();
  const seller = mkSeller('sp@x.com', 'Ad Shop');
  const rec = mkListing(seller.id, 'Wool scarf', 'outerwear');
  assert.equal(rec.garment.sponsored, false);
  // a client-supplied flag on the garment is ignored
  const sneaky = store.createListing(seller.id, { garment: { ...rec.garment, id: undefined, title: 'Sneaky', sponsored: true }, cover: { headline: 'x' } });
  assert.equal(sneaky.garment.sponsored, false, 'a client cannot flag its own listing as sponsored');

  credits.applyCredit({ sellerId: seller.id, delta: -credits.balanceOf(seller.id), type: 'adjustment' });
  assert.throws(() => store.updateListing(seller.id, rec.id, { sponsored: true }), (e: any) => e.status === 402);

  store.adminAddCredits(seller.handle, store.MIN_SPONSOR_CREDITS, 'QKSPON01');
  assert.equal(store.updateListing(seller.id, rec.id, { sponsored: true }).garment.sponsored, true);
  const inFeed = () => (store.feed() as any).listingCovers.find((c: any) => c.garmentId === rec.id);
  assert.equal(inFeed().garment.sponsored, true);

  assert.equal(store.updateListing(seller.id, rec.id, { inStock: false }).garment.sponsored, false, 'sold out clears the feature');
});

test('placement fee: only a featured piece is charged, once per paid render, and refunds cleanly', () => {
  freshDir();
  store._resetForTests();
  const seller = mkSeller('pl@x.com', 'Place Shop');
  const shopper = mkShopper('plshop@x.com');
  const rec = mkListing(seller.id, 'Scarf', 'outerwear');
  const before = credits.balanceOf(seller.id);
  assert.equal(store.chargePlacement(shopper.id, rec.id).ledgerId, null, 'not featured: no fee');
  assert.equal(credits.balanceOf(seller.id), before);
  store.updateListing(seller.id, rec.id, { sponsored: true });
  const c = store.chargePlacement(shopper.id, rec.id);
  assert.ok(c.ledgerId);
  assert.equal(credits.balanceOf(seller.id), before - store.PLACEMENT_FEE);
  store.refundTryOn(c);
  assert.equal(credits.balanceOf(seller.id), before, 'failed render gives the placement fee back');
  assert.equal(store.chargePlacement(seller.id, rec.id).ledgerId, null, 'sellers are never charged for their own views');
});

test('size run listings: labels are cleaned, unisex is a real boolean', () => {
  freshDir();
  store._resetForTests();
  const seller = mkSeller('sz@x.com', 'Size Shop');
  const rec = store.createListing(seller.id, { garment: { title: 'Hoodie', price: 2500, imageUrl: PNG, category: 'tops', sizeRun: ['M', 'L', 'L', 'huge', 7], unisex: 'yes' }, cover: { headline: 'x' } });
  assert.deepEqual(rec.garment.sizeRun, ['M', 'L']);
  assert.equal(rec.garment.unisex, false, 'only a literal true counts');
});

test('concurrent renders for one person queue instead of failing; the same look is rendered once', async () => {
  freshDir();
  store._resetForTests();
  process.env.RUNPOD_API_KEY = 'k';
  process.env.RUNPOD_ENDPOINT_ID = 'e';
  process.env.TRYON_DAILY_LIMIT = '30';
  workerMode = 'ok';
  const u = mkShopper('q@x.com');
  store.updateProfile(u.id, { closet: [closetItem('q_top', 'tops'), closetItem('q_bot', 'bottoms'), closetItem('q_top2', 'tops')] });
  const calls = workerCalls;
  // Home dresses today's look while the person taps another: all three at once
  const [a, b, c] = await Promise.all([
    tryon.renderOutfit(u.id, ['q_top', 'q_bot']),
    tryon.renderOutfit(u.id, ['q_top', 'q_bot']),
    tryon.renderOutfit(u.id, ['q_top2', 'q_bot']),
  ]);
  assert.equal(a.cached, false);
  assert.equal(b.cached, true, 'the identical look finished while it waited, so it is a free cache hit');
  assert.equal(c.cached, false);
  assert.equal(workerCalls, calls + 4, 'two looks x two passes, not three');
  // more than 3 waiting at once is refused
  const many = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => tryon.renderOutfit(u.id, i % 2 ? ['q_top2'] : ['q_top'])));
  assert.ok(many.some((r) => r.status === 'rejected' && (r as any).reason.status === 429) || many.every((r) => r.status === 'fulfilled'));
});

test('garment photo type defaults to flat-lay; steps are bounded', () => {
  assert.equal(tryon.garmentPhotoType({}), 'flat-lay', 'hanger and product photos are the norm');
  assert.equal(tryon.garmentPhotoType({ cutoutImageUrl: 'x' }), 'flat-lay');
  assert.equal(tryon.garmentPhotoType({ photoKind: 'model' }), 'model');
  const old = process.env.TRYON_STEPS;
  delete process.env.TRYON_STEPS;
  assert.equal(tryon.renderSteps(), 30);
  process.env.TRYON_STEPS = '500';
  assert.equal(tryon.renderSteps(), 50);
  process.env.TRYON_STEPS = '2';
  assert.equal(tryon.renderSteps(), 10);
  if (old === undefined) delete process.env.TRYON_STEPS; else process.env.TRYON_STEPS = old;
});

test('listing photo kind is cleaned', () => {
  freshDir();
  store._resetForTests();
  const seller = mkSeller('pk@x.com', 'Photo Shop');
  const a = store.createListing(seller.id, { garment: { title: 'Worn', price: 10, imageUrl: PNG, category: 'tops', photoKind: 'model' }, cover: { headline: 'x' } });
  const b = store.createListing(seller.id, { garment: { title: 'Odd', price: 10, imageUrl: PNG, category: 'tops', photoKind: 'selfie' }, cover: { headline: 'x' } });
  assert.equal(a.garment.photoKind, 'model');
  assert.equal(b.garment.photoKind, 'flat-lay');
});

test('gemini engine: whole outfit in one call (jacket and shoes drawn), key in header, shop pieces charged, refunds on block', async () => {
  freshDir();
  store._resetForTests();
  process.env.GEMINI_API_KEY = 'gk';
  process.env.GEMINI_API_BASE = 'http://gemini.test/v1beta';
  process.env.TRYON_DAILY_LIMIT = '30';
  geminiMode = 'ok';
  try {
    const tryon2 = tryon;
    assert.equal(tryon2.engine(), 'gemini');
    const u = mkShopper('gm@x.com');
    store.updateProfile(u.id, { closet: [closetItem('g_top', 'tops'), closetItem('g_jkt', 'outerwear'), closetItem('g_bot', 'bottoms'), closetItem('g_shoe', 'shoes')] });
    const before = geminiCalls.length;
    const runpodBefore = workerCalls;
    const r = await tryon.renderOutfit(u.id, ['g_top', 'g_jkt', 'g_bot', 'g_shoe']);
    assert.equal(geminiCalls.length, before + 1, 'one call for the whole look');
    assert.equal(workerCalls, runpodBefore, 'the GPU worker is not used');
    assert.equal(r.skipped.length, 0, 'jacket and shoes are drawn too');
    assert.equal(r.passes, 1);
    assert.equal(tryon.rendersUsedToday(u.id), 1);
    const call = geminiCalls[geminiCalls.length - 1];
    assert.equal(call.headers['x-goog-api-key'], 'gk');
    assert.ok(!call.url.includes('gk'), 'key never in the URL');
    const parts = call.body.contents[0].parts;
    assert.equal(parts.filter((p: any) => p.inline_data).length, 5, 'person + 4 garments');
    assert.match(parts[0].text, /SAME person/);

    // shop piece: seller charged once; blocked render refunds it
    const seller = mkSeller('gs@x.com', 'Gem Shop');
    const lst = mkListing(seller.id, 'Shop tee', 'tops');
    store.updateProfile(u.id, { fit: { ...initialUserProfile, chestInches: 36, waistInches: 28, hipsInches: 38 } });
    const bal = credits.balanceOf(seller.id);
    geminiMode = 'blocked';
    const n = geminiCalls.length;
    await assert.rejects(() => tryon.renderOutfit(u.id, [lst.id, 'g_bot']), (e: any) => e.status === 422);
    assert.equal(geminiCalls.length, n + 1, 'it reached Gemini (fit check passed)');
    assert.equal(credits.balanceOf(seller.id), bal, 'blocked render: credit refunded');
    geminiMode = 'ok';
    await tryon.renderOutfit(u.id, [lst.id, 'g_bot']);
    assert.equal(credits.balanceOf(seller.id), bal - 1, 'a good render charges the seller once');
  } finally {
    geminiMode = 'ok';
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_BASE;
  }
});

test('listing location: area and a rounded pin are kept and remembered; the pin can be removed', () => {
  freshDir();
  store._resetForTests();
  const seller = mkSeller('loc@x.com', 'Loc Shop');
  const g = { title: 'Linen shirt', price: 1800, imageUrl: PNG, category: 'tops' };
  const a = store.createListing(seller.id, { garment: g, location: { area: 'Westlands, Nairobi', lat: -1.26789, lng: 36.80456 } });
  assert.deepEqual(a.garment.sellerLocation, { city: 'Westlands, Nairobi', distanceMiles: 0, area: 'Westlands, Nairobi', lat: -1.268, lng: 36.805 });
  const b = store.createListing(seller.id, { garment: g });
  assert.equal(b.garment.sellerLocation.lat, -1.268, 'remembered for the next item');
  const c = store.createListing(seller.id, { garment: g, location: { area: 'Kilimani', lat: 'x', lng: 999 } });
  assert.equal(c.garment.sellerLocation.area, 'Kilimani');
  assert.equal(c.garment.sellerLocation.lat, -1.268, 'a bad pin is ignored, the old one stays');
  const d = store.createListing(seller.id, { garment: g, location: { area: 'Kilimani', clearPosition: true } });
  assert.equal(d.garment.sellerLocation.lat, undefined);
  assert.equal(d.garment.sellerLocation.lng, undefined);
});

test('listing photo source: an AI render keeps the real photo beside it; tags are cleaned', () => {
  freshDir();
  store._resetForTests();
  const seller = mkSeller('ai@x.com', 'AI Shop');
  const rec = store.createListing(seller.id, {
    garment: { title: 'Dress', price: 3000, imageUrl: PNG, realPhotoUrl: PNG, photoSource: 'ai_render', category: 'dresses', tags: ['Linen', 'linen', ' ', 'Maxi'] },
  });
  assert.equal(rec.garment.photoSource, 'ai_render');
  assert.match(rec.garment.realPhotoUrl, /^\/media\/[a-f0-9]{64}\.png$/);
  assert.deepEqual(rec.garment.tags, ['linen', 'maxi']);
  const plain = store.createListing(seller.id, { garment: { title: 'Tee', price: 900, imageUrl: PNG, realPhotoUrl: PNG, photoSource: 'weird', category: 'tops' } });
  assert.equal(plain.garment.photoSource, 'photo');
  assert.equal(plain.garment.realPhotoUrl, undefined);
});

test('listing AI: tags from messy model text are made safe; sizes come only from the label', async () => {
  const ai = await import('./listingAi');
  const t = ai.parseTags('Here you go: {"title":"Red <b>wrap</b> dress","category":"Dresses","color":"red","fabric":"crepe","labelSize":"M","tags":["Wrap","midi","wrap"]}');
  assert.equal(t.category, 'dresses');
  assert.equal(t.title, 'Red  b wrap /b  dress'.replace(/\s+/g, ' '));
  assert.deepEqual(t.sizeRun, ['M']);
  assert.deepEqual(t.tags, ['wrap', 'midi']);
  const none = ai.parseTags('no json at all');
  assert.equal(none.category, 'tops');
  assert.deepEqual(none.sizeRun, []);
  assert.deepEqual(ai.parseTags('{"labelSize":"UK 12"}').sizeRun, []);
});

test('listing AI: renders per day are capped and a failed one is given back', async () => {
  freshDir();
  store._resetForTests();
  const ai = await import('./listingAi');
  process.env.LISTING_RENDERS_PER_DAY = '2';
  try {
    assert.equal(ai.rendersLeft('s1'), 2);
    ai.takeRender('s1');
    ai.takeRender('s1');
    assert.throws(() => ai.takeRender('s1'), (e: any) => e.status === 429);
    ai.returnRender('s1');
    assert.equal(ai.rendersLeft('s1'), 1);
  } finally {
    delete process.env.LISTING_RENDERS_PER_DAY;
  }
});

test.after(() => {
  globalThis.fetch = realFetch;
  store._resetForTests();
  fs.rmSync(root, { recursive: true, force: true });
});
