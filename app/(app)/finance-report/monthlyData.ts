import { notFound } from 'next/navigation';

import { getSessionContext } from '@/lib/auth/session';
import { branchShare, finnixShare, type ItemShare } from '@/lib/domain/finnixShare';
import {
  monthOf,
  previousMonth,
  shopMonth,
  summarizeMonth,
  type ExpenseRow,
  type MonthKey,
  type MonthSummary,
  type Receipt,
  type SaleDoc,
} from '@/lib/domain/monthlyFinance';
import { orderTotal } from '@/lib/domain/orders';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { createClient } from '@/lib/supabase/server';

/**
 * รายงานการเงินรายเดือน — อ่านข้อมูลและคำนวณบนเซิร์ฟเวอร์
 * (docs/DESIGN-monthly-finance-report.md).
 *
 * กฎทั้งหมดอยู่ใน `lib/domain/monthlyFinance.ts` ซึ่งเป็นฟังก์ชันล้วนและมีเทสต์
 * ไฟล์นี้มีหน้าที่เดียวคือแปลงแถวในฐานข้อมูลให้เป็นรูปที่กฎพวกนั้นรับ — ตรรกะ
 * ที่หลุดมาอยู่ในไฟล์นี้ จะเป็นตรรกะที่ไม่มีเทสต์
 *
 * กรองสาขาด้วย RLS เหมือนทุกหน้า และกรองซ้ำด้วยสาขาที่ผู้ใช้เลือกบนหน้าจอ
 */

const DAY = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');
const num = (v: unknown) => Number(v ?? 0);

/** สถานะที่แปลว่างานถึงมือลูกค้าแล้ว. */
const DELIVERED = 'ส่งมอบแล้ว';
const TAX_INVOICE = 'ใบกำกับภาษี/ใบเสร็จรับเงิน';

export type MonthlyReportProps = {
  month: MonthKey;
  /** สาขาที่เลือกอยู่ — ว่าง = ทุกสาขาที่เข้าถึงได้. */
  shopIds: string[];
  shops: { id: string; name: string }[];
  /** แยกคอลัมน์รายสาขา แทนการรวมเป็นยอดเดียว. */
  split: boolean;
  now: MonthSummary;
  prev: MonthSummary;
  /** สรุปรายสาขาของเดือนนี้ — ใช้ตอนแยกคอลัมน์. */
  byShop: { shop: string; name: string; summary: MonthSummary }[];
  /** เดือนนี้ยังไม่จบ — เทียบกับเดือนก่อนเต็มเดือนแล้วจะ "ตก" เสมอ. */
  partialMonth: boolean;
};

