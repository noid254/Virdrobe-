/**
 * Virdrobe account + commerce store.
 * File-backed JSON database (no extra dependencies) + scrypt password hashing
 * + HMAC signed session tokens. Everything the API needs lives in this file so
 * it can be tested without Express.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { discoverMarketGarments, initialMagazineCovers } from '../src/data/mockDatabase';
import { db, closeDb, dataDir, tx, metaGet, metaSet } from './db';
import * as credits from './credits';
import { isSizeLabel } from '../src/lib/sizes';
import * as media from './media';

export type Role = 'client' | 'affiliate' | 'seller';
export const ALL_ROLES: Role[] = ['client', 'affiliate', 'seller'];

export interface ProfileInfo {
  displayName: string;
  avatarUrl: string;
  bio: string;
  city: string;
  country: string;
  instagram: string;
  tiktok: string;
  website: string;
}

export interface SellerInfo {
  shopName: string;
  tagline: string;
  description: string;
  category: string; // e.g. "Vintage curator"
  address: string;
  city: string;
  country: string;
  openingHours: string;
  returnsPolicy: string;
  shippingInfo: string;
  contactEmail: string;
  contactPhone: string;
  whatsapp: string;
  website: string;
  instagram: string;
  logoUrl: string;
  bannerUrl: string;
  defaultCommissionRate: number; // 0..0.5, what affiliates earn
  tokenBalance: number;
  tryOnsServed: number;
  verified: boolean;
  createdAt: string;
  /** Neighbourhood shown on listings, e.g. "Westlands, Nairobi". */
  area?: string;
  /** Shop position rounded to about 100 m (optional; the seller chooses to share it). */
  lat?: number;
  lng?: number;
}

export interface AffiliateInfo {
  registeredAt: string;
  code: string;
  payoutMethod: string; // "mpesa" | "bank" | "paypal"
  payoutDetails: string; // private
}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  handle: string;
  roles: Role[];
  activeRole: Role;
  profile: ProfileInfo;
  fit?: unknown; // private measurements (UserFitProfile)
  twin?: unknown; // private digital twin
  closet?: unknown[]; // private wardrobe
  looks?: SavedLook[]; // private saved outfits (Fiti Closet)
  favs?: FavPiece[]; // pieces the person hearted (Fiti Closet favourites)
  affiliate?: AffiliateInfo;
  seller?: SellerInfo;
  wardrobeExtra?: number; // extra wardrobe slots bought (bundles of 50)
}

export interface SavedLookItem {
  id: string;
  title: string;
  category: string;
  color: string;
  price: number;
  imageUrl: string;
  owned: boolean;
}

export interface SavedLook {
  id: string;
  name: string;
  occasion: string;
  createdAt: string;
  items: SavedLookItem[];
  renderUrl: string; // the owner-only try-on image, if one was made
}

export const MAX_LOOKS = 60;

export interface FavPiece {
  id: string; // garment id
  coverId: string;
  title: string;
  category: string;
  price: number;
  imageUrl: string;
  sellerName: string;
  savedAt: string;
}
export const MAX_FAVS = 200;

/** A seller must hold this many credits to feature a piece on shoppers' Home. */
export const MIN_SPONSOR_CREDITS = 3;

export interface ListingRecord {
  id: string; // garment id
  sellerId: string;
  garment: any; // Garment
  cover?: any; // MagazineCover
  commissionRate?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TryOnRecord {
  id: string;
  creatorId: string;
  garmentId: string;
  cover: any; // MagazineCover (creator cover)
  caption: string;
  views: number;
  createdAt: string;
}

export interface OrderRecord {
  id: string;
  garmentId: string;
  garmentTitle: string;
  sellerId: string | null;
  buyerId: string;
  tryOnId: string | null;
  affiliateId: string | null;
  total: number;
  commissionRate: number;
  commission: number;
  status: 'pending' | 'cleared';
  shopperCity: string;
  createdAt: string;
}

export interface TokenTx {
  id: string;
  sellerId: string;
  type: 'try_on_deduction' | 'pack_purchase' | 'welcome_bonus' | 'refund' | 'adjustment' | 'placement';
  amount: number;
  description: string;
  shopperId?: string;
  garmentTitle?: string;
  createdAt: string;
}

interface Database {
  users: UserRecord[];
  tryOns: TryOnRecord[];
  orders: OrderRecord[];
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
const SECRET_FILE = () => path.join(dataDir(), 'session-secret');
export const FREE_WARDROBE_SLOTS = 50;
export const WARDROBE_BUNDLE_SLOTS = 50;

// Users, try-ons and orders are kept in memory and saved row-by-row into SQLite
// (only changed rows are written, inside one transaction). Listings and credits
// live directly in SQL because they grow without limit.
let mem: Database | null = null;
type Saved = Map<string, string>;
const saved: Record<'users' | 'try_ons' | 'orders', Saved> = {
  users: new Map(),
  try_ons: new Map(),
  orders: new Map(),
};
const SQL_TABLE = { users: 'users', try_ons: 'try_ons', orders: 'orders' } as const;

function readTable<T>(table: keyof typeof SQL_TABLE): T[] {
  // newest first (rowid is stable because rows are updated in place, never replaced)
  const rows = db().prepare(`SELECT id, json FROM ${table} ORDER BY rowid DESC`).all() as { id: string; json: string }[];
  const map = saved[table];
  map.clear();
  return rows.map((r) => {
    map.set(r.id, r.json);
    return JSON.parse(r.json) as T;
  });
}

function load(): Database {
  if (mem) return mem;
  db(); // open + create schema
  migrateLegacyJson();
  mem = {
    users: readTable<UserRecord>('users'),
    tryOns: readTable<TryOnRecord>('try_ons'),
    orders: readTable<OrderRecord>('orders'),
  };
  return mem;
}

function save() {
  const m = load();
  const plan: { table: keyof typeof SQL_TABLE; id: string; json: string | null }[] = [];
  const diff = (table: keyof typeof SQL_TABLE, rows: { id: string }[]) => {
    const map = saved[table];
    const seen = new Set<string>();
    for (const r of rows) {
      const json = JSON.stringify(r);
      seen.add(r.id);
      if (map.get(r.id) !== json) plan.push({ table, id: r.id, json });
    }
    for (const id of map.keys()) if (!seen.has(id)) plan.push({ table, id, json: null });
  };
  diff('users', m.users);
  diff('try_ons', m.tryOns);
  diff('orders', m.orders);
  if (!plan.length) return;
  tx(() => {
    const d = db();
    for (const c of plan) {
      if (c.json === null) d.prepare(`DELETE FROM ${c.table} WHERE id = ?`).run(c.id);
      else
        d.prepare(`INSERT INTO ${c.table}(id, json) VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json`).run(
          c.id,
          c.json
        );
    }
  });
  // only after COMMIT do we remember what is on disk
  for (const c of plan) {
    if (c.json === null) saved[c.table].delete(c.id);
    else saved[c.table].set(c.id, c.json);
  }
}

/** Test helper: forget the in-memory copy so a new DATA_DIR is read. */
export function _resetForTests() {
  mem = null;
  for (const m of Object.values(saved)) m.clear();
  closeDb();
  recentServed.clear();
  secretCache = null;
}

// ---------------------------------------------------------------------------
// Listings (SQL)
// ---------------------------------------------------------------------------
function getListing(id: string): ListingRecord | null {
  const r = db().prepare('SELECT json FROM listings WHERE id = ?').get(id) as { json: string } | undefined;
  return r ? (JSON.parse(r.json) as ListingRecord) : null;
}

function putListing(rec: ListingRecord) {
  db()
    .prepare(
      `INSERT INTO listings(id, seller_id, in_stock, created_at, json) VALUES(?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET seller_id = excluded.seller_id, in_stock = excluded.in_stock, json = excluded.json`
    )
    .run(rec.id, rec.sellerId, rec.garment?.inStock ? 1 : 0, rec.createdAt, JSON.stringify(rec));
}

function listingsBySeller(sellerId: string): ListingRecord[] {
  const rows = db()
    .prepare('SELECT json FROM listings WHERE seller_id = ? ORDER BY created_at DESC, rowid DESC')
    .all(sellerId) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json) as ListingRecord);
}

