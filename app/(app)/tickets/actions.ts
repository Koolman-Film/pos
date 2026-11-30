'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { reportActionError } from '@/lib/observability/reportError';
import { createClient } from '@/lib/supabase/server';
import { cleanPhones, samePhones } from '@/lib/domain/phone';
import {
  applyStockMovements,
  diffQtyMaps,
  sumQtyMaps,
  type QtyMap,
  type StockMovementResult,
} from '@/lib/stock/movements';
import { ticketPaid, ticketTotal } from '@/lib/domain/tickets';
import type { Database, Json } from '@/lib/types/database';

import { updateOptionListAction } from '../optionListActions';

// Addressed through Database['pos'] rather than the generated TablesInsert/
// TablesUpdate helpers: those derive their default schema from
// `Extract<keyof Database, 'public'>`, which is `never` for a pos-only codegen
// and silently degrades the row types to `unknown`.
type TicketInsert = Database['pos']['Tables']['tickets']['Insert'];
type TicketUpdate = Database['pos']['Tables']['tickets']['Update'];
import type { OptionListName, TicketSavePayload } from '@/components/tickets/types';
import { ticketRevenueKind } from '@/components/tickets/serialize';

export type SaveResult = {
  ok: boolean;
  error?: string;
  id?: string;
  /**
   * The save worked but some materials could not be deducted — the product was
   * renamed or removed since the usage was recorded. Not an error: the ticket is
   * saved. It is a message somebody has to read, because the alternative is
   * stock quietly drifting.
   */
  stockWarning?: string;
};

function stockWarningFor(result: StockMovementResult): string | undefined {
  const { unmatched, failed } = result;
  if (unmatched.length === 0) return undefined;
  // `failed`: the database refused, so nothing moved — not a missing product.
  // The detail is in the server log (lib/stock/movements.ts).
  const why = failed ? 'ระบบตัดสต็อกขัดข้อง กรุณาแจ้งผู้ดูแลระบบ' : 'ไม่พบสินค้าในสาขานี้';
  return `บันทึกใบงานแล้ว แต่ตัดสต็อกไม่ได้ ${unmatched.length} รายการ (${why}): ${unmatched.join(', ')}`;
}

const NOTHING_MOVED: StockMovementResult = { unmatched: [], failed: false };

/** A stock sync that threw rather than returning an error: nothing is known to have moved. */
function threwWhileMoving(delta: QtyMap, ticketId: string, e: unknown): StockMovementResult {
  console.error(`[stock] sync threw for ใบงาน ${ticketId}:`, e);
  return { unmatched: Object.keys(delta), failed: true };
}

/**
 * CORRECTION C2 — proxy auth is optimistic only; every server action re-checks.
 *
 * `getSessionContext()` IS the authorization check: it verifies the caller
 * against the Supabase auth server and redirects unauthenticated callers to
 * /login (it throws NEXT_REDIRECT, so it must not sit inside a try that swallows
 * it). We then re-check the exact capability the prototype gates the UI action
 * with — creating a ticket requires `canDo('list.createNew')` — because a client
 * can POST this action without ever rendering the button. RLS (Task 7) is the
 * backstop that scopes rows by shop, not the only check.
 */

// The list of valid option-list keys moved to lib/domain/optionLists.ts — it is
// shared with สต็อกสินค้า, บัญชี and ขายส่ง now, which have their own lists.

async function resolveRetailCustomerId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  name: string,
  phone: string,
): Promise<number | null> {
  if (!name.trim()) return null;
  /*
    Same name, same numbers — compared by the digits. The registry holds
    numbers typed before the no-dash rule, so an exact text match would
    miss "081-234-5678" for "0812345678" and quietly add the customer again
    the next time their old ticket was saved.
  */
  const { data: sameName } = await supabase
    .from('retail_customers')
    .select('id, phone')
    .eq('name', name);
  const existing = (sameName ?? []).find((c) => samePhones(c.phone, phone));
  if (existing) return existing.id;
  const { data: inserted } = await supabase
    .from('retail_customers')
    .insert({ name, phone: cleanPhones(phone) })
    .select('id')
    .single();
  return inserted?.id ?? null;
}

/**
 * Total actual usage per product currently STORED for a ticket.
 *
 * Must be read before `writeTicketChildren` deletes the rows, because it is the
 * "before" side of the stock delta. A brand-new ticket has no stored rows, so this
 * is `{}` and the whole recorded quantity counts as consumed.
 */
async function storedActualQty(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ticketId: string,
): Promise<QtyMap> {
  const { data } = await supabase
    .from('ticket_items')
    .select('actual_qty')
    .eq('ticket_id', ticketId);
  return sumQtyMaps((data ?? []).map((r) => r.actual_qty as QtyMap));
}