export async function loadMonthlyReport(
  sp: Record<string, string | string[] | undefined>,
): Promise<MonthlyReportProps> {
  const session = await getSessionContext();
  if (!session.hasNav('dailyReport')) notFound();

  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? '';
  };
  const thisMonth = shopMonth();
  const month = /^\d{4}-\d{2}$/.test(one('m')) && one('m') <= thisMonth ? one('m') : thisMonth;
  const prevMonth = previousMonth(month);
  const split = one('split') === '1';

  const supabase = await createClient();

  const [{ data: shopRows }, { data: optionRows }, ticketRows, orderRows, expenseRows] =
    await Promise.all([
      supabase.from('shops').select('id, name').order('sort_order'),
      supabase
        .from('option_lists')
        .select('value, group_name')
        .eq('list_key', 'expense_categories'),
      fetchAllRows(
        (from, to) =>
          supabase
            .from('tickets')
            .select(
              'id, shop_id, status, revenue_kind, pickup_date, ' +
                'ticket_items(category, sold_price, discount_type, discount_value, revenue_kind, finnix_amount), ' +
                'ticket_payments(amount, paid_at), ' +
                'ticket_status_history(status, changed_at), ' +
                'ticket_documents(doc_type)',
            )
            .is('deleted_at', null)
            .order('id')
            .range(from, to),
        'tickets',
      ),
      fetchAllRows(
        (from, to) =>
          supabase
            .from('orders')
            .select(
              'id, shop_id, delivered_at, ' +
                'order_items(uid, name, qty, requested_price), ' +
                'order_returns(item_name, item_uid, qty), ' +
                'order_adjustments(amount, status), ' +
                'order_payments(amount, paid_at, cleared_at, bounced_at, is_cheque)',
            )
            .is('deleted_at', null)
            .order('id')
            .range(from, to),
        'orders',
      ),
      fetchAllRows(
        (from, to) =>
          supabase
            .from('expenses')
            .select('shop_id, category, amount, status, paid_at, due_at, expense_kind')
            .order('id')
            .range(from, to),
        'expenses',
      ),
    ]);

  const allShops = (shopRows ?? []).map((s) => ({ id: s.id as string, name: s.name as string }));
  const picked = one('shop')
    .split('~')
    .map((s) => s.trim())
    .filter(Boolean);
  const shopIds = picked.length ? picked.filter((s) => allShops.some((x) => x.id === s)) : [];
  const inScope = (shop: string) => shopIds.length === 0 || shopIds.includes(shop);

  const groups: Record<string, string> = Object.fromEntries(
    (optionRows ?? []).map((o) => [o.value as string, (o.group_name as string) ?? '']),
  );
  const groupOf = (c: string) => groups[c] ?? '';

  /* ───────── ต้นทุนวัสดุต่อใบงาน (0027) ───────── */
  const costByTicket = await loadTicketCosts(supabase);

  const docs: SaleDoc[] = [];
  for (const t of (ticketRows ?? []) as unknown as TicketRow[]) {
    if (!inScope(t.shop_id)) continue;
    docs.push(ticketDoc(t, costByTicket.get(t.id) ?? 0));
  }
  for (const o of (orderRows ?? []) as unknown as OrderRow[]) {
    if (!inScope(o.shop_id)) continue;
    docs.push(orderDoc(o, costByTicket.get(o.id) ?? 0));
  }

  const expenses: ExpenseRow[] = ((expenseRows ?? []) as unknown as ExpenseRaw[])
    .filter((e) => inScope(e.shop_id))
    .map((e) => ({
      paidOn: DAY(e.paid_at),
      dueOn: DAY(e.due_at),
      category: e.category ?? '',
      amount: num(e.amount),
      shop: e.shop_id,
      status: e.status ?? '',
      // "จ่ายแทน Finnix" เป็นลูกหนี้ ไม่ใช่ค่าใช้จ่ายของสาขา (0032)
      paidForFinnix: (e.expense_kind ?? '') !== 'ค่าใช้จ่าย',
    }));

  const byShop = split
    ? (shopIds.length ? allShops.filter((s) => shopIds.includes(s.id)) : allShops).map((s) => ({
        shop: s.id,
        name: s.name,
        summary: summarizeMonth({
          docs: docs.filter((d) => d.shop === s.id),
          expenses: expenses.filter((e) => e.shop === s.id),
          month,
          groupOf,
        }),
      }))
    : [];

  return {
    month,
    shopIds,
    shops: allShops,
    split,
    now: summarizeMonth({ docs, expenses, month, groupOf }),
    prev: summarizeMonth({ docs, expenses, month: prevMonth, groupOf }),
    byShop,
    partialMonth: month === thisMonth,
  };
}

/* ───────────────────────── แปลงแถวเป็น SaleDoc ───────────────────────── */

type ItemRow = {
  category: string | null;
  sold_price: number | string | null;
  discount_type: string | null;
  discount_value: number | string | null;
  revenue_kind: string | null;
  finnix_amount: number | string | null;
};

type TicketRow = {
  id: string;
  shop_id: string;
  status: string | null;
  revenue_kind: string | null;
  pickup_date: string | null;
  ticket_items: ItemRow[] | null;
  ticket_payments: { amount: number | string | null; paid_at: string | null }[] | null;
  ticket_status_history: { status: string; changed_at: string }[] | null;
  ticket_documents: { doc_type: string }[] | null;
};