function feedListings(limit = 500): ListingRecord[] {
  const rows = db()
    .prepare('SELECT json FROM listings WHERE in_stock = 1 ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(limit) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json) as ListingRecord);
}

// ---------------------------------------------------------------------------
// One-time import of the old db.json (accounts, listings, try-ons, orders, token balances)
// ---------------------------------------------------------------------------
function migrateLegacyJson() {
  const file = path.join(dataDir(), 'db.json');
  if (metaGet('legacy_imported') || !fs.existsSync(file)) return;
  const old = JSON.parse(fs.readFileSync(file, 'utf8')) as any;
  const upsert = (table: string, id: string, json: unknown) =>
    db().prepare(`INSERT INTO ${table}(id, json) VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json`).run(id, JSON.stringify(json));
  tx(() => {
    for (const u of [...(old.users || [])].reverse()) {
      const rec = { ...u };
      if (rec.twin) rec.twin = media.externalize(rec.twin, 'private', u.id);
      if (Array.isArray(rec.closet)) rec.closet = media.externalize(rec.closet, 'private', u.id);
      if (rec.profile) rec.profile = media.externalize(rec.profile, 'public', u.id);
      if (rec.seller) rec.seller = media.externalize(rec.seller, 'public', u.id);
      const carried = rec.seller?.tokenBalance;
      if (rec.seller) rec.seller.tokenBalance = 0; // the ledger is the source of truth now
      upsert('users', u.id, rec);
      if (typeof carried === 'number' && carried > 0) {
        credits.applyCredit({
          sellerId: u.id,
          delta: Math.floor(carried),
          type: 'adjustment',
          ref: 'migrated-balance',
          note: 'Balance carried over from the previous system',
        });
      }
    }
    for (const l of [...(old.listings || [])].reverse()) {
      const rec = media.externalize(l, 'public', l.sellerId);
      putListing(rec);
    }
    for (const t of [...(old.tryOns || [])].reverse()) upsert('try_ons', t.id, media.externalize(t, 'public', t.creatorId));
    for (const o of [...(old.orders || [])].reverse()) upsert('orders', o.id, o);
    metaSet('legacy_imported', new Date().toISOString());
  });
  fs.renameSync(file, file + '.migrated');
}

const uid = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
const now = () => new Date().toISOString();
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------
function text(v: unknown, max = 300): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, max);
}

function url(v: unknown): string {
  const s = text(v, 1_000_000);
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return s;
  // our own stored images; media.externalize() validates ownership before anything is kept
  if (/^\/(media\/[a-f0-9]{64}\.(jpg|png|webp)|api\/private-media\/[a-f0-9]{64}\.(jpg|png|webp)|api\/renders\/[a-f0-9]{64})$/.test(s)) return s;
  return '';
}

function clampRate(v: unknown, fallback = 0.1): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(0.5, Math.max(0, Math.round(n * 1000) / 1000));
}

function slug(s: string) {
  return (
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'user'
  );
}

function newHandle(name: string) {
  const d = load();
  for (let i = 0; i < 20; i++) {
    const h = `${slug(name)}-${crypto.randomBytes(2).toString('hex')}`;
    if (!d.users.some((u) => u.handle === h)) return h;
  }
  return `${slug(name)}-${Date.now().toString(36)}`;
}

// ---------------------------------------------------------------------------
// Passwords and sessions
// ---------------------------------------------------------------------------
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, keyHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

let secretCache: Buffer | null = null;
function secret(): Buffer {
  if (secretCache) return secretCache;
  if (process.env.SESSION_SECRET) {
    secretCache = Buffer.from(process.env.SESSION_SECRET);
    return secretCache;
  }
  fs.mkdirSync(dataDir(), { recursive: true });
  if (!fs.existsSync(SECRET_FILE())) {
    fs.writeFileSync(SECRET_FILE(), crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  }
  secretCache = Buffer.from(fs.readFileSync(SECRET_FILE(), 'utf8'));
  return secretCache;
}

const SESSION_DAYS = 30;

export function createSessionToken(userId: string): string {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  const body = `${userId}.${exp}`;
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('hex');
  return `${body}.${sig}`;
}

export function readSessionToken(token: string | undefined): UserRecord | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  if (!/^[0-9a-f]{64}$/.test(sig)) return null;
  const expected = crypto.createHmac('sha256', secret()).update(`${userId}.${expStr}`).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(expStr) < Date.now()) return null;
  return load().users.find((u) => u.id === userId) || null;
}