/**
 * Replace a ticket's items (with their positions) and payments, atomically.
 *
 * The form owns the complete list, so this is a wholesale replacement. It runs as
 * ONE database call — `save_ticket_children` (migration 0011) — rather than a
 * delete followed by a loop of inserts. That matters: the old version issued each
 * statement as its own transaction, so an insert failing part-way left the ticket
 * with some or none of its items and the previous values already deleted. Now
 * either the whole new set lands or nothing changes.
 *
 * RLS still applies — the function is `security invoker`.
 */
async function writeTicketChildren(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ticketId: string,
  p: TicketSavePayload,
) {
  const { error } = await supabase.rpc('save_ticket_children', {
    p_ticket_id: ticketId,
    p_items: p.items,
    p_payments: p.payments,
  });
  if (error) throw new Error(error.message);
}

/**
 * Move stock to match the actual quantities recorded on this ticket, and log it.
 *
 * The prototype credited the movement to the logged-in user and fell back to
 * `ระบบ (ใบงาน)` when there was none (:1416), so the same fallback applies here.
 * Stock movement must never fail a save that already succeeded — the ticket is the
 * record of what happened, and a stock row that could not be found is a data
 * problem to surface, not a reason to lose the technician's work. So this is
 * called after the write and its own failure is swallowed deliberately.
 *
 * It DOES return the product names it could not find, though. Skipping them in
 * silence is how a renamed product quietly stops being deducted; the caller puts
 * the names in the save result so somebody sees them.
 */
async function syncTicketStock(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ticketId: string,
  p: TicketSavePayload,
  before: QtyMap,
  userName: string,
): Promise<StockMovementResult> {
  const after = sumQtyMaps(p.items.map((it) => it.actualQty));
  const delta = diffQtyMaps(before, after);
  if (Object.keys(delta).length === 0) return NOTHING_MOVED;
  try {
    return await applyStockMovements(supabase, delta, {
      kind: 'ใบงาน',
      documentId: ticketId,
      by: userName || 'ระบบ (ใบงาน)',
      shopId: p.shop,
    });
  } catch (e) {
    // Non-fatal — see the note above — but never silent.
    return threwWhileMoving(delta, ticketId, e);
  }
}

/**
 * Put a deleted ticket's materials back, or take them out again on restore.
 *
 * Deleting a ticket used to leave the stock deducted: the job was cancelled,
 * the film went back on the shelf, and the system still counted it as used —
 * a shortfall that never came back and that nobody could trace to a deletion.
 *
 * `sign` is -1 to return and +1 to consume again, so restore is the exact
 * inverse of delete. Non-fatal like every other stock sync: the deletion
 * itself already succeeded and is the record of what happened.
 */
async function reverseTicketStock(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ticketId: string,
  shopId: string,
  sign: 1 | -1,
  userName: string,
): Promise<void> {
  const stored = await storedActualQty(supabase, ticketId);
  const delta: QtyMap = {};
  for (const [name, qty] of Object.entries(stored)) {
    if (qty) delta[name] = qty * sign;
  }
  if (Object.keys(delta).length === 0) return;
  try {
    await applyStockMovements(supabase, delta, {
      kind: sign === -1 ? 'ยกเลิกใบงาน' : 'กู้คืนใบงาน',
      documentId: ticketId,
      by: userName || 'ระบบ (ใบงาน)',
      shopId,
    });
  } catch (e) {
    // Intentionally non-fatal; see syncTicketStock. Logged, not shown: the
    // delete or restore has no save result to carry a warning in.
    threwWhileMoving(delta, ticketId, e);
  }
}

function ticketRow(p: TicketSavePayload, id: string, retailCustomerId: number | null) {
  return {
    id,
    shop_id: p.shop,
    retail_customer_id: retailCustomerId,
    customer_name: p.customer,
    phone: cleanPhones(p.phone),
    plate: p.plate,
    car_type: p.carType,
    brand: p.brand,
    model: p.model,
    color: p.color,
    service_type: p.serviceType,
    status: p.status,
    booking_channel: p.bookingChannel,
    // สรุปจากรายการ (0068): รับแทน only when every priced line is held, so the
    // things that read this column — the เงินรอคืน Finnix index, the report
    // filters — keep meaning what they meant when it was asked once per job.
    // Recomputed here and not taken on trust: this is a plain POST, and the
    // column is what the report filters and the tax guard read.
    revenue_kind: ticketRevenueKind(p.items, p.revenueKind),
    tech_by_category: p.techByCategory,
    drop_off_date: p.dropOffDate,
    pickup_date: p.pickupDate,
    extras: p.extras,
  };
}

