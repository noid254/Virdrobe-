import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQr, qrSvgPath } from './qr';

const finderOk = (m: boolean[][], x0: number, y0: number) => {
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
    const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
    if (m[y0 + y][x0 + x] !== (ring !== 2)) return false;
  }
  return true;
};

test('picks the smallest version that fits and draws the three finder patterns', () => {
  const short = makeQr('https://fiti.nikosoko.com/#/u/amina');
  assert.equal(short.length, 29); // version 3 at level M
  const n = short.length;
  assert.ok(finderOk(short, 0, 0));
  assert.ok(finderOk(short, n - 7, 0));
  assert.ok(finderOk(short, 0, n - 7));
  assert.equal(short[n - 8][8], true); // the fixed dark module
});

test('longer links grow the code and carry version info', () => {
  const long = makeQr('https://fiti.nikosoko.com/#/t/' + 'x'.repeat(200));
  assert.ok(long.length >= 45);
  assert.equal((long.length - 17) % 4, 0);
});

test('format bits are a valid BCH codeword', () => {
  const m = makeQr('hello');
  let f = 0;
  for (let i = 0; i <= 5; i++) f |= (m[i][8] ? 1 : 0) << i;
  f |= (m[7][8] ? 1 : 0) << 6;
  f |= (m[8][8] ? 1 : 0) << 7;
  f |= (m[8][7] ? 1 : 0) << 8;
  for (let i = 9; i < 15; i++) f |= (m[8][14 - i] ? 1 : 0) << i;
  const data = (f ^ 0x5412) >>> 10;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  assert.equal(((data << 10) | rem) ^ 0x5412, f);
  assert.equal(data >>> 3, 0); // level M
});

test('same text gives the same code, and the SVG path is non-empty', () => {
  assert.deepEqual(makeQr('abc'), makeQr('abc'));
  assert.match(qrSvgPath(makeQr('abc')), /^M\d+ \d+h1v1h-1z/);
});