export const SESSION_MAX_AGE_MS = SESSION_DAYS * 86400_000;

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function emptyProfile(displayName: string): ProfileInfo {
  return {
    displayName,
    avatarUrl: '',
    bio: '',
    city: '',
    country: 'Kenya',
    instagram: '',
    tiktok: '',
    website: '',
  };
}

export function signUp(input: { email: unknown; password: unknown; name: unknown; role?: unknown }): UserRecord {
  const email = text(input.email, 200).toLowerCase();
  const password = typeof input.password === 'string' ? input.password : '';
  const name = text(input.name, 60);
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Enter a valid email address.');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
  if (password.length > 200) throw new ApiError(400, 'Password is too long.');
  if (name.length < 2) throw new ApiError(400, 'Enter your name.');
  const d = load();
  if (d.users.some((u) => u.email === email)) {
    throw new ApiError(409, 'An account with this email already exists. Sign in instead.');
  }
  const user: UserRecord = {
    id: uid('usr'),
    email,
    passwordHash: hashPassword(password),
    createdAt: now(),
    handle: newHandle(name),
    roles: ['client'],
    activeRole: 'client',
    profile: emptyProfile(name),
  };
  d.users.push(user);
  save();
  // Optional starting role chosen on the sign-up form.
  const wanted = input.role;
  if (wanted === 'affiliate') enableAffiliate(user.id, {});
  return load().users.find((u) => u.id === user.id)!;
}

export function logIn(emailRaw: unknown, password: unknown): UserRecord {
  const email = text(emailRaw, 200).toLowerCase();
  const user = load().users.find((u) => u.email === email);
  // Always run a hash to keep timing similar for unknown emails.
  const stored = user?.passwordHash || 'scrypt$00$00';
  let ok = false;
  try {
    ok = typeof password === 'string' && verifyPassword(password, stored);
  } catch {
    ok = false;
  }
  if (!user || !ok) throw new ApiError(401, 'Incorrect email or password.');
  return user;
}

export function getUser(id: string): UserRecord | null {
  return load().users.find((u) => u.id === id) || null;
}

export function getUserByHandle(handle: string): UserRecord | null {
  return load().users.find((u) => u.handle === handle) || null;
}

/** Everything the signed-in person may see about THEIR OWN account. */
export function privateUser(u: UserRecord) {
  return {
    id: u.id,
    email: u.email,
    handle: u.handle,
    roles: u.roles,
    activeRole: u.activeRole,
    profile: u.profile,
    fit: u.fit ?? null,
    twin: u.twin ?? null,
    closet: u.closet ?? [],
    looks: u.looks ?? [],
    favs: u.favs ?? [],
    wardrobe: { used: realPieces(u.closet), cap: wardrobeCap(u) },
    affiliate: u.affiliate ?? null,
    seller: u.seller ? { ...u.seller, tokenBalance: credits.balanceOf(u.id) } : null,
    createdAt: u.createdAt,
  };
}

export function setActiveRole(userId: string, role: unknown): UserRecord {
  const u = mustUser(userId);
  if (!ALL_ROLES.includes(role as Role) || !u.roles.includes(role as Role)) {
    throw new ApiError(400, 'You have not enabled that role yet.');
  }
  u.activeRole = role as Role;
  save();
  return u;
}

function mustUser(id: string): UserRecord {
  const u = getUser(id);
  if (!u) throw new ApiError(401, 'Please sign in.');
  return u;
}

export function updateProfile(userId: string, input: any): UserRecord {
  const u = mustUser(userId);
  const p = input?.profile || {};
  const next = { ...u.profile };
  if ('displayName' in p) {
    const n = text(p.displayName, 60);
    if (n.length < 2) throw new ApiError(400, 'Display name is too short.');
    next.displayName = n;
  }
  if ('avatarUrl' in p) next.avatarUrl = media.externalize(url(p.avatarUrl), 'public', u.id);
  for (const k of ['bio', 'city', 'country', 'instagram', 'tiktok', 'website'] as const) {
    if (k in p) next[k] = text(p[k], k === 'bio' ? 400 : 120);
  }
  u.profile = next;

  if (typeof input?.handle === 'string') {
    const h = slug(input.handle).slice(0, 24);
    if (h.length < 3) throw new ApiError(400, 'Handle must be at least 3 letters or numbers.');
    if (load().users.some((x) => x.handle === h && x.id !== u.id)) {
      throw new ApiError(409, 'That handle is taken.');
    }
    u.handle = h;
  }

  if (input?.fit && typeof input.fit === 'object') u.fit = sanitizeBlob(input.fit);
  // Photos are stored as private files (only the owner can open them), never inside the database.
  if (input?.twin && typeof input.twin === 'object') u.twin = sanitizeBlob(media.externalize(input.twin, 'private', u.id));
  if (Array.isArray(input?.closet)) {
    const cap = wardrobeCap(u);
    if (realPieces(input.closet) > cap) {
      throw new ApiError(402, `Your wardrobe is full (${cap} items). Get 50 more slots for KES 1,000.`);
    }
    u.closet = sanitizeBlob(media.externalize(input.closet, 'private', u.id));
  }

  if (Array.isArray(input?.looks)) u.looks = cleanLooks(input.looks);
  if (Array.isArray(input?.favs)) u.favs = cleanFavs(input.favs);

  const s = input?.seller;
  if (s && typeof s === 'object') {
    if (!u.seller) throw new ApiError(400, 'Enable the seller role first.');
    const cur = u.seller;
    for (const k of [
      'shopName',
      'tagline',
      'description',
      'category',
      'address',
      'city',
      'country',
      'openingHours',
      'returnsPolicy',
      'shippingInfo',
      'contactEmail',
      'contactPhone',
      'whatsapp',
      'website',
      'instagram',
    ] as const) {
      if (k in s) (cur as any)[k] = text(s[k], k === 'description' || k === 'returnsPolicy' ? 800 : 200);
    }
    if ('logoUrl' in s) cur.logoUrl = media.externalize(url(s.logoUrl), 'public', u.id);
    if ('bannerUrl' in s) cur.bannerUrl = media.externalize(url(s.bannerUrl), 'public', u.id);
    if ('defaultCommissionRate' in s) cur.defaultCommissionRate = clampRate(s.defaultCommissionRate, cur.defaultCommissionRate);
    if (cur.shopName.length < 2) throw new ApiError(400, 'Shop name is required.');
  }

  const a = input?.affiliate;
  if (a && typeof a === 'object') {
    if (!u.affiliate) throw new ApiError(400, 'Register as an affiliate first.');
    if ('payoutMethod' in a) u.affiliate.payoutMethod = text(a.payoutMethod, 30);
    if ('payoutDetails' in a) u.affiliate.payoutDetails = text(a.payoutDetails, 120);
  }
  save();
  return u;
}

