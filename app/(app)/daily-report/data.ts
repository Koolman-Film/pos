import { notFound } from 'next/navigation';
import type { ComponentProps } from 'react';

import { orderReceipts, ticketReceipts } from '@/components/dashboard/cashSales';
import {
  buildDailyReport,
  previousDay,
  type OutstandingJob,
} from '@/components/dailyReport/buildDailyReport';
import type { DailyReportView } from '@/components/dailyReport/DailyReportView';
import { getSessionContext } from '@/lib/auth/session';
import { shopDayKey } from '@/lib/domain/format';
import { ticketTotal } from '@/lib/domain/tickets';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { createClient } from '@/lib/supabase/server';

import { loadMoneyData } from '../money/data';

/**
 * รายงานการเงินรายวัน — everything the page shows, read and computed on the
 * server, for app/(app)/daily-report/page.tsx.
 *
 * Gated on its own nav key, `dailyReport` (migration 0074), granted to แอดมิน
 * and ผู้บริหาร by default: it is the owners' page, and a shop can give it to a
 * branch manager without also handing over the money register.
 *
 * The day and branch live in the URL (`?d=YYYY-MM-DD&shop=`) so a day's report
 * can be sent as a link and printed again later.
 *
 * ① finds the ใบงาน/PO paid on the day and the day before, then runs each one
 * whole through the dashboard's own split — whole because the split ตัดเงินเป็น
 * รายการจริงทีละรายการ, so what today's money buys depends on what earlier money
 * already bought. Receipts outside the two days fall out on date. ②–④ go through
 * `loadMoneyData`, the loader /money uses, because a balance needs every
 * movement since the account opened.
 */

type ItemRow = {
  category: string | null;
  sold_price: number | string | null;
  discount_type: string | null;
  discount_value: number | string | null;
  /** รายได้ / รับแทน ทีละรายการ (0068). */
  revenue_kind?: string | null;
};

/** ค่าประกันที่รับเงินแล้ว (0071) — its own payment, on its own day. */
type PolicyPayRow = {
  ticket_id: string;
  paid_amount: number | string | null;
  paid_at: string | null;
  tickets: { shop_id: string } | null;
};

type TicketPayRow = {
  ticket_id: string;
  amount: number | string | null;
  paid_at: string | null;
  tickets: {
    shop_id: string;
    revenue_kind: string | null;
    ticket_items: ItemRow[] | null;
    /*
      ทุกการจ่ายของใบงานนั้น ไม่ใช่แค่สองวันนี้ (0101 · ตัดเป็นรายการจริง).

      เงินที่รับวันนี้ตัดรายการ "ถัดไป" ของใบงาน ซึ่งตอบไม่ได้ถ้าไม่รู้ว่า
      ก่อนหน้านี้จ่ายมาแล้วเท่าไหร่ — อ่านเฉพาะสองวันจะทำให้มัดจำของเมื่อวาน
      กับงวดของวันนี้ไปตัดรายการแรกซ้ำกันทั้งคู่
    */
    ticket_payments: { amount: number | string | null; paid_at: string | null }[] | null;
  } | null;
};

type OrderPayRow = {
  order_id: string;
  amount: number | string | null;
  status: string | null;
  paid_at: string | null;
  cleared_at: string | null;
  orders: {
    shop_id: string;
    order_items:
      | { name: string; qty: number | string | null; requested_price: number | string | null }[]
      | null;
    /** ทุกการจ่ายของ PO นั้น — เหตุผลเดียวกับ `TicketPayRow`. */
    order_payments:
      | {
          amount: number | string | null;
          status: string | null;
          paid_at: string | null;
          cleared_at: string | null;
        }[]
      | null;
  } | null;
};

type JobRow = {
  id: string;
  shop_id: string;
  status: string | null;
  revenue_kind: string | null;
  drop_off_date: string | null;
  ticket_items: ItemRow[] | null;
  ticket_payments: { amount: number | string | null; paid_at: string | null }[] | null;
  ticket_status_history: { status: string; changed_at: string }[] | null;
};

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

const num = (v: unknown) => Number(v ?? 0);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * งานขายค้างชำระ counts jobs in these statuses on the day (ร้านขอ 24 ก.ย. 2569).
 * Matched against a status's key OR its short label: รอ QC is the short label
 * of 'กำลัง QC ก่อนติดตั้ง', and ออกใบงานแล้ว is one the shop added itself.
 */
const DUE_STATUS_LABELS = ['รอ QC', 'ออกใบงานแล้ว', 'กำลังติดตั้ง', 'รอส่งมอบ', 'ค้างชำระ'];

export type DailyReportProps = ComponentProps<typeof DailyReportView>;

