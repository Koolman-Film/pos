import { isReceived } from '@/lib/domain/orders';
import { itemNetPrice } from '@/lib/domain/tickets';

/**
 * ยอดขายบนแดชบอร์ด = เงินที่รับแล้ว (ร้านขอ 16 ก.ย. 2569).
 *
 * The card used to count every job dropped off in the period at its full
 * price, and every PO at the value of the goods sent out — so a job that was
 * half paid, or a PO still waiting for its cheque, was in the figure, and the
 * shop's ยอดขาย never matched the money in its accounts. Now a sale counts when,
 * and as far as, it has been paid:
 *
 *   - a ticket payment on its `paid_at` — the same rows, and the same day, as
 *     โมดูลการเงิน's รับเข้า;
 *   - a PO payment only once it is รับเงินแล้ว, on the day the money actually
 *     arrived (`cleared_at`, falling back to `paid_at` for rows from before
 *     0048) — again exactly as โมดูลการเงิน counts it;
 *   - work the branch took money for on behalf of another Finnix shop
 *     (`รับแทน`) is marked `held`: collected, but not this branch's sales.
 *     That is asked of each LINE, not of the whole job (0068) — one car can
 *     have the branch's own film on it and another branch's wrap.
 *
 * A payment carries no ชนิดสินค้า, so the breakdown under the headline has to
 * decide what the money bought. It ตัดเป็นรายการจริงทีละรายการ (ร้านขอ 4 ธ.ค.
 * 2569): the document's lines are laid end to end in the order they appear on
 * it, and each payment settles the next stretch of that run — the ticket's
 * lines by ชนิดสินค้า, a PO's goods by the ชนิดสินค้า the stock register gives
 * them. The split adds up to the payment to the satang, so the rows still add
 * up to the headline.
 *
 * It used to share each payment out in proportion to value instead, which put
 * a fraction of every ชนิดสินค้า on every deposit: a 20,000-baht job with a
 * 100-baht spray on it reported สเปรย์ 4.18 — a figure that is not the price of
 * anything, on a day nobody sold a spray. Settling line by line means a job
 * paid in full reports exactly its own prices, and a job paid in part reports
 * whole lines plus at most one that is half-settled.
 *
 * Which line is "next" is the order on the document. There is no fact of the
 * matter — the customer handed over one amount for the whole car — so the
 * report says so plainly rather than inventing a precision it does not have.
 * Money beyond the document's own lines (an overpayment, or a refund past
 * everything paid) lands in ไม่ระบุชนิด, where it can be seen and chased.
 *
 * ค่าประกันไม่ได้อยู่ในนั้น (0071). A policy has its own payment, received on
 * its own day into its own แหล่งเงิน — usually long after the job was paid for
 * and closed — so it is a receipt of its own rather than a share of the
 * ticket's. It used to be folded in as a weight, which reported premium sales
 * nobody had paid for and understated the film in the same breath.
 *
 * That same split answers "how much of this 4,000 baht was ours" on a mixed
 * job: the share that bought the lines that were ours. There is no better
 * answer available — the customer handed over one amount for the whole car —
 * and it is the answer the ชนิดสินค้า breakdown has always used.
 */

export const UNSPECIFIED_CATEGORY = 'ไม่ระบุชนิด';
/**
 * เงินที่เกินรายการในใบ — ไม่ใช่ชนิดสินค้า แต่เป็นคำถาม.
 *
 * ของจริงมีเสมอ: ลูกค้าจ่ายมา 6,400 แต่รายการในใบรวมได้ 6,000 กติกาเฉลี่ยแบบเดิม
 * กลบส่วนเกินไปในฟิล์ม ซึ่งแปลว่าไม่มีใครรู้ว่ามีงานที่คีย์ไม่ครบอยู่ใบหนึ่ง —
 * แยกออกมาเป็นบรรทัดของตัวเอง เพื่อให้เห็นและไปตามได้
 */
export const OVERPAID_CATEGORY = 'รับเกินยอดในใบ';
export const INSURANCE_CATEGORY = 'ประกัน';