/** An image address that is safe to keep inside a small record: never an inline data: image. */
function smallUrl(v: unknown): string {
  const u = url(v);
  return u && !u.startsWith('data:') && u.length <= 500 ? u : '';
}

/** Favourite pieces: small snapshots only, capped, re-validated. */
export function cleanFavs(input: unknown[]): FavPiece[] {
  if (input.length > MAX_FAVS) throw new ApiError(413, `You can keep up to ${MAX_FAVS} favourites. Remove some to add more.`);
  const seen = new Set<string>();
  const out: FavPiece[] = [];
  for (const raw of input) {
    const f = raw as any;
    const id = text(f?.id, 100);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      coverId: text(f?.coverId, 100),
      title: text(f?.title, 120) || 'Saved piece',
      category: text(f?.category, 20),
      price: Math.max(0, Math.min(10_000_000, Number(f?.price) || 0)),
      imageUrl: smallUrl(f?.imageUrl),
      sellerName: text(f?.sellerName, 80),
      savedAt: new Date(Date.parse(f?.savedAt) || Date.now()).toISOString(),
    });
  }
  return out;
}

/** Saved outfits: small snapshots only, capped, every field re-validated. */
export function cleanLooks(input: unknown[]): SavedLook[] {
  if (input.length > MAX_LOOKS) throw new ApiError(413, `You can keep up to ${MAX_LOOKS} saved looks. Delete one to save another.`);
  const seen = new Set<string>();
  const out: SavedLook[] = [];
  for (const raw of input) {
    const l = raw as any;
    if (!l || typeof l !== 'object') continue;
    const id = text(l.id, 60).replace(/[^A-Za-z0-9_-]/g, '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const items: SavedLookItem[] = (Array.isArray(l.items) ? l.items : []).slice(0, 6).map((i: any) => ({
      id: text(i?.id, 80),
      title: text(i?.title, 120),
      category: text(i?.category, 20),
      color: text(i?.color, 40),
      price: Math.max(0, Math.min(10_000_000, Number(i?.price) || 0)),
      imageUrl: smallUrl(i?.imageUrl),
      owned: !!i?.owned,
    })).filter((i: SavedLookItem) => i.id && i.title);
    if (!items.length) continue;
    out.push({
      id,
      name: text(l.name, 80) || 'My look',
      occasion: text(l.occasion, 120),
      createdAt: new Date(Date.parse(l.createdAt) || Date.now()).toISOString(),
      items,
      renderUrl: /^\/api\/renders\/[a-f0-9]{64}$/.test(String(l.renderUrl || '')) ? String(l.renderUrl) : '',
    });
  }
  return out;
}

function sanitizeBlob(o: any) {
  const json = JSON.stringify(o);
  if (json.length > 1_500_000) throw new ApiError(413, 'That data is too large.');
  return JSON.parse(json);
}

export function enableAffiliate(userId: string, input: any): UserRecord {
  const u = mustUser(userId);
  if (!u.roles.includes('affiliate')) u.roles.push('affiliate');
  if (!u.affiliate) {
    u.affiliate = {
      registeredAt: now(),
      code: crypto.randomBytes(4).toString('hex'),
      payoutMethod: text(input?.payoutMethod, 30) || 'mpesa',
      payoutDetails: text(input?.payoutDetails, 120),
    };
  }
  u.activeRole = 'affiliate';
  save();
  return u;
}

export function enableSeller(userId: string, input: any): UserRecord {
  const u = mustUser(userId);
  const shopName = text(input?.shopName, 80);
  if (!u.seller && shopName.length < 2) throw new ApiError(400, 'Enter your shop name.');
  if (!u.roles.includes('seller')) u.roles.push('seller');
  if (!u.seller) {
    u.seller = {
      shopName,
      tagline: text(input?.tagline, 120),
      description: text(input?.description, 800),
      category: text(input?.category, 60) || 'Independent label',
      address: text(input?.address, 200),
      city: text(input?.city, 80) || u.profile.city,
      country: text(input?.country, 60) || u.profile.country,
      openingHours: '',
      returnsPolicy: '',
      shippingInfo: '',
      contactEmail: u.email,
      contactPhone: '',
      whatsapp: '',
      website: '',
      instagram: '',
      logoUrl: '',
      bannerUrl: '',
      defaultCommissionRate: clampRate(input?.defaultCommissionRate, 0.1),
      tokenBalance: 0, // legacy field; the credits ledger is the source of truth
      tryOnsServed: 0,
      verified: false,
      createdAt: now(),
    };
    credits.applyCredit({
      sellerId: u.id,
      delta: 20,
      type: 'welcome_bonus',
      ref: 'welcome',
      note: 'Welcome bonus: 20 free try-on credits',
    });
  }
  u.activeRole = 'seller';
  save();
  return u;
}

// ---------------------------------------------------------------------------
// Garment lookup (seller listings first, then the built-in demo catalogue)
// ---------------------------------------------------------------------------
interface GarmentInfo {
  garment: any;
  sellerId: string | null; // only set when the seller has a real account
  commissionRate: number;
  inStock: boolean;
}