export async function loadDailyReport(
  sp: Record<string, string | string[] | undefined>,
): Promise<DailyReportProps> {
  const session = await getSessionContext();
  if (!session.hasNav('dailyReport')) notFound();

  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? '';
  };
  // The SHOP's day — the server runs in UTC.
  const today = shopDayKey(new Date());
  const day = DAY_RE.test(one('d')) && one('d') <= today ? one('d') : today;
  const yesterday = previousDay(day);
  const dayList = `(${yesterday},${day})`;

  const supabase = await createClient();
  const [
    { data: shopRows },
    { data: statusRows },
    money,
    ticketPays,
    orderPays,
    jobRows,
    policyRows,
  ] = await Promise.all([
    supabase.from('shops').select('id, name, sort_order').order('sort_order'),
    supabase.from('statuses').select('key, short'),
    loadMoneyData(supabase),
    fetchAllRows(
      (from, to) =>
        supabase
          .from('ticket_payments')
          .select(
            'id, ticket_id, amount, paid_at, tickets!inner(shop_id, revenue_kind, ticket_items(category, sold_price, discount_type, discount_value, revenue_kind), ticket_payments(amount, paid_at))',
          )
          .is('tickets.deleted_at', null)
          .in('paid_at', [yesterday, day])
          /*
            ลำดับรายการในใบ และลำดับที่เงินเข้า คือสิ่งที่การตัดเงินใช้ตัดสิน
            (cashSales.ts) — PostgREST ไม่รับประกันลำดับของตารางที่ฝังมา ถ้า
            ไม่สั่ง ตัวเลขแยกชนิดสินค้าจะสลับกันเองได้ระหว่างการโหลดสองครั้ง
          */
          .order('id', { referencedTable: 'tickets.ticket_items' })
          .order('id', { referencedTable: 'tickets.ticket_payments' })
          .order('id')
          .range(from, to) as unknown as Page<TicketPayRow>,
      'ticket_payments',
    ),
    fetchAllRows(
      (from, to) =>
        supabase
          .from('order_payments')
          .select(
            'id, order_id, amount, status, paid_at, cleared_at, orders!inner(shop_id, order_items(name, qty, requested_price), order_payments(amount, status, paid_at, cleared_at))',
          )
          .is('orders.deleted_at', null)
          // วันที่เงินเข้าจริง: cleared_at, or paid_at on rows from before 0048.
          .or(`cleared_at.in.${dayList},and(cleared_at.is.null,paid_at.in.${dayList})`)
          .order('id', { referencedTable: 'orders.order_items' })
          .order('id', { referencedTable: 'orders.order_payments' })
          .order('id')
          .range(from, to) as unknown as Page<OrderPayRow>,
      'order_payments',
    ),
    /*
      Every job booked by the day, for งานค้างชำระ. Whether one counts depends
      on its status ON the day and what it had been paid BY the day, neither of
      which a filter on today's columns can express — so it is read whole, the
      way the dashboard reads it, and decided in `outstandingOn`.
    */
    fetchAllRows(
      (from, to) =>
        supabase
          .from('tickets')
          .select(
            'id, shop_id, status, revenue_kind, drop_off_date, ticket_items(category, sold_price, discount_type, discount_value), ticket_payments(amount, paid_at), ticket_status_history(status, changed_at)',
          )
          .is('deleted_at', null)
          .lte('drop_off_date', day)
          .order('id')
          .range(from, to) as unknown as Page<JobRow>,
      'tickets',
    ),
    /*
      ค่าประกันที่รับเงินในสองวันนี้ (0071). A premium is paid on the policy,
      not as a ticket payment — usually weeks after the job closed — so it
      reaches เงินรับเข้า on the day it was received, as on the dashboard.
    */
    fetchAllRows(
      (from, to) =>
        supabase
          .from('insurance_policies')
          .select('id, ticket_id, paid_amount, paid_at, tickets!inner(shop_id)')
          .is('tickets.deleted_at', null)
          .in('paid_at', [yesterday, day])
          .gt('paid_amount', 0)
          .order('id')
          .range(from, to) as unknown as Page<PolicyPayRow>,
      'insurance_policies',
    ),
  ]);

  // ---- which branches ------------------------------------------------------
  const shopNameById = new Map((shopRows ?? []).map((s) => [s.id, s.name]));
  const accessibleShops = session.accessibleShopIds.map((id) => ({
    id,
    name: shopNameById.get(id) ?? id,
  }));
  const requested = one('shop');
  const shopFilter =
    requested === 'all' || session.accessibleShopIds.includes(requested)
      ? requested
      : accessibleShops.length > 1
        ? 'all'
        : (accessibleShops[0]?.id ?? 'all');
  const shops =
    shopFilter === 'all' ? accessibleShops : accessibleShops.filter((s) => s.id === shopFilter);

  // ---- ① the payments, grouped back into their ticket / PO ------------------
  const tickets = new Map<string, Parameters<typeof ticketReceipts>[0][number]>();
  for (const p of ticketPays) {
    if (!p.tickets || tickets.has(p.ticket_id)) continue;
    tickets.set(p.ticket_id, {
      id: p.ticket_id,
      shop: p.tickets.shop_id,
      // รับแทน = collected here for another Finnix shop's job (0031).
      held: p.tickets.revenue_kind === 'รับแทน',
      items: (p.tickets.ticket_items ?? []).map((i) => ({
        category: i.category ?? '',
        // ทีละรายการ (0068) — the ticket-level flag is only the fallback now.
        held: i.revenue_kind === 'รับแทน',
        soldPrice: num(i.sold_price),
        discountType: (i.discount_type ?? undefined) as 'percent' | 'amount' | undefined,
        discountValue: i.discount_value == null ? undefined : num(i.discount_value),
      })),
      /*
        ทุกการจ่ายของใบงาน ไม่ใช่แค่แถวที่คิวรีนี้กรองมา — `ticketReceipts`
        ตัดเงินเป็นรายการจริงไล่ไปทีละรายการ จึงต้องเห็นประวัติทั้งหมด แถวที่
        อยู่นอกสองวันนี้จะถูกกรองทิ้งทีหลังด้วยวันที่อยู่แล้ว
      */
      payments: (p.tickets.ticket_payments ?? []).map((x) => ({
        amount: num(x.amount),
        on: (x.paid_at ?? '').slice(0, 10),
      })),
    });
  }

  const orders = new Map<string, Parameters<typeof orderReceipts>[0][number]>();
  for (const p of orderPays) {
    if (!p.orders || orders.has(p.order_id)) continue;
    orders.set(p.order_id, {
      id: p.order_id,
      shop: p.orders.shop_id,
      items: (p.orders.order_items ?? []).map((i) => ({
        name: i.name,
        qty: num(i.qty),
        requestedPrice: num(i.requested_price),
      })),
      /** ทุกงวดของ PO — เหตุผลเดียวกับใบงานข้างบน. */
      payments: (p.orders.order_payments ?? []).map((x) => ({
        amount: num(x.amount),
        status: x.status ?? '',
        paidAt: x.paid_at,
        clearedAt: x.cleared_at,
      })),
    });
  }

  const productNames = [
    ...new Set([...orders.values()].flatMap((o) => o.items.map((i) => i.name))),
  ];
  const { data: stockRows } = productNames.length
    ? await supabase.from('stock').select('name, category').in('name', productNames)
    : { data: [] as { name: string; category: string | null }[] };
  const categoryOf = new Map<string, string>();
  for (const st of stockRows ?? []) {
    if (st.name && st.category && !categoryOf.has(st.name)) categoryOf.set(st.name, st.category);
  }

  const receipts = [
    ...ticketReceipts(
      [...tickets.values()],
      policyRows
        .filter((p) => p.tickets && p.paid_at)
        .map((p) => ({
          ticketId: p.ticket_id,
          shop: p.tickets!.shop_id,
          on: (p.paid_at ?? '').slice(0, 10),
          amount: num(p.paid_amount),
        })),
    ),
    ...orderReceipts([...orders.values()], (name) => categoryOf.get(name) ?? ''),
  ];

  // ---- งานค้างชำระ ------------------------------------------------------------
  // ยอดของใบงาน = ค่าสินค้า. ค่าประกันไม่นับเป็นยอดค้างของใบงาน — มีการรับเงินของ
  // ตัวเอง (0071), same as the ticket screen's คงเหลือ.
  const dueStatuses = [
    ...DUE_STATUS_LABELS,
    ...(statusRows ?? [])
      .filter((s) => DUE_STATUS_LABELS.includes(s.key) || DUE_STATUS_LABELS.includes(s.short))
      .map((s) => s.key),
  ];
  const jobs: OutstandingJob[] = jobRows.map((t) => ({
    id: t.id,
    shop: t.shop_id,
    held: t.revenue_kind === 'รับแทน',
    dropOff: (t.drop_off_date ?? '').slice(0, 10),
    total: ticketTotal({
      items: (t.ticket_items ?? []).map((i) => ({
        soldPrice: num(i.sold_price),
        discountType: (i.discount_type ?? undefined) as 'percent' | 'amount' | undefined,
        discountValue: i.discount_value == null ? undefined : num(i.discount_value),
      })),
      payments: [],
    }),
    payments: (t.ticket_payments ?? []).map((p) => ({
      amount: num(p.amount),
      on: (p.paid_at ?? '').slice(0, 10),
    })),
    history: (t.ticket_status_history ?? [])
      .slice()
      .sort((a, b) => (a.changed_at < b.changed_at ? -1 : a.changed_at > b.changed_at ? 1 : 0))
      .map((h) => ({ status: h.status, on: shopDayKey(new Date(h.changed_at)) })),
    status: t.status ?? '',
  }));

  const report = buildDailyReport({
    day,
    shops,
    receipts,
    accounts: money.accounts,
    movements: money.movements,
    transfers: money.transfers,
    jobs,
    dueStatuses,
    today,
  });

  return {
    report,
    today,
    shopFilter,
    shops: accessibleShops,
    scopeName: shopFilter === 'all' ? 'ทุกสาขา' : (shops[0]?.name ?? ''),
    showShopColumn: shops.length > 1,
    linksToMoney: session.hasNav('money'),
  };
}
