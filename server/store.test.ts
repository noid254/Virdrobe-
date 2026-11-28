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

test.after(() => {
  globalThis.fetch = realFetch;
  store._resetForTests();
  fs.rmSync(root, { recursive: true, force: true });
});
