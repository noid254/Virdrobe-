/**
 * Seller try-on credits. 1 credit = 1 try-on (KES 10 at the standard price).
 * Every change is an append-only ledger row written in one transaction.
 * The ledger is the ONLY source of truth for a balance.
 */
import { db, tx } from './db';

export type CreditType = 'welcome_bonus' | 'pack_purchase' | 'try_on_deduction' | 'refund' | 'adjustment' | 'placement';

export class InsufficientCredits extends Error {
  constructor() {
    super('Not enough credits.');
  }
}

export interface CreditRow {
  id: string;
  sellerId: string;
  type: CreditType;
  amount: number;
  description: string;
  shopperId?: string;
  garmentTitle?: string;
  createdAt: string;
}

export function balanceOf(sellerId: string): number {
  const r = db()
    .prepare('SELECT balance_after AS b FROM credit_ledger WHERE seller_id = ? ORDER BY id DESC LIMIT 1')
    .get(sellerId) as { b: number } | undefined;
  return r ? r.b : 0;
}

export interface ApplyOpts {
  sellerId: string;
  delta: number; // integer, never 0
  type: CreditType;
  /** Optional idempotency key (e.g. an M-Pesa receipt). The same (seller, type, ref) is applied once. */
  ref?: string;
  note?: string;
  shopperId?: string;
  garmentTitle?: string;
}

export function applyCredit(o: ApplyOpts): { balance: number; ledgerId: number; duplicate: boolean } {
  if (!Number.isInteger(o.delta) || o.delta === 0 || Math.abs(o.delta) > 1_000_000) {
    throw new Error('Credit change must be a non-zero whole number.');
  }
  return tx(() => {
    const d = db();
    if (o.ref) {
      const prev = d
        .prepare('SELECT id, balance_after AS b FROM credit_ledger WHERE seller_id = ? AND type = ? AND ref = ?')
        .get(o.sellerId, o.type, o.ref) as { id: number; b: number } | undefined;
      if (prev) return { balance: balanceOf(o.sellerId), ledgerId: prev.id, duplicate: true };
    }
    const next = balanceOf(o.sellerId) + o.delta;
    if (next < 0) throw new InsufficientCredits();
    const res = d
      .prepare(
        `INSERT INTO credit_ledger(seller_id, delta, balance_after, type, ref, note, shopper_id, garment_title, created_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        o.sellerId,
        o.delta,
        next,
        o.type,
        o.ref ?? null,
        (o.note || '').slice(0, 200),
        o.shopperId ?? null,
        o.garmentTitle ?? null,
        new Date().toISOString()
      );
    return { balance: next, ledgerId: Number(res.lastInsertRowid), duplicate: false };
  });
}

export function ledgerFor(sellerId: string, limit = 50): CreditRow[] {
  const rows = db()
    .prepare('SELECT * FROM credit_ledger WHERE seller_id = ? ORDER BY id DESC LIMIT ?')
    .all(sellerId, limit) as any[];
  return rows.map((r) => ({
    id: `tx_${r.id}`,
    sellerId: r.seller_id,
    type: r.type,
    amount: r.delta,
    description: r.note,
    shopperId: r.shopper_id ?? undefined,
    garmentTitle: r.garment_title ?? undefined,
    createdAt: r.created_at,
  }));
}

/** Seller ids that currently hold at least one credit. */
export function sellersWithCredit(): Set<string> {
  const rows = db()
    .prepare(
      `SELECT c.seller_id AS s FROM credit_ledger c
       WHERE c.id = (SELECT MAX(id) FROM credit_ledger WHERE seller_id = c.seller_id) AND c.balance_after > 0`
    )
    .all() as { s: string }[];
  return new Set(rows.map((r) => r.s));
}