export async function createTicket(p: TicketSavePayload): Promise<SaveResult> {
  const session = await getSessionContext();
  if (!session.canDo('list.createNew')) return { ok: false, error: 'ไม่มีสิทธิ์สร้างใบงานใหม่' };
  const supabase = await createClient();
  try {
    const retailId = await resolveRetailCustomerId(supabase, p.customer, p.phone);
    // The number is the database's to give (migration 0076): an empty id asks
    // the insert trigger for the next JT-<SHOP>-00000 under a per-branch lock,
    // counted over every ticket rather than a page of them.
    const { data: created, error } = await supabase
      .from('tickets')
      .insert(ticketRow(p, '', retailId) as unknown as TicketInsert)
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    const id = created.id;
    await writeTicketChildren(supabase, id, p);
    await supabase.from('ticket_status_history').insert({ ticket_id: id, status: p.status });
    // A new ticket has no stored quantities, so everything recorded is consumed.
    const moved = await syncTicketStock(supabase, id, p, {}, session.name);
    revalidatePath('/tickets');
    revalidatePath(`/tickets/${id}`);
    return { ok: true, id, stockWarning: stockWarningFor(moved) };
  } catch (e) {
    reportActionError('tickets.createTicket', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
  }
}

/**
 * Is this ticket a closed record — ส่งมอบแล้ว and paid in full?
 *
 * Evaluated here rather than in SQL because `lib/domain/tickets.ts` already owns
 * the percent/amount discount maths; a second copy in a trigger would be free to
 * disagree with the totals the rest of the app shows. Migration 0017 enforces
 * the resulting flag, which is the part that has to be un-walk-around-able.
 */
/**
 * ใบงานนี้ชำระครบจนล็อกได้หรือยัง — นับเฉพาะค่าสินค้า.
 *
 * ค่าประกันไม่นับ: it has its own payment (0071) and is often bought weeks
 * after the job closed, so a ticket that was genuinely settled for its goods
 * must still be able to close (ร้านแจ้ง 26 ก.ย. 2569).
 */
function shouldLock(p: TicketSavePayload): boolean {
  if (p.status !== 'ส่งมอบแล้ว') return false;
  const forTotals = {
    items: p.items.map((i) => ({
      soldPrice: i.soldPrice,
      discountType: (i.discountType ?? undefined) as 'percent' | 'amount' | undefined,
      discountValue: i.discountValue ?? undefined,
    })),
    payments: p.payments.map((pay) => ({ amount: pay.amount })),
  };
  const total = ticketTotal(forTotals);
  return total > 0 && ticketPaid(forTotals) >= total;
}

export async function updateTicket(p: TicketSavePayload): Promise<SaveResult> {
  // Editing an existing ticket is not separately capability-gated in the
  // prototype; authentication (via getSessionContext) plus RLS shop-scoping is
  // the boundary. getSessionContext still runs first per C2.
  const session = await getSessionContext();
  const supabase = await createClient();
  try {
    const retailId = await resolveRetailCustomerId(supabase, p.customer, p.phone);
    // Read the stored quantities BEFORE writeTicketChildren deletes the rows.
    const before = await storedActualQty(supabase, p.id);
    const { id, ...cols } = ticketRow(p, p.id, retailId);
    const { error } = await supabase
      .from('tickets')
      .update(cols as unknown as TicketUpdate)
      .eq('id', id);
    if (error) throw new Error(error.message);
    await writeTicketChildren(supabase, p.id, p);
    const moved = await syncTicketStock(supabase, p.id, p, before, session.name);
    // Closing the ticket is the LAST thing that happens, after the children are
    // written — `save_ticket_children` refuses to touch a locked ticket, so
    // setting the flag any earlier would block the same save that sets it.
    if (shouldLock(p)) {
      await supabase
        .from('tickets')
        .update({ locked: true } as unknown as TicketUpdate)
        .eq('id', p.id);
    }
    revalidatePath('/tickets');
    revalidatePath(`/tickets/${p.id}`);
    return { ok: true, id: p.id, stockWarning: stockWarningFor(moved) };
  } catch (e) {
    reportActionError('tickets.updateTicket', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
  }
}

export async function saveTicket(p: TicketSavePayload): Promise<SaveResult> {
  return p.isNew ? createTicket(p) : updateTicket(p);
}

export async function updateTicketStatus(ticketId: string, newStatus: string): Promise<void> {
  await getSessionContext(); // C2: authenticate before mutating
  const supabase = await createClient();
  const { error } = await supabase.from('tickets').update({ status: newStatus }).eq('id', ticketId);
  if (error) throw new Error(error.message);
  await supabase.from('ticket_status_history').insert({ ticket_id: ticketId, status: newStatus });
  revalidatePath('/tickets');
  revalidatePath(`/tickets/${ticketId}`);
  // The dashboard's recent-jobs list carries this same status dropdown (C13), and
  // its status bars and job calendar are derived from status too, so a change made
  // there has to invalidate it or the row snaps back to the stale value.
  revalidatePath('/dashboard');
}

/**
 * ลบใบงาน — a soft delete (migration 0013). The row keeps its job number and all
 * its children; it simply stops appearing in the lists. `list.restore` holders
 * see it in the bin and can put it back.
 *
 * The capability is re-checked here per C2 AND enforced by a trigger in the
 * database, because `tickets_rw` lets any shop member update the row.
 */
export async function deleteTicket(ticketId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('list.delete')) return { ok: false, error: 'ไม่มีสิทธิ์ลบใบงาน' };
  const supabase = await createClient();
  const { data: ticket } = await supabase
    .from('tickets')
    .select('shop_id')
    .eq('id', ticketId)
    .maybeSingle();

  const { error } = await supabase
    .from('tickets')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: session.userId,
    } as unknown as TicketUpdate)
    .eq('id', ticketId)
    .is('deleted_at', null);
  if (error) return { ok: false, error: error.message };

  // The job is off; its materials go back on the shelf.
  if (ticket?.shop_id) {
    await reverseTicketStock(supabase, ticketId, ticket.shop_id, -1, session.name);
  }
  revalidatePath('/tickets');
  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath('/dashboard');
  return { ok: true };
}