type OrderRow = {
  id: string;
  shop_id: string;
  delivered_at: string | null;
  order_items:
    | {
        uid: string | null;
        name: string;
        qty: number | string | null;
        requested_price: number | string | null;
      }[]
    | null;
  order_returns:
    { item_name: string; item_uid: string | null; qty: number | string | null }[] | null;
  order_adjustments: { amount: number | string | null; status: string | null }[] | null;
  order_payments:
    | {
        amount: number | string | null;
        paid_at: string | null;
        cleared_at: string | null;
        bounced_at: string | null;
        is_cheque: boolean | null;
      }[]
    | null;
};

type ExpenseRaw = {
  shop_id: string;
  category: string | null;
  amount: number | string | null;
  status: string | null;
  paid_at: string | null;
  due_at: string | null;
  expense_kind: string | null;
};

/**
 * วันที่ส่งมอบงาน — วันที่สถานะเปลี่ยนเป็น "ส่งมอบแล้ว".
 *
 * ถอยไปใช้ `pickup_date` เมื่อไม่มีประวัติสถานะ (ใบงานที่ย้ายเข้ามาจากระบบเดิม)
 * และคืน '' เมื่อยังไม่ส่งมอบ — ซึ่งแปลว่ายังไม่รับรู้รายได้ ไม่ใช่รับรู้วันนี้
 */
function deliveredOn(t: TicketRow): string {
  const hit = (t.ticket_status_history ?? [])
    .filter((h) => h.status === DELIVERED)
    .map((h) => DAY(h.changed_at))
    .filter(Boolean)
    .sort();
  if (hit.length) return hit[0];
  return t.status === DELIVERED ? DAY(t.pickup_date) : '';
}

/** ชนิดส่วนลดที่ `itemNetPrice` รู้จัก — ค่าอื่นแปลว่าไม่มีส่วนลด. */
function discountKind(v: string | null): 'amount' | 'percent' | undefined {
  return v === 'percent' || v === 'amount' ? v : undefined;
}

function shareOf(i: ItemRow): ItemShare {
  return {
    soldPrice: num(i.sold_price),
    discountType: discountKind(i.discount_type),
    discountValue: num(i.discount_value),
    finnixAmount: i.finnix_amount ?? undefined,
    revenueKind: i.revenue_kind ?? undefined,
  };
}

function ticketDoc(t: TicketRow, materialCost: number): SaleDoc {
  const items = t.ticket_items ?? [];
  // รับแทน Finnix ทั้งใบ หรือทีละบรรทัด (0031/0068)
  const own = items.filter((i) => (i.revenue_kind ?? '') !== 'รับแทน');
  // บรรทัดที่แบ่งกับ Finnix นับเฉพาะส่วนของสาขา — กติกาเดียวกับรายงานรายได้ (0084)
  const gross = own.reduce((s, i) => s + num(i.sold_price) - finnixShare(shareOf(i)), 0);
  const total = own.reduce((s, i) => s + branchShare(shareOf(i)), 0);
  const byCategory: Record<string, number> = {};
  for (const i of own) {
    const cat = (i.category ?? '').trim() || 'อื่นๆ';
    byCategory[cat] = (byCategory[cat] ?? 0) + branchShare(shareOf(i));
  }
  return {
    id: t.id,
    shop: t.shop_id,
    channel: 'ปลีก',
    total,
    gross,
    deliveredOn: deliveredOn(t),
    // เงินสด/โอนของใบงานถึงมือทันทีที่รับ ใบงานไม่รับเช็ค
    receipts: (t.ticket_payments ?? [])
      .map<Receipt>((p) => ({ on: DAY(p.paid_at), amount: num(p.amount), cleared: true }))
      .filter((p) => p.on),
    taxInvoice: (t.ticket_documents ?? []).some((d) => d.doc_type === TAX_INVOICE),
    held: (t.revenue_kind ?? '') === 'รับแทน',
    materialCost,
    byCategory,
    cars: 1,
  };
}