export type SalesReceipt = {
  /** The ticket or PO the money was paid against. */
  sourceId: string;
  shop: string;
  /** `YYYY-MM-DD` — the day the money came in. */
  on: string;
  channel: 'ปลีก' | 'ขายส่ง';
  /** รับแทน Finnix — collected here, earned by another shop. */
  held: boolean;
  category: string;
  amount: number;
};

/** One priced line of a document, in the order it appears on it. */
type Weighted = { category: string; held: boolean; weight: number };

/** A payment, already reduced to the day its money arrived. */
export type PaidOn = { on: string; amount: number };

export type Share = { category: string; held: boolean; amount: number };

const satang = (n: number) => Math.round(n * 100) / 100;
const dayOf = (v: string | null | undefined) => (v ?? '').slice(0, 10);

/** Whole satang, so the shares of a payment add back to it exactly. */
const sat = (n: number) => Math.round(Number(n || 0) * 100);

/**
 * ตัดเงินที่รับมาเป็นรายการจริงทีละรายการ (ร้านขอ 4 ธ.ค. 2569).
 *
 * The document's priced lines are laid end to end — ฟิล์ม 6,000 occupies
 * 0–6,000, เครื่องเสียง 4,000 occupies 6,000–10,000 — and the payments are
 * applied in the order the money arrived, each one claiming the next stretch
 * of that run. A 5,000 deposit buys the film and nothing else; the 5,000 that
 * follows buys the sound system. Pay the lot at once and every line is
 * reported at its own price.
 *
 * `payments` must be in the order the money came in, oldest first, and must be
 * ALL of the document's payments — the allocator has no other way to know how
 * much of the job a later payment still has left to buy.
 *
 * Lines never merge before the split: ฟิล์มกรองแสง the branch sold and
 * ฟิล์มกรองแสง it is holding for another shop are two different sums that must
 * not be added together (0068). They merge after, per payment, on ชนิดสินค้า
 * AND on whose money it is.
 *
 * A refund (a negative payment) walks the cursor back the same way, so it
 * unsells the lines that were settled last rather than a slice of everything.
 */
export function allocatePayments(
  parts: Weighted[],
  payments: PaidOn[],
): { on: string; shares: Share[] }[] {
  const spans: { from: number; to: number; category: string; held: boolean }[] = [];
  let at = 0;
  for (const p of parts) {
    const w = sat(p.weight);
    if (w <= 0) continue;
    spans.push({
      from: at,
      to: at + w,
      category: p.category || UNSPECIFIED_CATEGORY,
      held: p.held,
    });
    at += w;
  }

  const out: { on: string; shares: Share[] }[] = [];
  let cursor = 0;
  for (const pay of payments) {
    const amount = sat(pay.amount);
    if (!amount) continue;
    const lo = Math.min(cursor, cursor + amount);
    const hi = Math.max(cursor, cursor + amount);
    const sign = amount < 0 ? -1 : 1;
    cursor += amount;

    const merged = new Map<string, Share>();
    const add = (category: string, held: boolean, n: number) => {
      const key = `${held ? 'held' : 'own'}|${category}`;
      const found = merged.get(key);
      if (found) found.amount += n;
      else merged.set(key, { category, held, amount: n });
    };
    let covered = 0;
    for (const s of spans) {
      const overlap = Math.min(hi, s.to) - Math.max(lo, s.from);
      if (overlap <= 0) continue;
      covered += overlap;
      add(s.category, s.held, sign * overlap);
    }
    /*
      เงินที่เกินรายการในใบ — an overpayment, or a refund past everything that
      was ever paid. It bought nothing on this document, so it gets a line of
      its own rather than quietly inflating whichever ชนิดสินค้า happens to be
      last. A document with no priced lines at all is a different question —
      there the money bought something nobody keyed, not something too much.
    */
    const rest = hi - lo - covered;
    if (rest > 0) add(spans.length ? OVERPAID_CATEGORY : UNSPECIFIED_CATEGORY, false, sign * rest);

    out.push({
      on: pay.on,
      shares: [...merged.values()].map((s) => ({ ...s, amount: s.amount / 100 })),
    });
  }
  return out;
}

/** Oldest money first — the order `allocatePayments` needs, and a stable sort. */
const inOrderPaid = (rows: PaidOn[]) =>
  [...rows]
    .filter((p) => p.on && p.amount)
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));