/**
 * A one-minute signed URL for a slip or QC photo on a ticket.
 *
 * The `ticket-attachments` bucket is private (migration 0018), so this is the
 * only way to open one. Authentication is re-checked here per C2 and storage
 * RLS checks the `list` nav again when the URL is redeemed.
 */
export async function getTicketAttachmentUrl(
  path: string,
): Promise<{ url?: string; error?: string }> {
  await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from('ticket-attachments')
    .createSignedUrl(path, 60);
  if (error) return { error: error.message };
  return { url: data?.signedUrl };
}

/**
 * บันทึกเฉพาะ ข้อมูลเพิ่มเติม (extras) — the one part of a ticket that stays open
 * after it is closed.
 *
 * A delivered-and-paid ticket is frozen so its numbers cannot move (migration
 * 0017), but the job itself carries on: the car comes back for service, and the
 * customer may take ประกัน afterwards (its own record — see saveInsurancePolicy).
 * Those live in ข้อมูลเพิ่มเติม, so that
 * block alone stays editable — through this action, which can write nothing
 * else. `save_ticket_extras` and the lock trigger enforce that in the database;
 * this function only decides WHO may call it.
 */
export async function saveTicketExtras(input: {
  ticketId: string;
  extras: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขใบงาน' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('save_ticket_extras', {
    p_ticket_id: input.ticketId,
    p_extras: input.extras as Json,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/tickets');
  revalidatePath(`/tickets/${input.ticketId}`);
  return { ok: true };
}

/**
 * บันทึกเฉพาะ ข้อมูลของช่าง — ใช้ได้แม้ใบงานปิดแล้ว (migration 0066).
 *
 * The other narrow write a closed ticket accepts. The technician's part of the
 * job is often finished after the customer has paid and gone: the car left on
 * Friday, the numbers for what came off the roll are written down on Monday.
 * `save_ticket_tech` can reach the QC fields, the per-category technicians and
 * each item's actual quantity, and nothing else — no price, no payment, not the
 * lock itself — so this action only decides WHO may call it.
 *
 * Stock moves here exactly as it does on a full save: the stored totals are read
 * first, the difference is applied afterwards, and a product that no longer
 * exists in this branch comes back as a warning rather than failing the save.
 */
export async function saveTicketTech(input: {
  ticketId: string;
  shop: string;
  extras: Record<string, unknown>;
  techByCategory: Record<string, string[]>;
  /** One map per ticket item, in the order the form loaded them. */
  actualQty: QtyMap[];
  /** ในจำนวนข้างบน เป็นของงานแก้เท่าไหร่ — รูปร่างและลำดับเดียวกัน (0091). */
  reworkQty?: QtyMap[];
}): Promise<SaveResult> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขใบงาน' };
  const supabase = await createClient();

  // Before the write, like updateTicket — this is the other side of the delta.
  const before = await storedActualQty(supabase, input.ticketId);
  const { error } = await supabase.rpc('save_ticket_tech', {
    p_ticket_id: input.ticketId,
    p_extras: input.extras as Json,
    p_tech_by_category: input.techByCategory as Json,
    p_actual_qty: input.actualQty as Json,
    /*
      สต็อกไม่ขยับตามตัวนี้ — มันเป็นการอธิบายยอดเดิมว่าส่วนไหนเป็นของงานแก้
      ไม่ใช่ของที่ตัดเพิ่ม `delta` ข้างล่างจึงยังอ่านจาก actualQty ตัวเดียว
    */
    p_rework_qty: (input.reworkQty ?? []) as Json,
  });
  if (error) return { ok: false, error: error.message };

  let moved: StockMovementResult = NOTHING_MOVED;
  const delta = diffQtyMaps(before, sumQtyMaps(input.actualQty));
  if (Object.keys(delta).length > 0) {
    try {
      moved = await applyStockMovements(supabase, delta, {
        kind: 'ใบงาน',
        documentId: input.ticketId,
        by: session.name || 'ระบบ (ใบงาน)',
        shopId: input.shop,
      });
    } catch (e) {
      // Non-fatal, for the reason syncTicketStock gives: the technician's work
      // is already saved and losing it would be the worse outcome.
      moved = threwWhileMoving(delta, input.ticketId, e);
    }
  }

  revalidatePath('/tickets');
  revalidatePath(`/tickets/${input.ticketId}`);
  revalidatePath('/stock');
  return { ok: true, id: input.ticketId, stockWarning: stockWarningFor(moved) };
}