function orderDoc(o: OrderRow, materialCost: number): SaleDoc {
  // ยอดที่ลูกค้าต้องจ่ายจริง หักของคืนและการปรับราคาที่อนุมัติแล้ว
  const total = orderTotal({
    items: (o.order_items ?? []).map((i) => ({
      uid: i.uid ?? '',
      name: i.name,
      qty: num(i.qty),
      requestedPrice: num(i.requested_price),
    })),
    returns: (o.order_returns ?? []).map((r) => ({
      item: r.item_name,
      itemUid: r.item_uid ?? '',
      qty: num(r.qty),
    })),
    adjustments: (o.order_adjustments ?? []).map((a) => ({
      amount: num(a.amount),
      status: a.status ?? undefined,
    })),
  });
  return {
    id: o.id,
    shop: o.shop_id,
    channel: 'ส่ง',
    total,
    gross: total,
    deliveredOn: DAY(o.delivered_at),
    /*
      เช็คนับตอนเงินเข้าบัญชี (ร้านตอบ 1 ธ.ค. 2569).

      `cleared_at` ว่างแปลว่าเงินยังไม่เข้า — ยอดนั้นอยู่ในค้างรับ ไม่ใช่รายได้
      เงินสด/โอนไม่มี `is_cheque` จึงถือว่าถึงมือตั้งแต่วันรับ
    */
    receipts: (o.order_payments ?? [])
      .map<Receipt>((p) => ({
        on: DAY(p.paid_at),
        amount: num(p.amount),
        cleared: p.is_cheque ? !!p.cleared_at : true,
        clearedOn: DAY(p.cleared_at),
        bounced: !!p.bounced_at,
      }))
      .filter((p) => p.on),
    // ขายส่งออกใบกำกับภาษีผ่านคนละทาง — ยังไม่ถอด VAT จนกว่าร้านจะยืนยัน
    taxInvoice: false,
    materialCost,
    byCategory: { ขายส่ง: total },
    cars: 0,
  };
}

/* ───────── ต้นทุนวัสดุต่อใบงาน ───────── */

/**
 * ต้นทุนของที่ใบงานตัดจากสต็อกจริง (migration 0027).
 *
 * หักลบกันข้ามการยกเลิก: งานที่ตัดแล้ว ยกเลิก แล้วคืน จะเหลือเท่าที่ใช้จริง
 * เพราะทุกการเคลื่อนไหวพกต้นทุนที่เซ็นต์ของตัวเองมาด้วย
 */
async function loadTicketCosts(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<string, number>> {
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from('stock_movements')
        .select('document_id, change, cost_total')
        .not('document_id', 'is', null)
        // ของที่ใบงานและ PO ตัดจริง หักของที่คืนกลับ — การเบิกใช้ภายในมีเอกสารของตัวเอง (0093)
        .in('kind', [
          'ใบงาน',
          'ยกเลิกใบงาน',
          'กู้คืนใบงาน',
          'ขายส่ง',
          'ลบ PO ขายส่ง',
          'กู้คืน PO ขายส่ง',
          'รับคืนขายส่ง',
        ])
        .order('id')
        .range(from, to),
    'stock_movements',
  );
  const out = new Map<string, number>();
  const rowsTyped = (rows ?? []) as unknown as {
    document_id: string;
    change: number | null;
    cost_total: number | null;
  }[];
  for (const r of rowsTyped) {
    if (!r.document_id) continue;
    /*
      ทิศทางอยู่ที่ `change` ไม่ใช่ที่ `cost_total`.

      `cost_total` เก็บเป็นค่าบวกเสมอ ส่วนการตัดของออกคือ `change` ติดลบ และ
      การคืนของคือบวก เคยเขียนกลับเครื่องหมายจาก cost_total แล้วต้นทุนออกมา
      ติดลบทั้งเดือน ทำให้กำไรขั้นต้นเป็น 156% (เจอตอนลองของจริง 1 ธ.ค. 2569)
    */
    const dir = num(r.change) < 0 ? 1 : -1;
    out.set(r.document_id, (out.get(r.document_id) ?? 0) + dir * Math.abs(num(r.cost_total)));
  }
  return out;
}

export { monthOf };
