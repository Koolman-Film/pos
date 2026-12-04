import { getSessionContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRows, pagedData } from '@/lib/supabase/fetchAll';
import { fmtThaiDate, shopDayKey } from '@/lib/domain/format';
import {
  StockModule,
  type StockItem,
  type Withdrawal,
  type FilmPriceEntry,
  type StockMovement,
  type StockBatch,
} from '@/components/stock/StockModule';
import {
  isLedgerFiltered,
  ledgerRange,
  ledgerStockIds,
  parseLedgerFilter,
} from '@/components/stock/ledgerFilter';

import { updateOptionListAction } from '../optionListActions';
import { loadInsurancePlans } from '../tickets/data';

import {
  bulkImportAction,
  adjustStockAction,
  receiveDeliveryAction,
  withdrawAction,
  saveProductAction,
  deleteProductAction,
  setFilmPriceAction,
  saveInsurancePlanAction,
  deleteInsurancePlanAction,
  decideWithdrawalAction,
  transferStockAction,
} from './actions';

async function optionValues(
  supabase: Awaited<ReturnType<typeof createClient>>,
  listKey: string,
): Promise<string[]> {
  const { data } = await supabase
    .from('option_lists')
    .select('value')
    .eq('list_key', listKey)
    .order('sort_order', { ascending: true });
  return (data ?? []).map((r) => r.value);
}

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // Calling getSessionContext() IS the authorization check (redirects if invalid).
  const session = await getSessionContext();
  const supabase = await createClient();

  const canSeeStockPrices = session.hasDashboardWidget('seeStockPrices');
  const isAdmin = session.roleId === 'admin';

  // All shops the caller may see, in canonical sort order.
  const { data: shopRows } = await supabase
    .from('shops')
    .select('id, name, sort_order')
    .order('sort_order', { ascending: true });
  const accessibleShops = (shopRows ?? [])
    .filter((s) => session.accessibleShopIds.includes(s.id))
    .map((s) => ({ id: s.id, name: s.name }));

  // Stock, scoped by RLS to the caller's shops. C2: cost/sell_price are ONLY
  // selected — and therefore only sent to the client — when the caller has the
  // `seeStockPrices` widget. A price-blind client never receives those values.
  // Two static `select` literals (not a computed string) so the generated types
  // resolve; the branch that omits the columns is what enforces the data gate.
  /*
    ทะเบียนสินค้าทั้งหมด ไม่ใช่แค่พันรายการแรก.

    PostgREST stops at `max_rows` (1000) without saying so, so past that size
    this screen simply stopped listing the tail of the alphabet — and the shop
    would have read that as "the product is not in the system".
  */
  const stockRows = canSeeStockPrices
    ? await fetchAllRows(
        (from, to) =>
          supabase
            .from('stock')
            .select(
              'id, sku, name, short_name, category, shop_id, qty, min_qty, unit_size, unit_label, service_count, cost, sell_price',
            )
            .order('category', { ascending: true })
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'stock',
      )
    : await fetchAllRows(
        (from, to) =>
          supabase
            .from('stock')
            .select(
              'id, sku, name, short_name, category, shop_id, qty, min_qty, unit_size, unit_label, service_count',
            )
            .order('category', { ascending: true })
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'stock',
      );

  type StockRow = {
    id: number;
    sku: string;
    name: string;
    short_name: string;
    category: string;
    shop_id: string;
    qty: number;
    min_qty: number;
    unit_size: number;
    unit_label: string;
    service_count: number;
    cost?: number;
    sell_price?: number;
  };
  const stock: StockItem[] = (stockRows as unknown as StockRow[]).map((row) => {
    const item: StockItem = {
      id: row.id,
      sku: row.sku,
      name: row.name,
      shortName: row.short_name || '',
      category: row.category,
      shop: row.shop_id,
      qty: row.qty,
      min: row.min_qty,
      // ไม่ใช่ราคา จึงส่งให้ทุกคน — คนที่รับของคืนต้องใช้ขนาดม้วนโดยไม่ต้อง
      // เห็นราคาทุนหรือราคาขาย (0088)
      unitSize: row.unit_size ?? 0,
      unitLabel: row.unit_label ?? '',
      // ไม่ใช่ราคาเช่นกัน — ฟอร์มแก้สินค้าคือที่เดียวที่ตั้งค่านี้ได้ (0095)
      serviceCount: row.service_count ?? 0,
    };
    if (canSeeStockPrices) {
      item.cost = row.cost ?? 0;
      item.sellPrice = row.sell_price ?? 0;
    }
    return item;
  });

  const { data: wdRows } = await pagedData(
    (from, to) =>
      supabase
        .from('withdrawals')
        .select(
          'id, item, shop_id, qty, type, status, withdrawn_by, withdrawn_at, reason, ticket_id',
        )
        .order('withdrawn_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    'withdrawals',
  );
  const withdrawals: Withdrawal[] = (wdRows ?? []).map((w) => ({
    id: w.id,
    item: w.item,
    shop: w.shop_id,
    qty: w.qty,
    type: w.type,
    by: w.withdrawn_by,
    date: fmtThaiDate(w.withdrawn_at ? new Date(w.withdrawn_at) : null),
    status: w.status,
    reason: w.reason ?? '',
    ticketId: w.ticket_id ?? '',
  }));

  /*
    ใบงานที่ยังเปิดอยู่ — ตัวเลือกตอนเบิกของไปใช้กับงานลูกค้า (0093).

    เอาเฉพาะที่ยังไม่ปิด เพราะการเบิกของให้งานที่ส่งมอบไปแล้วเป็นเรื่องผิดปกติ
    และรายการที่ยาวเกินจำเป็นทำให้หาใบที่ต้องการยากขึ้น
  */
  const { data: openTicketRows } = await supabase
    .from('tickets')
    .select('id, customer_name, plate, status')
    .not('status', 'in', '("ส่งมอบแล้ว","ยกเลิกนัด")')
    .order('drop_off_date', { ascending: false })
    .limit(300);
  const openTickets = (openTicketRows ?? []).map((t) => ({
    id: t.id,
    customer: t.customer_name ?? '',
    plate: t.plate ?? '',
  }));

  const [productCategories, carTypes, filmPositions, wrapPositions] = await Promise.all([
    optionValues(supabase, 'product_categories'),
    optionValues(supabase, 'car_types'),
    optionValues(supabase, 'film_positions'),
    optionValues(supabase, 'wrap_positions'),
  ]);

  // Film price matrix only matters to the admin pricing panel.
  let filmPriceMatrix: FilmPriceEntry[] = [];
  if (isAdmin) {
    const { data: fp } = await pagedData(
      (from, to) =>
        supabase
          .from('film_price_matrix')
          .select('category, product, position, car_type, price, shop_id')
          .order('id')
          .range(from, to),
      'film_price_matrix',
    );
    filmPriceMatrix = (fp ?? []).map((e) => ({
      category: e.category,
      product: e.product,
      position: e.position,
      carType: e.car_type,
      price: e.price,
      shop: e.shop_id ?? '',
    }));
  }

  /*
    สมุดบัญชีสต็อก (migration 0026) — กรองที่ฐานข้อมูล ไม่ใช่ที่หน้าจอ.

    สมุดนี้โตขึ้นเรื่อย ๆ และไม่มีวันเล็กลง เดิมจึงอ่านมา 300 แถวล่าสุดแล้ว
    ให้หน้าจอกรองเอาเอง ซึ่งพอมีตัวกรองช่วงเวลา (ร้านขอ 17 พ.ย. 2569) วิธีนั้น
    จะตอบว่า "ไม่มีรายการ" สำหรับเดือนที่เลยกองล่าสุดไป ทั้งที่มีอยู่จริง

    ยังไม่ได้กรองอะไร = กองล่าสุดเหมือนเดิม หน้านี้เปิดมาเพื่อดูว่า "เมื่อกี้
    เกิดอะไรขึ้น" เป็นหลัก ไม่ใช่เพื่ออ่านทั้งเล่ม
  */
  const LEDGER_RECENT = 300;
  const ledgerFilter = parseLedgerFilter(params);
  const ledgerFiltered = isLedgerFiltered(ledgerFilter);
  const ledgerIds = ledgerStockIds(ledgerFilter, stock);
  const { fromISO, toISO } = ledgerRange(ledgerFilter);
  const ledgerQuery = (from: number, to: number) => {
    let q = supabase
      .from('stock_movements')
      .select(
        'id, item_name, shop_id, kind, document_id, change, qty_before, qty_after, cost_total, note, moved_at, moved_by_name',
      );
    if (ledgerFilter.shops.length) q = q.in('shop_id', ledgerFilter.shops);
    if (ledgerFilter.names.length) q = q.in('item_name', ledgerFilter.names);
    // ชนิดสินค้าถูกแปลงเป็นรหัสสินค้าแล้ว — รายการว่างแปลว่าไม่มีสินค้าในชนิด
    // ที่เลือก ซึ่งต้องได้ตารางว่าง ไม่ใช่ตารางที่ไม่ได้กรอง
    if (ledgerIds) q = q.in('stock_id', ledgerIds);
    if (ledgerFilter.kinds.length) q = q.in('kind', ledgerFilter.kinds);
    if (fromISO) q = q.gte('moved_at', fromISO);
    if (toISO) q = q.lte('moved_at', toISO);
    // id รองจากวันที่ เพื่อให้ลำดับคงที่พอที่จะไล่ทีละหน้าได้ (fetchAll.ts)
    return q
      .order('moved_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
  };
  /*
    รายงานสต็อกอ่านการเคลื่อนไหว "ทุกประเภท" ของช่วงที่เลือก (ร้านขอ 30 พ.ย. 2569).

    ตัวกรองประเภทมีไว้ให้คนไล่ดูเฉพาะเรื่องที่สนใจในตารางประวัติ แต่ยอดยกมา/
    รับเข้า/ใช้ไป ต้องนับทุกประเภท ไม่งั้นสี่ตัวเลขจะบวกลบกันไม่ลงตัว — จึงเป็น
    คนละคำถาม และเป็นคนละคำสั่งอ่าน

    ต้องเลือกช่วงเวลาก่อนถึงจะมีรายงาน: "ยกมา" ไม่มีความหมายถ้าไม่มีวันเริ่มต้น
    และการเดาช่วงให้เอง คือการให้ตัวเลขที่ไม่มีใครสั่ง
  */
  const reportPeriod = !!(ledgerFilter.from && ledgerFilter.to);
  const reportMovements = reportPeriod
    ? await fetchAllRows((from, to) => {
        let q = supabase
          .from('stock_movements')
          .select('item_name, shop_id, kind, document_id, change, qty_before, qty_after, moved_at');
        if (ledgerFilter.shops.length) q = q.in('shop_id', ledgerFilter.shops);
        if (ledgerFilter.names.length) q = q.in('item_name', ledgerFilter.names);
        if (ledgerIds) q = q.in('stock_id', ledgerIds);
        if (fromISO) q = q.gte('moved_at', fromISO);
        if (toISO) q = q.lte('moved_at', toISO);
        return q
          .order('moved_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);
      }, 'stock_movements (report)')
    : [];

  /*
    ของที่ใช้ไปกับงานแก้ อ่านจากใบงาน ไม่ใช่จากสมุดบัญชี (migration 0091).

    สมุดบัญชีรู้แค่ว่าตัดให้ใบงานไหน ส่วนการแบ่งว่าเป็นของงานแรกหรืองานแก้
    เป็นตัวเลขที่ช่างกรอกไว้ในใบนั้น — แถวที่ไม่มีงานแก้ไม่ถูกดึงมาเลย
  */
  const { data: reworkRows } = reportPeriod
    ? await supabase.from('ticket_items').select('ticket_id, rework_qty').neq('rework_qty', '{}')
    : { data: [] };
  const reworkByTicket: Record<string, Record<string, number>> = {};
  for (const r of reworkRows ?? []) {
    const map = (r.rework_qty ?? {}) as Record<string, number>;
    const into = (reworkByTicket[r.ticket_id] ??= {});
    // ใบงานหนึ่งใบมีหลายบรรทัด และหลายบรรทัดอ้างสินค้าตัวเดียวกันได้
    for (const [name, qty] of Object.entries(map))
      into[name] = (into[name] ?? 0) + Number(qty || 0);
  }

  const moveRows = ledgerFiltered
    ? await fetchAllRows((from, to) => ledgerQuery(from, to), 'stock_movements')
    : (await ledgerQuery(0, LEDGER_RECENT - 1)).data;
  const movements: StockMovement[] = ((moveRows ?? []) as NonNullable<typeof moveRows>).map(
    (m) => ({
      id: m.id,
      itemName: m.item_name,
      shop: m.shop_id,
      kind: m.kind,
      documentId: m.document_id,
      change: Number(m.change || 0),
      qtyBefore: Number(m.qty_before || 0),
      qtyAfter: Number(m.qty_after || 0),
      costTotal: Number(m.cost_total || 0),
      note: m.note,
      movedAt: m.moved_at,
      movedBy: m.moved_by_name,
    }),
  );

  /*
    ชื่อผู้ขายที่เคยกรอกไว้ — ให้เลือกซ้ำได้ (ร้านขอ 24 พ.ย. 2569).

    อ่านจากล็อตที่เคยรับเข้าจริง ไม่ใช่ตารางผู้ขายที่ต้องมาคอยดูแลอีกตาราง —
    ชื่อที่เคยใช้จริงคือรายการที่ถูกต้องที่สุดอยู่แล้ว และไม่มีอะไรให้ลืมอัปเดต

    เอาล็อตล่าสุดมาพันแถว แล้วค่อยตัดชื่อซ้ำ: ผู้ขายที่ร้านใช้อยู่จริงอยู่ในนั้น
    ครบ ส่วนชื่อที่ไม่ได้ใช้มาหลายปีไม่ต้องมารกรายการ
  */
  const { data: supplierRows } = await supabase
    .from('stock_batches')
    .select('supplier')
    .not('supplier', 'is', null)
    .neq('supplier', '')
    .order('received_at', { ascending: false })
    .limit(1000);
  const suppliers = [...new Set((supplierRows ?? []).map((r) => (r.supplier ?? '').trim()))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'th'));

  /*
    แหล่งเงินสำหรับช่อง 'จ่ายแล้ว' ของแผงรับของ (0101).

    ชื่อบัญชีมาก่อน แล้วตามด้วยตัวเลือกที่พิมพ์ไว้เอง หลักเดียวกับหน้าค่าใช้จ่าย
    — ค่าใช้จ่ายเก็บ 'ป้ายชื่อ' ที่จ่ายออก แล้วสมุดบัญชีจับป้ายนั้นกลับไปหาบัญชี
    ป้ายที่ไม่มีบัญชีไหนรับ จะไม่เข้ายอดคงเหลือของใคร
  */
  const [{ data: accountRows }, { data: sourceRows }] = await Promise.all([
    supabase.from('money_accounts').select('name').eq('active', true).order('sort_order'),
    supabase
      .from('option_lists')
      .select('value')
      .eq('list_key', 'payment_sources')
      .order('sort_order'),
  ]);
  const paymentSources = [
    ...new Set([
      ...(accountRows ?? []).map((a) => String(a.name ?? '').trim()),
      ...(sourceRows ?? []).map((o) => String(o.value ?? '').trim()),
    ]),
  ].filter(Boolean);

  // ล็อตสินค้า (migration 0027) — what each round of buying cost, and how much
  // of it is left. Capped like the ledger; the panel shows recent deliveries.
  const { data: batchRows } = await supabase
    .from('stock_batches')
    .select(
      'id, stock_id, received_at, supplier, doc_no, qty_received, qty_remaining, unit_cost, note, created_by_name',
    )
    .order('received_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(300);
  const batches: StockBatch[] = (batchRows ?? []).map((b) => ({
    id: b.id,
    stockId: b.stock_id,
    receivedAt: b.received_at,
    supplier: b.supplier,
    docNo: b.doc_no,
    qtyReceived: Number(b.qty_received || 0),
    qtyRemaining: Number(b.qty_remaining || 0),
    unitCost: Number(b.unit_cost || 0),
    note: b.note,
    receivedBy: b.created_by_name,
  }));

  // แผนประกัน — configuration, like the film price matrix, and edited here for
  // the same reason: it is a price list, not part of any one job.
  const insurancePlans = await loadInsurancePlans();

  // A serialisable map, NOT session.canDo. StockModule is a Client Component, and
  // handing it the closure makes React refuse to serialise the tree, which 500s
  // the whole /stock route. Only the keys this module actually gates on.
  const caps = {
    'stock.addProduct': session.canDo('stock.addProduct'),
    'stock.adjustStock': session.canDo('stock.adjustStock'),
    'stock.withdraw': session.canDo('stock.withdraw'),
    'stock.editDelete': session.canDo('stock.editDelete'),
    'stock.export': session.canDo('stock.export'),
    'options.manage': session.canDo('options.manage'),
    'stock.approveWithdraw': session.canDo('stock.approveWithdraw'),
  };

  return (
    <StockModule
      stock={stock}
      withdrawals={withdrawals}
      openTickets={openTickets}
      initialSearch={typeof params.q === 'string' ? params.q : undefined}
      caps={caps}
      canSeeStockPrices={canSeeStockPrices}
      isAdmin={isAdmin}
      accessibleShops={accessibleShops}
      canSeeAllShops={session.seesAllShops}
      productCategories={productCategories}
      carTypes={carTypes}
      filmPositions={filmPositions}
      wrapPositions={wrapPositions}
      filmPriceMatrix={filmPriceMatrix}
      insurancePlans={insurancePlans}
      movements={movements}
      suppliers={suppliers}
      paymentSources={paymentSources}
      today={shopDayKey(new Date())}
      reportMovements={reportMovements.map((m) => ({
        itemName: m.item_name,
        shop: m.shop_id,
        kind: m.kind,
        documentId: m.document_id ?? '',
        change: Number(m.change || 0),
        qtyBefore: Number(m.qty_before || 0),
        qtyAfter: Number(m.qty_after || 0),
        movedAt: m.moved_at,
      }))}
      reworkByTicket={reworkByTicket}
      ledgerFilter={ledgerFilter}
      /* บอกตรง ๆ ว่ากองนี้ถูกตัด ไม่ใช่ปล่อยให้เข้าใจว่าเท่านี้คือทั้งหมด */
      ledgerCapped={!ledgerFiltered && movements.length >= LEDGER_RECENT}
      batches={batches}
      actions={{
        receiveDelivery: receiveDeliveryAction,
        bulkImport: bulkImportAction,
        adjustStock: adjustStockAction,
        withdraw: withdrawAction,
        saveProduct: saveProductAction,
        deleteProduct: deleteProductAction,
        setFilmPrice: setFilmPriceAction,
        saveInsurancePlan: saveInsurancePlanAction,
        deleteInsurancePlan: deleteInsurancePlanAction,
        decideWithdrawal: decideWithdrawalAction,
        transferStock: transferStockAction,
        updateOptionList: updateOptionListAction,
      }}
    />
  );
}
