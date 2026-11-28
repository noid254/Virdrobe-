/** Run: npx tsx --test server/tryon.test.ts   (no network needed: fetch is faked) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'virdrobe-test-'));
process.env.DATA_DIR = tmp;
process.env.RUNPOD_API_BASE = 'http://runpod.test/v2';

const store = await import('./store');
const tryon = await import('./tryon');
const { discoverMarketGarments, initialUserProfile, evaluateGarmentFit } = await import('../src/data/mockDatabase');

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let workerCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = String(input instanceof URL ? input.href : input);
  if (url.startsWith('http://runpod.test/v2/')) {
    assert.equal(init.headers.Authorization, 'Bearer test-key', 'API key must be sent server-side');
    if (url.endsWith('/run')) {
      workerCalls++;
      const body = JSON.parse(init.body);
      assert.ok(body.input.person_image && body.input.garment_image);
      assert.ok(['tops', 'bottoms', 'one-pieces'].includes(body.input.category));
      return new Response(JSON.stringify({ id: 'job1', status: 'IN_QUEUE' }));
    }
    if (url.includes('/status/')) {
      return new Response(
        JSON.stringify({ status: 'COMPLETED', output: { image: crypto.randomBytes(3000).toString('base64') } })
      );
    }
    return new Response('{}');
  }
  if (url.startsWith('https://images.unsplash.com/')) {
    return new Response(Buffer.from(PNG.split(',')[1], 'base64'), { headers: { 'content-type': 'image/png' } });
  }
  throw new Error('unexpected network call: ' + url);
}) as any;

const garments = discoverMarketGarments as any[];
const fits = (g: any) => evaluateGarmentFit(initialUserProfile, g).isMatch;
const fitTops = garments.filter((g) => g.category === 'tops' && fits(g));
const fitBottoms = garments.filter((g) => g.category === 'bottoms' && fits(g));
const unfit = garments.find((g) => g.inStock && ['tops', 'bottoms', 'dresses'].includes(g.category) && !fits(g));
const shoes = garments.find((g) => g.category === 'shoes');

function newUser(email: string, twin = true, fit = true) {
  const u = store.signUp({ email, password: 'password123', name: 'Test User' });
  const patch: any = {};
  if (twin) patch.twin = { photoUrl: PNG };
  if (fit) patch.fit = { ...initialUserProfile };
  if (twin || fit) store.updateProfile(u.id, patch);
  return u.id;
}

test('category mapping', () => {
  assert.equal(tryon.workerCategory('tops'), 'tops');
  assert.equal(tryon.workerCategory('outerwear'), 'tops');
  assert.equal(tryon.workerCategory('bottoms'), 'bottoms');
  assert.equal(tryon.workerCategory('dresses'), 'one-pieces');
  assert.equal(tryon.workerCategory('shoes'), null);
});

test('refuses when not configured', async () => {
  const id = newUser('a@test.com');
  await assert.rejects(() => tryon.renderTryOn(id, fitTops[0].id), (e: any) => e.status === 503);
  process.env.RUNPOD_API_KEY = 'test-key';
  process.env.RUNPOD_ENDPOINT_ID = 'ep123';
});

test('needs twin and measurements', async () => {
  const noTwin = newUser('b@test.com', false, true);
  await assert.rejects(() => tryon.renderTryOn(noTwin, fitTops[0].id), (e: any) => e.status === 400 && /twin/i.test(e.message));
  const noFit = newUser('c@test.com', true, false);
  await assert.rejects(() => tryon.renderTryOn(noFit, fitTops[0].id), (e: any) => e.status === 400 && /measurements/i.test(e.message));
});

test('refuses garments that do not fit, without calling the GPU', async () => {
  assert.ok(unfit, 'test data needs a non-fitting garment');
  const id = newUser('d@test.com');
  const before = workerCalls;
  await assert.rejects(() => tryon.renderTryOn(id, unfit.id), (e: any) => e.status === 409);
  assert.equal(workerCalls, before);
});

test('clothing only', async () => {
  if (!shoes) return;
  const id = newUser('e@test.com');
  await assert.rejects(() => tryon.renderTryOn(id, shoes.id), (e: any) => e.status === 422);
});

test('renders, caches repeat views, and keeps renders private to the owner', async () => {
  assert.ok(fitTops.length >= 1);
  const owner = newUser('f@test.com');
  const other = newUser('g@test.com');
  const before = workerCalls;
  const r1 = await tryon.renderTryOn(owner, fitTops[0].id);
  assert.equal(r1.cached, false);
  assert.equal(workerCalls, before + 1);
  assert.ok(tryon.renderPath(owner, r1.imageKey), 'owner can read the render');
  assert.equal(tryon.renderPath(other, r1.imageKey), null, 'another user must NOT be able to read it');
  assert.equal(tryon.renderPath(owner, '../../etc/passwd'), null);
  const r2 = await tryon.renderTryOn(owner, fitTops[0].id);
  assert.equal(r2.cached, true);
  assert.equal(workerCalls, before + 1, 'cache hit must not use the GPU');
  assert.equal(tryon.rendersUsedToday(owner), 1);
  assert.match(r1.commentary, /Fit check passed/);
});

test('daily cap', async () => {
  process.env.TRYON_DAILY_LIMIT = '1';
  const id = newUser('h@test.com');
  const pool = [...fitTops, ...fitBottoms];
  assert.ok(pool.length >= 2, 'need two fitting garments');
  await tryon.renderTryOn(id, pool[0].id);
  await assert.rejects(() => tryon.renderTryOn(id, pool[1].id), (e: any) => e.status === 429);
  delete process.env.TRYON_DAILY_LIMIT;
});

test('image loader blocks SSRF and bad formats', async () => {
  for (const bad of [
    'http://images.unsplash.com/x.jpg',
    'https://evil.example.com/x.jpg',
    'https://169.254.169.254/latest/meta-data',
    'https://images.unsplash.com:8443/x.jpg',
    'file:///etc/passwd',
    'data:text/html;base64,PGgxPg==',
    '',
    42,
  ]) {
    await assert.rejects(() => tryon.loadImageBase64(bad as any), (e: any) => e.status >= 400 && e.status < 500, String(bad));
  }
  assert.ok(await tryon.loadImageBase64('https://images.unsplash.com/photo-1.jpg'));
});

test.after(() => {
  globalThis.fetch = realFetch;
  fs.rmSync(tmp, { recursive: true, force: true });
});