/** ค่าประกันที่รับเงินมาแล้วหนึ่งก้อน (0071). */
export type PolicyReceipt = {
  ticketId: string;
  shop: string;
  /** วันที่รับเงิน, `YYYY-MM-DD` — not the day the policy was sold. */
  on: string;
  amount: number;
};

export type ReceiptTicket = {
  id: string;
  shop: string;
  /** Kept for a caller that has no per-line answer; each line may say otherwise. */
  held: boolean;
  items: (Parameters<typeof itemNetPrice>[0] & { category?: string; held?: boolean })[];
  /** `on` is the payment's `paid_at`, `YYYY-MM-DD`. */
  payments: { amount: number; on: string }[];
};

export function ticketReceipts(
  tickets: ReceiptTicket[],
  /** ค่าประกันที่รับเงินแล้ว — each with the day and branch it arrived in. */
  policies: PolicyReceipt[],
): SalesReceipt[] {
  const lines: SalesReceipt[] = [];
  for (const t of tickets) {
    // A line with no answer of its own falls back to the ticket's, so a
    // caller that has not been taught about per-line kinds still works.
    const weights: Weighted[] = t.items.map((i) => ({
      category: i.category ?? '',
      held: i.held ?? t.held,
      weight: itemNetPrice(i),
    }));
    const paid = inOrderPaid(
      t.payments.map((p) => ({ on: dayOf(p.on), amount: Number(p.amount || 0) })),
    );
    for (const { on, shares } of allocatePayments(weights, paid)) {
      for (const share of shares) {
        lines.push({ sourceId: t.id, shop: t.shop, on, channel: 'ปลีก', ...share });
      }
    }
  }

  /*
    ค่าประกันเข้ายอดขายตามวันที่รับเงิน — และเป็นของสาขาที่ขายเสมอ, even on a
    job whose goods belong to Finnix, which is the rule โมดูลรายได้ applies to
    the policy line too.
  */
  for (const p of policies) {
    const amount = Number(p.amount || 0);
    const on = dayOf(p.on);
    if (!on || !amount) continue;
    lines.push({
      sourceId: p.ticketId,
      shop: p.shop,
      on,
      channel: 'ปลีก',
      held: false,
      category: INSURANCE_CATEGORY,
      amount: satang(amount),
    });
  }
  return lines;
}

export type ReceiptOrder = {
  id: string;
  shop: string;
  items: { name: string; qty: number; requestedPrice: number }[];
  payments: {
    amount: number;
    status?: string;
    paidAt?: string | null;
    clearedAt?: string | null;
  }[];
};

export function orderReceipts(
  orders: ReceiptOrder[],
  categoryOf: (productName: string) => string,
): SalesReceipt[] {
  const lines: SalesReceipt[] = [];
  for (const o of orders) {
    // ขายส่งไม่มีการรับแทน: a PO is raised by the branch that sells it.
    const weights: Weighted[] = o.items.map((it) => ({
      category: categoryOf(it.name) || UNSPECIFIED_CATEGORY,
      held: false,
      weight: Number(it.qty || 0) * Number(it.requestedPrice || 0),
    }));
    /*
      เฉพาะเงินที่เข้าแล้ว — a cheque still clearing has bought nothing yet, so
      it does not take a line and does not push the next payment further along
      the run. It will when it clears, on the day it clears.
    */
    const paid = inOrderPaid(
      o.payments
        .filter(isReceived)
        .map((p) => ({ on: dayOf(p.clearedAt || p.paidAt), amount: Number(p.amount || 0) })),
    );
    for (const { on, shares } of allocatePayments(weights, paid)) {
      for (const share of shares) {
        lines.push({ sourceId: o.id, shop: o.shop, on, channel: 'ขายส่ง', ...share });
      }
    }
  }
  return lines;
}

/** The day a receipt belongs to, as the period filter reads dates. */
export const receiptDate = (r: { on: string }) => new Date(`${r.on}T00:00:00`);

export const sumReceipts = (rows: { amount: number }[]) =>
  satang(rows.reduce((n, r) => n + r.amount, 0));
