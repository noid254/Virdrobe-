/**
 * Image files on disk (instead of base64 inside the database).
 *   public  -> DATA_DIR/media/public/<sha256>.<ext>          served at /media/<name>
 *   private -> DATA_DIR/media/private/<userId>/<sha256>.<ext> served at /api/private-media/<name> to the owner only
 * Files are content-addressed, so uploading the same photo twice stores it once.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { dataDir } from './db';

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_PRIVATE_FILES_PER_USER = 400;
const NAME_RE = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
const PUBLIC_URL_RE = /^\/media\/([a-f0-9]{64}\.(?:jpg|png|webp))$/;
const PRIVATE_URL_RE = /^\/api\/private-media\/([a-f0-9]{64}\.(?:jpg|png|webp))$/;
const RENDER_URL_RE = /^\/api\/renders\/([a-f0-9]{64})$/;
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export class MediaError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const publicDir = () => path.join(dataDir(), 'media', 'public');
const privateDir = (userId: string) => {
  if (!ID_RE.test(userId)) throw new MediaError(400, 'Bad identifier.');
  return path.join(dataDir(), 'media', 'private', userId);
};

function sniffExt(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

export const contentTypeFor = (name: string) =>
  name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';

function writeOnce(dir: string, buf: Buffer, ext: string): string {
  const name = `${crypto.createHash('sha256').update(buf).digest('hex')}.${ext}`;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buf, { mode: 0o600 });
    fs.renameSync(tmp, file);
  }
  return name;
}

export function publicPath(name: string): string | null {
  if (!NAME_RE.test(name)) return null;
  const f = path.join(publicDir(), name);
  return fs.existsSync(f) ? f : null;
}

export function privatePath(userId: string, name: string): string | null {
  if (!NAME_RE.test(name)) return null;
  const f = path.join(privateDir(userId), name);
  return fs.existsSync(f) ? f : null;
}

/** Read an image the user is allowed to use, from one of our own local URLs. null if not one of ours. */
export function readLocalUrl(src: string, ownerId: string): Buffer | null {
  let m = PUBLIC_URL_RE.exec(src);
  if (m) {
    const f = publicPath(m[1]);
    return f ? fs.readFileSync(f) : null;
  }
  m = PRIVATE_URL_RE.exec(src);
  if (m) {
    const f = privatePath(ownerId, m[1]);
    return f ? fs.readFileSync(f) : null;
  }
  return null;
}

export type Scope = 'public' | 'private';

function countFiles(dir: string): number {
  try {
    return fs.readdirSync(dir).length;
  } catch {
    return 0;
  }
}

function convertString(s: string, scope: Scope, ownerId: string): string {
  if (s.startsWith('data:image/')) {
    const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(s);
    if (!m) return '';
    const buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
    if (buf.length > MAX_IMAGE_BYTES) throw new MediaError(413, 'An image is too large (6 MB max).');
    const ext = sniffExt(buf);
    if (!ext) return ''; // not really an image
    if (scope === 'public') return `/media/${writeOnce(publicDir(), buf, ext)}`;
    const dir = privateDir(ownerId);
    const before = countFiles(dir);
    const name = writeOnce(dir, buf, ext);
    if (before >= MAX_PRIVATE_FILES_PER_USER && countFiles(dir) > before) {
      fs.rmSync(path.join(dir, name), { force: true });
      throw new MediaError(413, 'Too many stored photos. Delete some items first.');
    }
    return `/api/private-media/${name}`;
  }

  let m = PUBLIC_URL_RE.exec(s);
  if (m) return publicPath(m[1]) ? s : '';

  m = PRIVATE_URL_RE.exec(s);
  if (m) {
    const f = privatePath(ownerId, m[1]);
    if (!f) return ''; // not yours or missing
    if (scope === 'private') return s;
    const ext = m[1].split('.')[1];
    return `/media/${writeOnce(publicDir(), fs.readFileSync(f), ext)}`; // publishing your own photo
  }

  m = RENDER_URL_RE.exec(s);
  if (m) {
    const f = path.join(dataDir(), 'renders', ID_RE.test(ownerId) ? ownerId : '_', `${m[1]}.jpg`);
    if (!fs.existsSync(f)) return '';
    if (scope === 'private') return s;
    return `/media/${writeOnce(publicDir(), fs.readFileSync(f), 'jpg')}`;
  }
  return s;
}

/**
 * Walk any JSON value; turn data: images into stored files and validate local media URLs.
 * Returns a new value (input is not modified).
 */
export function externalize<T>(value: T, scope: Scope, ownerId: string): T {
  let budget = 20_000; // cap work per call
  const walk = (v: any, depth: number): any => {
    if (--budget < 0) throw new MediaError(413, 'That data is too large.');
    if (typeof v === 'string') return v.length > 0 && (v[0] === 'd' || v[0] === '/') ? convertString(v, scope, ownerId) : v;
    if (v === null || typeof v !== 'object') return v;
    if (depth > 12) throw new MediaError(400, 'That data is too deeply nested.');
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    const out: Record<string, any> = {};
    for (const [k, x] of Object.entries(v)) out[k] = walk(x, depth + 1);
    return out;
  };
  return walk(value, 0);
}