/**
 * เลขที่เอกสาร PEAK ของแต่ละรายการ — บันทึกทันทีที่พิมพ์ (migration 0073).
 *
 * Its own action, and allowed on a CLOSED ticket, because the number arrives
 * from the accounts days after the car has gone and the ticket has locked
 * itself. `save_ticket_item_finnix_docs` can reach that one column on the
 * ticket's own lines and nothing else, so this only decides WHO may call it.
 */
export async function saveTicketItemFinnixDocs(input: {
  ticketId: string;
  /** One per ticket item, in the order the form loaded them. */
  docNos: string[];
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขใบงาน' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('save_ticket_item_finnix_docs', {
    p_ticket_id: input.ticketId,
    p_docs: input.docNos as unknown as Json,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/tickets');
  revalidatePath(`/tickets/${input.ticketId}`);
  revalidatePath('/revenue');
  return { ok: true };
}

/**
 * บัญชีรับชำระบนใบเสนอราคา (migration 0062) — saved the moment it is picked.
 *
 * On its own rather than with บันทึกใบงาน: somebody picks the account and
 * prints the quotation, and nothing else on the form has changed — asking them
 * to save the whole ticket for it would lose the choice every time they did
 * not. The database checks the account is this branch's; this checks who.
 */
export async function setTicketPayAccount(input: {
  ticketId: string;
  accountId: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขใบงาน' };
  const supabase = await createClient();
  const { error } = await supabase
    .from('tickets')
    .update({ pay_to_account_id: input.accountId })
    .eq('id', input.ticketId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/tickets/${input.ticketId}`);
  return { ok: true };
}

/**
 * ปลดล็อกใบงาน — reopen a closed ticket for editing, gated on `list.unlock`
 * (admin). The ticket re-locks by itself on the next save if it still qualifies,
 * so this is "let me fix this one thing", not a permanent switch.
 */
export async function unlockTicket(ticketId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('list.unlock')) return { ok: false, error: 'ไม่มีสิทธิ์ปลดล็อกใบงาน' };
  const supabase = await createClient();
  const { error } = await supabase
    .from('tickets')
    .update({ locked: false } as unknown as TicketUpdate)
    .eq('id', ticketId);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/tickets');
  revalidatePath(`/tickets/${ticketId}`);
  return { ok: true };
}

/** กู้คืนใบงาน — the other half of `deleteTicket`, gated on `list.restore`. */
export async function restoreTicket(ticketId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('list.restore')) return { ok: false, error: 'ไม่มีสิทธิ์กู้คืนใบงาน' };
  const supabase = await createClient();
  const { data: ticket } = await supabase
    .from('tickets')
    .select('shop_id')
    .eq('id', ticketId)
    .maybeSingle();

  const { error } = await supabase
    .from('tickets')
    .update({ deleted_at: null, deleted_by: null } as unknown as TicketUpdate)
    .eq('id', ticketId)
    .not('deleted_at', 'is', null);
  if (error) return { ok: false, error: error.message };

  // Back on: the materials are consumed again, exactly as before.
  if (ticket?.shop_id) {
    await reverseTicketStock(supabase, ticketId, ticket.shop_id, 1, session.name);
  }
  revalidatePath('/tickets');
  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath('/dashboard');
  return { ok: true };
}

/**
 * Persist an admin-managed option list (the `Managed*` pickers' `setOptions`).
 * Full-list replace for a `list_key`: the picker owns the complete value list.
 * Only shop-global lists (shop_id null) are managed here, matching the seed.
 */
/**
 * Kept as the ticket module's own entry point (TicketDetail types its prop as
 * `OptionListName`), but the write itself lives in one place now — สต็อกสินค้า,
 * บัญชี and ขายส่ง need exactly the same thing and used to do none of it.
 */
export async function updateOptionList(
  listKey: OptionListName,
  values: string[],
): Promise<{ ok: boolean; error?: string }> {
  return updateOptionListAction(listKey, values);
}

/**
 * ข้อมูลนิติบุคคล for a tax invoice — "บันทึกข้อมูลนี้ไว้ใช้ครั้งถัดไป".
 *
 * The button said exactly that and did not do it: the buyer went into React
 * state and was gone on reload, so the same company's address and tax id got
 * retyped for every invoice.
 *
 * Gated on the Book งาน nav rather than a capability of its own — anyone who can
 * reach the ticket and issue the document is the person who has these details in
 * front of them.
 */
export async function saveCorporateBuyer(input: {
  name: string;
  address: string;
  taxId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์บันทึกข้อมูลนิติบุคคล' };

  const name = input.name.trim();
  if (!name) return { ok: false, error: 'กรุณากรอกชื่อนิติบุคคลก่อนบันทึก' };
  const row = { name, address: input.address.trim(), tax_id: input.taxId.trim() };

  const supabase = await createClient();
  try {
    // The picker keys buyers by name, so saving the same company twice has to
    // update it rather than leave two rows the dropdown cannot tell apart.
    const { data: existing } = await supabase
      .from('corporate_buyers')
      .select('id')
      .eq('name', name)
      .limit(1)
      .maybeSingle();
    const { error } = existing?.id
      ? await supabase.from('corporate_buyers').update(row).eq('id', existing.id)
      : await supabase.from('corporate_buyers').insert(row);
    if (error) throw new Error(error.message);
    revalidatePath('/tickets');
    return { ok: true };
  } catch (e) {
    reportActionError('tickets.saveCorporateBuyer', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
  }
}

/**
 * รุ่นรถ → ยี่ห้อ + ประเภทรถ, so the next ticket for the same model fills those
 * two in by itself. The form has always taught this registry; it just taught it
 * to a React array that lived until the page reloaded.
 *
 * Keyed on the model name, case-insensitively, which is how `onModelChange`
 * looks it up.
 */
export async function saveCarModel(input: {
  model: string;
  brand: string;
  carType: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์บันทึกทะเบียนรุ่นรถ' };

  const model = input.model.trim();
  const brand = input.brand.trim();
  const carType = input.carType.trim();
  // A half-filled row would autofill blanks over a later ticket's real values.
  if (!model || !brand || !carType) return { ok: true };

  const supabase = await createClient();
  try {
    const { data: existing } = await supabase
      .from('car_models')
      .select('id')
      .ilike('model', model)
      .limit(1)
      .maybeSingle();
    const { error } = existing?.id
      ? await supabase.from('car_models').update({ brand, car_type: carType }).eq('id', existing.id)
      : await supabase.from('car_models').insert({ model, brand, car_type: carType });
    if (error) throw new Error(error.message);
    revalidatePath('/tickets');
    return { ok: true };
  } catch (e) {
    reportActionError('tickets.saveCarModel', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
  }
}

/**
 * บันทึกใบเซอร์วิส — one visit the car actually made (migration 0020).
 *
 * The visit and its ten จุดพิเศษ rows go through `save_service_visit` in a single
 * call, so a visit can never be stored without the points written on it, and a
 * NEW visit takes its `visit_no` under a lock rather than from a number the
 * browser guessed — two people filing at once get 3 and 4, not two 3s.
 *
 * A LOCKED ticket is fine here: a car comes back to be serviced long after it
 * was delivered and paid for, and the lock is there to stop the MONEY moving,
 * not to stop the shop recording what it did afterwards.
 */
export async function saveServiceVisit(input: {
  id?: number;
  ticketId: string;
  visit: Record<string, unknown>;
  points: { seq: number; position: string; detail: string; note: string }[];
  /** เคลมประกันในการเซอร์วิสครั้งนี้ (0059); null = the visit does not use the cover. */
  claim?: { policyId: number; bigUsed: number; smallUsed: number; detail: string } | null;
}): Promise<{ ok: boolean; error?: string; id?: number }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  // The Book งาน nav is the gate, the same one that lets someone edit the ticket
  // at all — there is no separate "edit" capability, only createNew/delete/
  // restore/unlock/printSheet.
  if (!session.hasNav('list')) {
    return { ok: false, error: 'ไม่มีสิทธิ์บันทึกใบเซอร์วิส' };
  }

  const supabase = await createClient();
  try {
    const { data: ticket } = await supabase
      .from('tickets')
      .select('id')
      .eq('id', input.ticketId)
      .maybeSingle();
    if (!ticket) return { ok: false, error: 'ไม่พบใบงานนี้' };
    // `p_id` is nullable in SQL — a null means "issue the next visit_no" — but
    // the generated Args type has no way to express that, hence the cast.
    const { data, error } = await supabase.rpc('save_service_visit', {
      p_id: (input.id ?? null) as number,
      p_ticket_id: input.ticketId,
      p_visit: input.visit as Json,
      p_points: input.points as unknown as Json,
      // The cover is checked in the database, where it cannot be walked around.
      p_claim: (input.claim ?? null) as unknown as Json,
    });
    if (error) throw new Error(error.message);
    revalidatePath('/tickets');
    revalidatePath('/dashboard');
    return { ok: true, id: (data as number) ?? undefined };
  } catch (e) {
    reportActionError('tickets.saveServiceVisit', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
  }
}

/**
 * Removes a recorded visit. The points cascade with it.
 *
 * Deliberately NOT renumbering the visits after it: "ครั้งที่ 3" is what was
 * printed and handed to a customer, and shuffling the ones above it down would
 * make every sheet already in a folder disagree with the system.
 */
export async function deleteServiceVisit(id: number): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('list.delete')) {
    return { ok: false, error: 'ไม่มีสิทธิ์ลบใบเซอร์วิส (เฉพาะผู้ที่ลบใบงานได้)' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('service_visits').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/tickets');
  return { ok: true };
}

/**
 * บันทึกกรมธรรม์ประกัน พร้อมการเคลมทั้งหมดในครั้งเดียว.
 *
 * No `locked` check, unlike everything else that writes to a ticket: ประกัน is
 * routinely bought months after delivery, and a policy is not part of the
 * ticket's numbers — it carries its own `soldAt`, which is the date the revenue
 * belongs to. That is the whole reason it is a record of its own.
 */
export async function saveInsurancePolicy(input: {
  id?: number;
  ticketId: string;
  policy: Record<string, unknown>;
  claims: Record<string, unknown>[];
}): Promise<{ ok: boolean; error?: string; id?: number }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์บันทึกประกัน' };

  const supabase = await createClient();
  try {
    // `p_id` is nullable in SQL — null means "issue a new policy" — but the
    // generated Args type cannot express that, hence the cast.
    const { data, error } = await supabase.rpc('save_insurance_policy', {
      p_id: (input.id ?? null) as number,
      p_ticket_id: input.ticketId,
      p_policy: input.policy as Json,
      p_claims: input.claims as unknown as Json,
    });
    if (error) throw new Error(error.message);
    revalidatePath('/tickets');
    revalidatePath('/dashboard');
    return { ok: true, id: (data as number) ?? undefined };
  } catch (e) {
    reportActionError('tickets.saveInsurancePolicy', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกประกันไม่สำเร็จ' };
  }
}

/** ลบกรมธรรม์ — the claims cascade with it. Same gate as deleting a ใบเซอร์วิส. */
export async function deleteInsurancePolicy(id: number): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('list.delete')) {
    return { ok: false, error: 'ไม่มีสิทธิ์ลบประกัน (เฉพาะผู้ที่ลบใบงานได้)' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('insurance_policies').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/tickets');
  revalidatePath('/dashboard');
  return { ok: true };
}

/**
 * บันทึกว่าออกเอกสารการเงินให้ลูกค้าแล้ว (migration 0024).
 *
 * Issuing a ใบเสร็จ or a ใบกำกับภาษี used to be a print and nothing more — the
 * type and the buyer's นิติบุคคล details lived in React state until the screen
 * closed. Nobody could answer "which sales did we issue a tax invoice for",
 * which is the question the accountant asks every month, so โมดูลรายได้ reads
 * this table.
 *
 * Called on the way to the printer. A failure must not stop the print: the
 * document is what the customer is standing there waiting for, and a missing
 * row is a reporting gap, not a lost sale.
 */
export async function recordTicketDocument(input: {
  ticketId: string;
  docType: string;
  docNo: string;
  buyerName: string;
  buyerTaxId: string;
  buyerAddress: string;
  amount: number;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์ออกเอกสาร' };
  const supabase = await createClient();

  /*
    ใบกำกับภาษีออกไม่ได้ถ้าใบงานเป็น "รับแทน Finnix" (migration 0031).

    The ticket screen hides the button, but the button is not the rule: this is
    a Server Action, and any client can POST to it without ever rendering that
    screen. A tax invoice asserts that THIS shop made the sale, so issuing one
    for money it is only holding would put a document into its tax position for
    revenue it never earned — checked here, against the stored ticket.
  */
  if (input.docType === 'ใบกำกับภาษี/ใบเสร็จรับเงิน') {
    const { data: ticket } = await supabase
      .from('tickets')
      .select('revenue_kind, shop_id, ticket_items(revenue_kind)')
      .eq('id', input.ticketId)
      .maybeSingle();
    /*
      ใบกำกับภาษีออกให้เฉพาะรายได้ของสาขา (ร้านแจ้ง 25 ก.ย. 2569).

      The document itself carries the branch's lines and total only, so a MIXED
      job is fine — Finnix's lines are simply not on it. What is refused is a
      job with nothing of the branch's on it at all, which has nothing to
      invoice. Read from the LINES, which is where the answer lives (0068).
    */
    const docLines = ticket?.ticket_items ?? [];
    const nothingOfOurs =
      docLines.length > 0
        ? docLines.every((i) => i.revenue_kind === 'รับแทน')
        : ticket?.revenue_kind === 'รับแทน';
    if (nothingOfOurs) {
      return {
        ok: false,
        error: 'ใบงานนี้ไม่มีรายการที่เป็นรายได้ของสาขา จึงออกใบกำกับภาษีไม่ได้',
      };
    }

    /*
      …and the branch has to be registered for VAT (migration 0035).

      Only เชียงใหม่ is today. A tax invoice from a branch with no registration
      is a document asserting a registration that does not exist — found by an
      auditor months later, on paper already in a customer’s hands.
    */
    const { data: info } = await supabase
      .from('shop_info')
      .select('vat_registered')
      .eq('shop_id', ticket?.shop_id ?? '')
      .maybeSingle();
    if (!info?.vat_registered) {
      return {
        ok: false,
        error: 'สาขานี้ไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม จึงออกใบกำกับภาษีไม่ได้',
      };
    }
  }

  const { error } = await supabase.rpc('record_ticket_document', {
    p_ticket_id: input.ticketId,
    p_doc_type: input.docType,
    p_doc_no: input.docNo,
    p_buyer_name: input.buyerName,
    p_buyer_tax_id: input.buyerTaxId,
    p_buyer_address: input.buyerAddress,
    p_amount: input.amount,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/revenue');
  return { ok: true };
}

/** ความยาวสูงสุดของหนึ่งข้อความ — ยาวกว่านี้คือเอกสาร ไม่ใช่ข้อความ */
const MEMO_MAX = 2000;

/**
 * เพิ่มหนึ่งข้อความใน MEMO ของใบงาน (migration 0082).
 *
 * ไม่ผ่านปุ่มบันทึกใบงาน และไม่ติดด่านล็อก — MEMO ไม่ใช่ตัวเลขของใบงาน มันคือ
 * บทสนทนาเรื่องใบงาน ซึ่งยังเกิดขึ้นหลังปิดงานแล้วได้ตามปกติ
 *
 * ชื่อคนเขียนกับเวลาไม่ได้ส่งมาจากที่นี่โดยตั้งใจ ฐานข้อมูลประทับเอง (trigger
 * `stamp_ticket_memo`) — ถ้าค่าที่ตอบว่า "ใครพิมพ์" มาจาก action ที่ client
 * เรียกได้ ก็แปลว่าใครก็พิมพ์แทนคนอื่นได้
 */
export async function addTicketMemo(input: {
  ticketId: string;
  body: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext(); // C2: authenticate before mutating
  // Same gate as everything else on the ticket screen: seeing Book งาน is what
  // lets someone work on a ticket at all.
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์เขียน MEMO' };

  const body = input.body.trim();
  if (!body) return { ok: false, error: 'ยังไม่ได้พิมพ์ข้อความ' };
  if (body.length > MEMO_MAX) {
    return { ok: false, error: `ข้อความยาวเกิน ${MEMO_MAX} ตัวอักษร` };
  }

  const supabase = await createClient();
  try {
    // RLS scopes the insert to the caller's shops; this is only here so a
    // mistyped id comes back as a sentence rather than a policy violation.
    const { data: ticket } = await supabase
      .from('tickets')
      .select('id')
      .eq('id', input.ticketId)
      .maybeSingle();
    if (!ticket) return { ok: false, error: 'ไม่พบใบงานนี้' };

    const { error } = await supabase
      .from('ticket_memos')
      .insert({ ticket_id: input.ticketId, body });
    if (error) throw new Error(error.message);
    revalidatePath(`/tickets/${input.ticketId}`);
    return { ok: true };
  } catch (e) {
    reportActionError('tickets.addTicketMemo', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึก MEMO ไม่สำเร็จ' };
  }
}

/**
 * ลบข้อความ MEMO หนึ่งข้อความ.
 *
 * ใครลบได้ถูกตัดสินใน RLS (เจ้าของข้อความ หรือแอดมิน) ไม่ใช่ที่นี่ — ฝั่งนี้
 * รู้แค่ว่าแถวหายไปหรือไม่หาย ซึ่งเป็นคำตอบเดียวกันทั้งกรณี "ไม่มีสิทธิ์" และ
 * "ลบไปแล้ว" จึงไม่บอกต่างกัน
 *
 * แก้ข้อความไม่ได้เลย (ฐานข้อมูลถอนสิทธิ์ update ไว้): ข้อความที่คนอื่นอ่านไป
 * แล้วถูกแก้ทีหลังโดยไม่มีร่องรอย ทำให้ทั้งเส้นเชื่อถือไม่ได้
 */
export async function deleteTicketMemo(input: {
  id: number;
  ticketId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.hasNav('list')) return { ok: false, error: 'ไม่มีสิทธิ์ลบ MEMO' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('ticket_memos')
    .delete()
    .eq('id', input.id)
    .eq('ticket_id', input.ticketId)
    .select('id');
  if (error) return { ok: false, error: error.message };
  if ((data ?? []).length === 0) {
    return { ok: false, error: 'ลบไม่ได้ — ลบได้เฉพาะข้อความของตัวเอง' };
  }
  revalidatePath(`/tickets/${input.ticketId}`);
  return { ok: true };
}