export function lookupGarment(garmentId: string): GarmentInfo | null {
  const listing = getListing(garmentId);
  if (listing) {
    const seller = getUser(listing.sellerId);
    const rate =
      listing.commissionRate != null
        ? listing.commissionRate
        : seller?.seller?.defaultCommissionRate ?? 0.1;
    return {
      garment: listing.garment,
      sellerId: listing.sellerId,
      commissionRate: rate,
      inStock: !!listing.garment.inStock,
    };
  }
  const demo = (discoverMarketGarments as any[]).find((g) => g.id === garmentId);
  if (demo) {
    const cover = (initialMagazineCovers as any[]).find((c) => c.garmentId === garmentId);
    return {
      garment: demo,
      sellerId: null,
      commissionRate: cover?.affiliateCommissionRate ?? 0.1,
      inStock: demo.inStock !== false,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Seller listings
// ---------------------------------------------------------------------------
function mustSeller(userId: string): UserRecord {
  const u = mustUser(userId);
  if (!u.seller || !u.roles.includes('seller')) throw new ApiError(403, 'Seller account required.');
  return u;
}

/** For routes that only sellers may use. */
export function assertSeller(userId: string): UserRecord {
  return mustSeller(userId);
}

function cleanLatLng(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0)) return null;
  return { lat: Math.round(a * 1000) / 1000, lng: Math.round(b * 1000) / 1000 };
}

/** Where a new listing is. A location sent with the listing is also remembered for the seller's next one. */
function listingLocation(u: UserRecord, input: any) {
  const s = u.seller!;
  const loc = input && typeof input === 'object' ? input : null;
  if (loc) {
    const area = text(loc.area, 80);
    if (area) s.area = area;
    if (loc.clearPosition === true) {
      delete s.lat;
      delete s.lng;
    }
    const p = cleanLatLng(loc.lat, loc.lng);
    if (p) {
      s.lat = p.lat;
      s.lng = p.lng;
    }
    save();
  }
  const city = s.area || s.city || u.profile.city;
  const out: { city: string; distanceMiles: number; area?: string; lat?: number; lng?: number } = { city, distanceMiles: 0 };
  if (s.area) out.area = s.area;
  if (s.lat != null && s.lng != null) {
    out.lat = s.lat;
    out.lng = s.lng;
  }
  return out;
}

export function createListing(userId: string, input: any): ListingRecord {
  const u = mustSeller(userId);
  const g = input?.garment;
  if (!g || typeof g !== 'object') throw new ApiError(400, 'Garment details are required.');
  const price = Number(g.price);
  if (!Number.isFinite(price) || price <= 0) throw new ApiError(400, 'Enter a price above zero.');
  const title = text(g.title, 120);
  if (title.length < 2) throw new ApiError(400, 'Enter a garment title.');
  const imageUrl = media.externalize(url(g.imageUrl), 'public', u.id);
  if (!imageUrl) throw new ApiError(400, 'Add a garment photo.');
  const id = uid('lst');
  const aiRender = g.photoSource === 'ai_render';
  const realPhotoUrl = aiRender ? media.externalize(url(g.realPhotoUrl), 'public', u.id) : '';
  const garment = {
    ...media.externalize(g, 'public', u.id),
    sponsored: false, // only the toggle below can turn this on
    sizeRun: Array.isArray(g.sizeRun) ? [...new Set((g.sizeRun as unknown[]).filter(isSizeLabel))] : undefined,
    unisex: g.unisex === true,
    photoKind: g.photoKind === 'model' ? 'model' : 'flat-lay',
    id,
    title,
    price: round2(price),
    imageUrl,
    sellerId: u.id,
    sellerName: u.seller!.shopName,
    sellerLocation: listingLocation(u, input.location),
    photoSource: aiRender ? 'ai_render' : 'photo',
    realPhotoUrl: realPhotoUrl || undefined,
    tags: Array.isArray(g.tags) ? [...new Set((g.tags as unknown[]).map((t) => text(t, 24).toLowerCase()).filter(Boolean))].slice(0, 8) : [],
    inStock: g.inStock !== false,
    createdAt: now(),
  };
  const rate = input.commissionRate != null ? clampRate(input.commissionRate) : undefined;
  let cover = input.cover && typeof input.cover === 'object' ? sanitizeBlob(media.externalize(input.cover, 'public', u.id)) : undefined;
  if (cover) {
    cover = { ...cover, id: `cover_${id}`, garmentId: id, garment, sellerId: u.id, sellerName: u.seller!.shopName };
    cover.affiliateCommissionRate = rate ?? u.seller!.defaultCommissionRate;
  }
  const rec: ListingRecord = {
    id,
    sellerId: u.id,
    garment,
    cover,
    commissionRate: rate,
    createdAt: now(),
    updatedAt: now(),
  };
  putListing(rec);
  return rec;
}

export function updateListing(userId: string, listingId: string, input: any): ListingRecord {
  mustSeller(userId);
  const l = getListing(listingId);
  if (!l || l.sellerId !== userId) throw new ApiError(404, 'Listing not found.');
  if (typeof input?.inStock === 'boolean') l.garment.inStock = input.inStock;
  if (typeof input?.sponsored === 'boolean') {
    if (input.sponsored) {
      if (!l.garment.inStock) throw new ApiError(400, 'Only pieces in stock can be featured.');
      if (credits.balanceOf(userId) < MIN_SPONSOR_CREDITS) {
        throw new ApiError(402, `Featuring a piece needs at least ${MIN_SPONSOR_CREDITS} try-on credits in your account.`);
      }
    }
    l.garment.sponsored = input.sponsored;
  }
  if (!l.garment.inStock) l.garment.sponsored = false;
  if (input?.price != null) {
    const p = Number(input.price);
    if (!Number.isFinite(p) || p <= 0) throw new ApiError(400, 'Enter a price above zero.');
    l.garment.price = round2(p);
  }
  if ('commissionRate' in (input || {})) {
    l.commissionRate = input.commissionRate == null ? undefined : clampRate(input.commissionRate);
  }
  if (l.cover) {
    l.cover.garment = l.garment;
    l.cover.affiliateCommissionRate = l.commissionRate ?? getUser(userId)!.seller!.defaultCommissionRate;
  }
  l.updatedAt = now();
  putListing(l);
  return l;
}

export function listSellerListings(userId: string) {
  mustSeller(userId);
  return listingsBySeller(userId);
}

// ---------------------------------------------------------------------------
// Try-ons (shareable looks)
// ---------------------------------------------------------------------------
export function createTryOn(userId: string, input: any): TryOnRecord {
  const u = mustUser(userId);
  const info = lookupGarment(text(input?.garmentId, 80));
  if (!info) throw new ApiError(404, 'That garment is no longer available.');
  const id = uid('try');
  const c = input?.cover && typeof input.cover === 'object' ? sanitizeBlob(media.externalize(input.cover, 'public', u.id)) : {};
  const origin = text(input?.origin, 200).replace(/\/+$/, '');
  const isAffiliate = !!u.affiliate;
  const cover = {
    ...c,
    id: `cover_${id}`,
    garmentId: info.garment.id,
    garment: info.garment,
    sellerId: info.sellerId || c.sellerId,
    sellerName: info.garment.sellerName || c.sellerName,
    creatorId: u.id,
    creatorName: u.profile.displayName,
    creatorAvatar: u.profile.avatarUrl || c.creatorAvatar,
    creatorHandle: u.handle,
    isCreatorCover: true,
    earnsCommission: isAffiliate,
    affiliateCommissionRate: info.commissionRate,
    qrCodeData: `${origin}/#/t/${id}`,
  };
  const rec: TryOnRecord = {
    id,
    creatorId: u.id,
    garmentId: info.garment.id,
    cover,
    caption: text(input?.caption, 200),
    views: 0,
    createdAt: now(),
  };
  load().tryOns.unshift(rec);
  save();
  return rec;
}

function tryOnView(t: TryOnRecord) {
  const info = lookupGarment(t.garmentId);
  const creator = getUser(t.creatorId);
  const seller = info?.sellerId ? getUser(info.sellerId) : null;
  const cover = {
    ...t.cover,
    garment: info?.garment || t.cover.garment,
    sellerHandle: seller?.seller ? seller.handle : undefined,
    earnsCommission: !!creator?.affiliate,
    affiliateCommissionRate: info?.commissionRate ?? t.cover.affiliateCommissionRate,
  };
  return {
    id: t.id,
    caption: t.caption,
    createdAt: t.createdAt,
    views: t.views,
    inStock: info ? info.inStock : false,
    cover,
    creator: creator
      ? {
          handle: creator.handle,
          displayName: creator.profile.displayName,
          avatarUrl: creator.profile.avatarUrl,
          isAffiliate: !!creator.affiliate,
        }
      : null,
  };
}

export function getTryOn(id: string, countView = false) {
  const t = load().tryOns.find((x) => x.id === id);
  if (!t) throw new ApiError(404, 'This try-on was not found.');
  if (countView) {
    t.views += 1;
    save();
  }
  return tryOnView(t);
}

export function listTryOns(opts: { creatorId?: string; inStockOnly?: boolean; limit?: number } = {}) {
  let rows = load().tryOns.filter((t) => !opts.creatorId || t.creatorId === opts.creatorId);
  let views = rows.map(tryOnView);
  if (opts.inStockOnly) views = views.filter((v) => v.inStock);
  return views.slice(0, opts.limit ?? 100);
}

// ---------------------------------------------------------------------------
// Feed (public)
// ---------------------------------------------------------------------------
/** Sellers without credits are NOT discoverable here (their catalogue is still visible by QR / profile link). */
export function feed() {
  const credited = credits.sellersWithCredit();
  const visible = (sellerId: string | null | undefined) => !sellerId || !getUser(sellerId)?.seller || credited.has(sellerId);
  const listingCovers = feedListings()
    .filter((l) => l.cover && l.garment.inStock && visible(l.sellerId))
    // A piece is only shown as sponsored while its seller can still pay for the renders.
    .map((l) => ({ ...l.cover, garment: { ...l.garment, sponsored: !!l.garment.sponsored && credits.balanceOf(l.sellerId) >= 1 } }));
  const tryOnCovers = listTryOns({ inStockOnly: true, limit: 200 })
    .filter((v) => visible(v.cover?.sellerId))
    .slice(0, 60)
    .map((v) => v.cover);
  return { listingCovers, tryOnCovers };
}

// ---------------------------------------------------------------------------
// Orders and commissions
// ---------------------------------------------------------------------------
export function createOrder(buyerId: string, input: any): OrderRecord {
  const buyer = mustUser(buyerId);
  const info = lookupGarment(text(input?.garmentId, 80));
  if (!info) throw new ApiError(404, 'That garment is no longer available.');
  if (!info.inStock) throw new ApiError(409, 'Sorry, this item is out of stock.');
  const tryOnId = text(input?.tryOnId, 60) || null;
  let affiliateId: string | null = null;
  if (tryOnId) {
    const t = load().tryOns.find((x) => x.id === tryOnId);
    const creator = t ? getUser(t.creatorId) : null;
    // Commission only if the sharer registered as an affiliate and is not buying their own link.
    if (t && creator?.affiliate && creator.id !== buyer.id && t.garmentId === info.garment.id) {
      affiliateId = creator.id;
    }
  }
  const total = round2(Number(info.garment.price));
  const rate = affiliateId ? info.commissionRate : 0;
  const order: OrderRecord = {
    id: uid('ord'),
    garmentId: info.garment.id,
    garmentTitle: info.garment.title,
    sellerId: info.sellerId,
    buyerId: buyer.id,
    tryOnId,
    affiliateId,
    total,
    commissionRate: rate,
    commission: round2(total * rate),
    status: 'pending',
    shopperCity: buyer.profile.city || 'Unknown',
    createdAt: now(),
  };
  load().orders.unshift(order);
  save();
  return order;
}

export function confirmOrder(sellerId: string, orderId: string): OrderRecord {
  mustSeller(sellerId);
  const o = load().orders.find((x) => x.id === orderId && x.sellerId === sellerId);
  if (!o) throw new ApiError(404, 'Order not found.');
  o.status = 'cleared';
  save();
  return o;
}

export function myOrders(buyerId: string) {
  return load().orders.filter((o) => o.buyerId === buyerId);
}

// ---------------------------------------------------------------------------
// Private dashboards
// ---------------------------------------------------------------------------
const recentServed = new Map<string, number>();

/** Kept so older browsers do not error. Charging now happens on the server inside the render (chargeTryOn). */
export function recordTryOnServed(_shopperId: string, _garmentId: string) {
  return { deducted: false };
}

export const sellerHasCredit = (sellerId: string) => credits.balanceOf(sellerId) >= 1;

export interface TryOnCharge {
  ledgerId: number | null;
  sellerId: string | null;
}

/**
 * Take 1 credit from the seller BEFORE the GPU runs. Free for demo items and for sellers trying their own stock.
 * Throws ApiError(402) if the seller has no credits.
 */
export function chargeTryOn(shopperId: string, garmentId: string): TryOnCharge {
  const info = lookupGarment(garmentId);
  if (!info?.sellerId || info.sellerId === shopperId) return { ledgerId: null, sellerId: null };
  const seller = getUser(info.sellerId);
  if (!seller?.seller) return { ledgerId: null, sellerId: null };
  try {
    const r = credits.applyCredit({
      sellerId: info.sellerId,
      delta: -1,
      type: 'try_on_deduction',
      note: `Shopper try-on: ${info.garment.title}`.slice(0, 200),
      shopperId,
      garmentTitle: String(info.garment.title || '').slice(0, 120),
    });
    seller.seller.tryOnsServed += 1;
    save();
    return { ledgerId: r.ledgerId, sellerId: info.sellerId };
  } catch (e) {
    if (e instanceof credits.InsufficientCredits) {
      throw new ApiError(402, 'This boutique has no try-on credits right now. You can still browse and contact the shop.');
    }
    throw e;
  }
}

/** Extra credits a seller pays when a sponsored piece is shown to a shopper in a Home look (on top of the try-on credit). */
export const PLACEMENT_FEE = 1;

/**
 * Charge the seller for a sponsored Home placement. Only a piece its seller currently features can be charged;
 * a shopper cannot make a seller pay for a piece that is not sponsored.
 */
export function chargePlacement(shopperId: string, garmentId: string): TryOnCharge {
  const info = lookupGarment(garmentId);
  if (!info?.sellerId || info.sellerId === shopperId || !info.garment.sponsored) return { ledgerId: null, sellerId: null };
  try {
    const r = credits.applyCredit({
      sellerId: info.sellerId,
      delta: -PLACEMENT_FEE,
      type: 'placement',
      note: `Home placement: ${info.garment.title}`.slice(0, 200),
      shopperId,
      garmentTitle: String(info.garment.title || '').slice(0, 120),
    });
    return { ledgerId: r.ledgerId, sellerId: info.sellerId };
  } catch (e) {
    if (e instanceof credits.InsufficientCredits) return { ledgerId: null, sellerId: null }; // out of credits: no ad, no charge
    throw e;
  }
}

/** Give the credit back when the render failed. Safe to call twice (idempotent per charge). */
export function refundTryOn(charge: TryOnCharge, reason = 'Try-on failed, credit returned') {
  if (!charge.ledgerId || !charge.sellerId) return;
  credits.applyCredit({
    sellerId: charge.sellerId,
    delta: 1,
    type: 'refund',
    ref: `charge-${charge.ledgerId}`,
    note: reason,
  });
}

/** ADMIN ONLY (server CLI). Add credits after the seller has paid. `receipt` makes it idempotent (an M-Pesa code can only be applied once). */
export function adminAddCredits(handle: string, amount: number, receipt: string, note = '') {
  const u = getUserByHandle(handle);
  if (!u?.seller) throw new ApiError(404, 'No seller with that handle.');
  if (!Number.isInteger(amount) || amount < 1 || amount > 100_000) throw new ApiError(400, 'Amount must be a whole number from 1 to 100000.');
  if (!receipt || receipt.length < 4) throw new ApiError(400, 'A payment receipt reference is required.');
  return credits.applyCredit({
    sellerId: u.id,
    delta: amount,
    type: 'pack_purchase',
    ref: receipt,
    note: (note || `Credits added after payment (${receipt})`).slice(0, 200),
  });
}

/**
 * Sample pieces never count toward the wardrobe limit, but only genuine ones: id starts with `demo_`,
 * a stock image from our allowed host, and at most 12 of them (so the flag cannot be used to dodge the cap).
 */
const MAX_SAMPLES = 12;
export const realPieces = (closet: unknown[] | undefined) => {
  let samples = 0;
  let real = 0;
  for (const g of (closet ?? []) as any[]) {
    const isSample = !!g?.demo && String(g?.id || '').startsWith('demo_') && /^https:\/\/images\.unsplash\.com\//.test(String(g?.imageUrl || ''));
    if (isSample && samples < MAX_SAMPLES) samples++;
    else real++;
  }
  return real;
};

export const wardrobeCap = (u: UserRecord) => FREE_WARDROBE_SLOTS + Math.max(0, Math.floor(u.wardrobeExtra || 0));

/** ADMIN ONLY (server CLI). Add wardrobe slots after payment; the receipt makes it idempotent. */
export function adminAddWardrobeSlots(handle: string, slots: number, receipt: string) {
  const u = getUserByHandle(handle);
  if (!u) throw new ApiError(404, 'No account with that handle.');
  if (!Number.isInteger(slots) || slots < 1 || slots > 5000) throw new ApiError(400, 'Slots must be a whole number from 1 to 5000.');
  if (!receipt || receipt.length < 4) throw new ApiError(400, 'A payment receipt reference is required.');
  const result = tx(() => {
    const dup = db().prepare('SELECT 1 AS x FROM wardrobe_purchases WHERE ref = ?').get(receipt);
    if (dup) return { cap: wardrobeCap(u), duplicate: true };
    db().prepare('INSERT INTO wardrobe_purchases(ref, user_id, slots, created_at) VALUES(?, ?, ?, ?)').run(receipt, u.id, slots, now());
    u.wardrobeExtra = (u.wardrobeExtra || 0) + slots;
    return { cap: wardrobeCap(u), duplicate: false };
  });
  save();
  return result;
}

const orderToAffiliateShape = (o: OrderRecord) => ({
  id: o.id,
  creatorId: o.affiliateId || '',
  creatorName: getUser(o.affiliateId || '')?.profile.displayName || '',
  garmentId: o.garmentId,
  garmentTitle: o.garmentTitle,
  orderTotal: o.total,
  commissionRate: o.commissionRate,
  commissionEarned: o.commission,
  status: o.status,
  shopperCity: o.shopperCity,
  timestamp: o.createdAt,
});

/** PRIVATE: only the seller who owns the data. */
export function sellerDashboard(userId: string) {
  const u = mustSeller(userId);
  const d = load();
  const orders = d.orders.filter((o) => o.sellerId === userId);
  const revenue = round2(orders.reduce((s, o) => s + o.total, 0));
  const commissionsOwed = round2(
    orders.filter((o) => o.affiliateId).reduce((s, o) => s + o.commission, 0)
  );
  const served = u.seller!.tryOnsServed;
  const byGarment = new Map<string, { title: string; orders: number; revenue: number }>();
  for (const o of orders) {
    const row = byGarment.get(o.garmentId) || { title: o.garmentTitle, orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue = round2(row.revenue + o.total);
    byGarment.set(o.garmentId, row);
  }
  return {
    ledger: {
      sellerId: u.id,
      sellerName: u.seller!.shopName,
      balance: credits.balanceOf(u.id),
      totalTryOnsServed: served,
      costPerTryOnUsd: 0.15,
      transactions: credits.ledgerFor(userId, 50),
    },
    performance: {
      orders: orders.length,
      pendingOrders: orders.filter((o) => o.status === 'pending').length,
      revenue,
      commissionsOwed,
      conversionRate: served > 0 ? round2((orders.length / served) * 100) : 0,
      activeListings: listingsBySeller(userId).filter((l) => l.garment.inStock).length,
      topGarments: [...byGarment.entries()]
        .map(([id, v]) => ({ id, ...v }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5),
    },
    orders: orders.slice(0, 100).map((o) => ({
      ...orderToAffiliateShape(o),
      status: o.status,
      hasAffiliate: !!o.affiliateId,
    })),
    listings: listingsBySeller(userId)
      .map((l) => ({
        id: l.id,
        title: l.garment.title,
        price: l.garment.price,
        imageUrl: l.garment.imageUrl,
        inStock: !!l.garment.inStock,
        sponsored: !!l.garment.sponsored,
        commissionRate: l.commissionRate ?? u.seller!.defaultCommissionRate,
      })),
    defaultCommissionRate: u.seller!.defaultCommissionRate,
  };
}

/** PRIVATE: only the affiliate who owns the data. */
export function affiliateDashboard(userId: string) {
  const u = mustUser(userId);
  if (!u.affiliate) throw new ApiError(403, 'Register as an affiliate first.');
  const d = load();
  const orders = d.orders.filter((o) => o.affiliateId === userId);
  const myTryOns = d.tryOns.filter((t) => t.creatorId === userId);
  return {
    code: u.affiliate.code,
    payoutMethod: u.affiliate.payoutMethod,
    payoutDetails: u.affiliate.payoutDetails,
    tryOnsShared: myTryOns.length,
    views: myTryOns.reduce((s, t) => s + t.views, 0),
    earnedPending: round2(orders.filter((o) => o.status === 'pending').reduce((s, o) => s + o.commission, 0)),
    earnedCleared: round2(orders.filter((o) => o.status === 'cleared').reduce((s, o) => s + o.commission, 0)),
    orders: orders.slice(0, 100).map(orderToAffiliateShape),
  };
}

// ---------------------------------------------------------------------------
// Public profile (what ANYONE can see)
// ---------------------------------------------------------------------------
export function publicProfile(handle: string) {
  const u = getUserByHandle(handle);
  if (!u) throw new ApiError(404, 'Profile not found.');
  const d = load();
  const base = {
    handle: u.handle,
    displayName: u.profile.displayName,
    avatarUrl: u.profile.avatarUrl,
    bio: u.profile.bio,
    city: u.profile.city,
    country: u.profile.country,
    instagram: u.profile.instagram,
    tiktok: u.profile.tiktok,
    website: u.profile.website,
    memberSince: u.createdAt,
    isAffiliate: !!u.affiliate,
    isSeller: !!u.seller,
  };
  const shopTryOns = listTryOns({ creatorId: u.id, inStockOnly: true });
  const allShared = listTryOns({ creatorId: u.id });
  const seller = u.seller
    ? {
        shopName: u.seller.shopName,
        tagline: u.seller.tagline,
        description: u.seller.description,
        category: u.seller.category,
        address: u.seller.address,
        city: u.seller.city,
        country: u.seller.country,
        openingHours: u.seller.openingHours,
        returnsPolicy: u.seller.returnsPolicy,
        shippingInfo: u.seller.shippingInfo,
        contactEmail: u.seller.contactEmail,
        contactPhone: u.seller.contactPhone,
        whatsapp: u.seller.whatsapp,
        website: u.seller.website,
        instagram: u.seller.instagram,
        logoUrl: u.seller.logoUrl,
        bannerUrl: u.seller.bannerUrl,
        verified: u.seller.verified,
        commissionOffered: u.seller.defaultCommissionRate,
        memberSince: u.seller.createdAt,
        // Whole catalogue is visible by QR scan / profile link. Try-on needs seller credits.
        tryOnEnabled: credits.balanceOf(u.id) >= 1,
        listings: listingsBySeller(u.id)
          .filter((l) => l.garment.inStock)
          .map((l) => ({
            garment: l.garment,
            cover: l.cover || null,
            commissionRate: l.commissionRate ?? u.seller!.defaultCommissionRate,
          })),
      }
    : null;
  return {
    ...base,
    seller,
    // Reseller shop = only try-ons that are still in stock.
    shop: u.affiliate ? { tryOns: shopTryOns } : null,
    // Everyone's own shared looks (in stock or not) are visible to them via /me.
    sharedCount: allShared.length,
    sharedTryOns: u.affiliate ? [] : shopTryOns,
  };
}
