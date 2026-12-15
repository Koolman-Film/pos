'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

import { ManagedDropdown } from '@/components/ui/ManagedDropdown';
import { MultiSelectFilter } from '@/components/ui/MultiSelectFilter';
import { ReceiveStockPanel } from '@/components/stock/ReceiveStockPanel';
import { StockReportView } from '@/components/stock/StockReportView';
import { SearchableSelect, type SearchableOption } from '@/components/ui/SearchableSelect';
import { ThaiDateInput } from '@/components/ui/ThaiDateInput';
import { OptionManageProvider } from '@/components/ui/optionManage';
import { PeriodShopFilter, type Shop } from '@/components/ui/PeriodShopFilter';
import { StatusPill } from '@/components/ui/StatusPill';
import {
  EMPTY_LEDGER_FILTER,
  LEDGER_KINDS,
  LEDGER_PARAM,
  isLedgerFiltered,
  ledgerParamValue,
  type LedgerFilter,
} from '@/components/stock/ledgerFilter';
import { fmt, fmtThaiDate } from '@/lib/domain/format';
import { SavedToast } from '@/components/ui/SavedToast';
import {
  buildStockReport,
  LOW_SQFT,
  REORDER_CATEGORY,
  type ReportMovement,
  type ReworkByTicket,
} from '@/lib/domain/stockReport';
import { findFilmPrice } from '@/lib/domain/filmPrice';
import type { InsurancePlan } from '@/components/tickets/types';
import { currentMonthValue, daysAgoValue, exportStamp, todayValue } from '@/lib/domain/now';
import { matchesSearch } from '@/lib/domain/search';
import { readsSizeFromName, unitSizeFromName } from '@/lib/domain/unitSize';
import { useIsMounted } from '@/lib/hooks/useIsMounted';
import { useSearchFromUrl } from '@/lib/hooks/useSearchFromUrl';
import { useUnsavedChangesGuard } from '@/lib/hooks/useUnsavedChangesGuard';

/**
 * Ported from reference/v0.4/finnix-film.html:2980-3462 (`StockModule`).
 *
 * Key port adaptations from the prototype's local-state original:
 *  - The prototype held `stock` / `withdrawals` in `useState` and mutated them
 *    inline. Here those arrays arrive as props from the Server Component
 *    (`app/(app)/stock/page.tsx`); every mutation is a Server Action (passed in
 *    via `actions`) that re-checks auth + capability server-side (C2) and calls
 *    `revalidatePath('/stock')`, so fresh props flow back after each write.
 *  - Cost / sell-price are gated by `canSeeStockPrices`
 *    (`session.hasDashboardWidget('seeStockPrices')`, prototype :194,:2995). This
 *    is a real data-visibility gate: when false the Server Component never even
 *    sends `cost`/`sellPrice`, and the UI never renders them.
 *  - Low-stock is a strict `qty < min`, matching the prototype (reference
 *    :2980-3462). The plan's Task 16 text said `<=`, but the prototype is the
 *    behavioral source of truth, so `qty === min` does NOT count as low
 *    (execution correction C11).
 *  - Withdrawal status pill takes a KEYED label->colour map (C1), exactly as the
 *    prototype call site at :3436 — a flat object would render every pill grey.
 */

export type StockItem = {
  id: number;
  sku: string;
  name: string;
  shortName?: string;
  category: string;
  shop: string;
  qty: number;
  min: number;
  cost?: number;
  sellPrice?: number;
  serviceCount?: number;
  /**
   * ปริมาณต่อหน่วยที่ขาย เช่น ฟิล์มม้วนละ 500 ตร.ฟ. — 0 = ไม่ได้ระบุ (0088).
   *
   * ใบคืนสินค้าใช้ตัวนี้หารให้เอง ความรู้ว่าม้วนละเท่าไหร่เคยอยู่ในชื่อสินค้า
   * เฉย ๆ ซึ่งคนอ่านออกแต่ระบบอ่านไม่ออก
   */
  unitSize?: number;
  /** ชื่อหน่วยย่อยของ unitSize เช่น ตร.ฟ. */
  unitLabel?: string;
};

export type Withdrawal = {
  id: number;
  item: string;
  shop: string;
  qty: number;
  type: string;
  by: string;
  date: string;
  status: string;
  /** เบิกไปทำอะไร (0093) — ก่อนหน้านี้ฟอร์มถามแล้วทิ้ง. */
  reason?: string;
  /** ใบงานที่เกี่ยวข้อง — ว่าง = เบิกใช้ในร้าน (0093). */
  ticketId?: string;
};

/**
 * One delivery (migration 0027).
 *
 * Each round of buying keeps its own cost, so "what did we pay that round"
 * stays answerable while the goods are still on the shelf.
 */
export type StockBatch = {
  id: number;
  stockId: number;
  receivedAt: string;
  supplier: string;
  docNo: string;
  qtyReceived: number;
  qtyRemaining: number;
  unitCost: number;
  note: string;
  receivedBy: string;
};

/**
 * One line of the stock ledger (migration 0026).
 *
 * Carries the quantity BEFORE and AFTER, which is what lets the shop answer
 * "why did this drop from 20 to 8" instead of only seeing where it landed.
 */
export type StockMovement = {
  id: number;
  itemName: string;
  shop: string;
  kind: string;
  documentId: string;
  change: number;
  qtyBefore: number;
  qtyAfter: number;
  /** What the goods that moved actually cost, from the lots (migration 0027). */
  costTotal: number;
  note: string;
  movedAt: string;
  movedBy: string;
};

export type FilmPriceEntry = {
  category: string;
  product: string;
  position: string;
  carType: string;
  price: number;
  /** '' = ราคากลางทุกสาขา; a shop id = ราคาเฉพาะสาขานั้น (migration 0029). */
  shop?: string;
};

/**
 * Server actions bound by the Server Component and passed in as props. Inputs
 * are typed `any` deliberately: the concrete argument shapes live with the
 * actions in `app/(app)/stock/actions.ts`, and typing them narrower here would
 * make the strict-variance assignment from those concretely-typed actions fail
 * without coupling this client component to the server module.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
type StockActions = {
  /** รับของทั้งใบส่งของในครั้งเดียว — หลายรายการ ผู้ขาย/เลขที่ใบเดียวกัน. */
  receiveDelivery?: (input: any) => Promise<{ ok: boolean; received: number; error?: string }>;
  bulkImport?: (rows: any[]) => Promise<void>;
  adjustStock?: (input: { id: number; counted: number }) => Promise<void>;
  withdraw?: (input: {
    id: number;
    qty: number;
    type: string;
    reason?: string;
    ticketId?: string;
  }) => Promise<void>;
  saveProduct?: (input: any) => Promise<void>;
  deleteProduct?: (id: number) => Promise<void>;
  setFilmPrice?: (input: FilmPriceEntry) => Promise<void>;
  saveInsurancePlan?: (input: any) => Promise<void>;
  deleteInsurancePlan?: (id: number) => Promise<void>;
  /** อนุมัติ / ไม่อนุมัติใบเบิก — rejecting returns the stock. */
  decideWithdrawal?: (input: { id: number; approve: boolean }) => Promise<void>;
  /** โอนสต็อกไปสาขาอื่น — ต้นทุนไปกับของ (migration 0028). */
  transferStock?: (input: {
    id: number;
    toShop: string;
    qty: number;
    note?: string;
  }) => Promise<void>;
  /** Persists หมวดหมู่ (ชนิดสินค้า). Without it the picker only edits state. */
  updateOptionList?: (
    listKey: string,
    values: string[],
  ) => Promise<{ ok: boolean; error?: string }>;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export function StockModule({
  stock,
  withdrawals = [],
  canDo,
  caps,
  canSeeStockPrices,
  isAdmin = false,
  accessibleShops = [],
  canSeeAllShops = true,
  productCategories = [],
  carTypes = [],
  filmPositions = [],
  wrapPositions = [],
  filmPriceMatrix = [],
  insurancePlans = [],
  movements = [],
  suppliers = [],
  paymentSources = [],
  today = '',
  openTickets = [],
  reportMovements = [],
  reworkByTicket = {},
  ledgerFilter = EMPTY_LEDGER_FILTER,
  ledgerCapped = false,
  batches = [],
  actions = {},
  initialSearch,
}: {
  stock: StockItem[];
  withdrawals?: Withdrawal[];
  /**
   * Capability check. A Server Component CANNOT pass this — it is a closure, and
   * this module is a Client Component, so React refuses to serialise it and the
   * whole route 500s. Pages must pass the serialisable `caps` map instead; the
   * function form exists for unit tests that render this component directly.
   * Same contract as WholesaleDetail.
   */
  canDo?: (cap: string) => boolean;
  caps?: Record<string, boolean>;
  canSeeStockPrices: boolean;
  isAdmin?: boolean;
  accessibleShops?: Shop[];
  canSeeAllShops?: boolean;
  productCategories?: string[];
  carTypes?: string[];
  filmPositions?: string[];
  wrapPositions?: string[];
  filmPriceMatrix?: FilmPriceEntry[];
  /** แผนประกันฟิล์มกันรอย — the list a ticket picks from (migration 0023). */
  insurancePlans?: InsurancePlan[];
  /** สมุดบัญชีสต็อก, newest first (migration 0026) — กรองมาจากเซิร์ฟเวอร์แล้ว. */
  movements?: StockMovement[];
  /** ชื่อผู้ขายที่เคยกรอกไว้ในใบส่งของ — ให้เลือกซ้ำได้ ไม่ต้องพิมพ์ใหม่ทุกครั้ง. */
  suppliers?: string[];
  /** แหล่งเงินที่จ่ายค่าของได้ — ส่งต่อให้แผงรับของ (0101). */
  paymentSources?: string[];
  /** วันนี้ตามเวลาร้าน YYYY-MM-DD — ค่าตั้งต้นของวันที่จ่าย. */
  today?: string;
  /** ใบงานที่ยังเปิดอยู่ — ให้เลือกตอนเบิกของไปใช้กับงานลูกค้า (0093). */
  openTickets?: { id: string; customer: string; plate: string }[];
  /** การเคลื่อนไหวทุกประเภทในช่วงที่เลือก — วัตถุดิบของรายงานสต็อก. */
  reportMovements?: ReportMovement[];
  /** ของที่ใช้ไปกับงานแก้ แยกตามใบงาน (migration 0091). */
  reworkByTicket?: ReworkByTicket;
  /** ตัวกรองของสมุดบัญชี ตามที่อ่านได้จาก URL. */
  ledgerFilter?: LedgerFilter;
  /** ยังไม่ได้กรอง และกองล่าสุดเต็มโควต้า — ยังมีของเก่ากว่านี้อีก. */
  ledgerCapped?: boolean;
  /** ล็อตสินค้า, newest first (migration 0027). */
  batches?: StockBatch[];
  actions?: StockActions;
  /** `?q=` — the header search, sent to this page. */
  initialSearch?: string;
}) {
  // Deny by default when neither form is supplied, so a wiring mistake hides
  // controls rather than exposing them.
  const can = canDo ?? ((k: string) => !!caps?.[k]);
  const canSeePrices = canSeeStockPrices;
  const shopName = (id: string) => accessibleShops.find((s) => s.id === id)?.name || id;

  // The print-area is portaled to <body> (prototype :3441) so it escapes the
  // `.app-shell` subtree — Task 1's print CSS hides `.app-shell` and shows only
  // `.print-area`, so a nested print-area would be hidden with it. Portaling
  // needs `document`, which is absent during SSR, hence the mount gate.
  const router = useRouter();
  const ledgerPath = usePathname();
  const ledgerSearch = useSearchParams();
  const mounted = useIsMounted();

  const [categoriesState, setCategoriesState] = useState<string[]>(productCategories);
  /**
   * Every ชนิดสินค้า that is either in the managed list OR already carried by a
   * product on this page.
   *
   * A bulk import can bring in a category nobody added to the list — "จอ" was
   * one — and those products then edited as if they had no category at all, the
   * dropdown showing the first entry instead. The list is what you may PICK; the
   * stock is what exists. The picker has to offer both.
   */
  const categories = [
    ...new Set([...categoriesState, ...stock.map((s) => s.category).filter(Boolean)]),
  ];
  /** Optimistic locally, persisted through the shared option-list action. */
  function setCategories(next: string[]) {
    setCategoriesState(next);
    void actions.updateOptionList?.('product_categories', next);
  }
  const [priceMatrix, setPriceMatrix] = useState<FilmPriceEntry[]>(filmPriceMatrix);

  /**
   * แผนประกัน — read straight from the server, NOT held in local state.
   *
   * The optimistic version invented an id for a row it had just added, and a
   * shop that edited or deleted that row before reloading would have hit a
   * different plan or none at all. A price list is edited a few times a year;
   * a round-trip is the right price for the list always being the real one.
   *
   * Editing a plan is safe in a way editing a product price is not: selling a
   * policy COPIES the plan (migration 0023), so nothing already sold follows
   * the change and there is no versioning to keep.
   */
  const plans = insurancePlans;
  const blankPlan = (): InsurancePlan => ({
    id: 0,
    shop: null,
    name: '',
    price: 0,
    bigPieces: 2,
    smallPieces: 20,
    months: 12,
    terms: '',
    active: true,
  });
  const [planDraft, setPlanDraft] = useState<InsurancePlan | null>(null);

  async function savePlan() {
    if (!planDraft || !planDraft.name.trim()) return;
    await actions.saveInsurancePlan?.({
      id: planDraft.id || undefined,
      shop: planDraft.shop,
      name: planDraft.name,
      price: planDraft.price,
      bigPieces: planDraft.bigPieces,
      smallPieces: planDraft.smallPieces,
      months: planDraft.months,
      terms: planDraft.terms,
      active: planDraft.active,
    });
    setPlanDraft(null);
    router.refresh();
  }

  /**
   * โอนไปสาขาอื่น. Opened from a product row, because a transfer is always
   * about one product — asking which product first would be a step the shop
   * has already taken by finding the row.
   */
  const [transferFor, setTransferFor] = useState<StockItem | null>(null);
  const [transferTo, setTransferTo] = useState('');
  const [transferQty, setTransferQty] = useState(1);
  const [transferNote, setTransferNote] = useState('');
  const [transferError, setTransferError] = useState<string | null>(null);

  function startTransfer(item: StockItem) {
    setTransferError(null);
    setTransferFor(item);
    setTransferTo(accessibleShops.find((sh) => sh.id !== item.shop)?.id ?? '');
    setTransferQty(1);
    setTransferNote('');
  }

  async function submitTransfer() {
    if (!transferFor || !transferTo) return;
    setTransferError(null);
    try {
      await actions.transferStock?.({
        id: transferFor.id,
        toShop: transferTo,
        qty: Number(transferQty),
        note: transferNote,
      });
      setTransferFor(null);
      router.refresh();
    } catch (e) {
      setTransferError(e instanceof Error ? e.message : 'โอนไม่สำเร็จ');
    }
  }

  async function decide(w: Withdrawal, approve: boolean) {
    const verb = approve ? 'อนุมัติ' : 'ไม่อนุมัติ';
    if (!window.confirm(`${verb}ใบเบิก "${w.item}" จำนวน ${w.qty}?`)) return;
    await actions.decideWithdrawal?.({ id: w.id, approve });
    router.refresh();
  }

  async function removePlan(plan: InsurancePlan) {
    if (!window.confirm(`ลบแผนประกัน "${plan.name}"?`)) return;
    await actions.deleteInsurancePlan?.(plan.id);
    router.refresh();
  }
  const [priceProdCat, setPriceProdCat] = useState('ฟิล์มกรองแสง');
  const [priceProd, setPriceProd] = useState('');
  /**
   * Which price list is being edited: '' is the ราคากลาง every branch falls back
   * to, a shop id is that branch’s own price (migration 0029). Before this
   * existed there was one shared row, so setting one branch’s price silently
   * changed all five.
   */
  const [priceShop, setPriceShop] = useState('');

  function filmKey(category: string, product: string, position: string, carType: string) {
    return { category, product, position, carType };
  }
  /** The price set for the scope being edited — blank if it inherits. */
  function getFilmPrice(category: string, product: string, position: string, carType: string) {
    const m = findFilmPrice(priceMatrix, filmKey(category, product, position, carType), priceShop);
    return m ? m.price : '';
  }
  /** ราคากลาง shown behind an empty branch cell, so an admin sees what it inherits. */
  function inheritedFilmPrice(
    category: string,
    product: string,
    position: string,
    carType: string,
  ) {
    if (!priceShop) return 0;
    const m = findFilmPrice(priceMatrix, filmKey(category, product, position, carType), '');
    return m ? m.price : 0;
  }
  async function setFilmPrice(
    category: string,
    product: string,
    position: string,
    carType: string,
    price: string,
  ) {
    const entry: FilmPriceEntry = {
      category,
      product,
      position,
      carType,
      shop: priceShop,
      price: Number(price) || 0,
    };
    // Clearing a branch cell REMOVES the override rather than storing 0, so the
    // branch goes back to quoting the ราคากลาง instead of quoting nothing.
    const clearing = Boolean(priceShop) && entry.price <= 0;
    setPriceMatrix((prev) => {
      const rest = prev.filter(
        (e) =>
          !(
            e.category === category &&
            e.product === product &&
            e.position === position &&
            e.carType === carType &&
            (e.shop || '') === priceShop
          ),
      );
      return clearing ? rest : [...rest, entry];
    });
    await actions.setFilmPrice?.(entry);
  }

  const [shopFilter, setShopFilter] = useState(
    canSeeAllShops ? 'all' : accessibleShops[0]?.id || 'all',
  );
  const [period, setPeriod] = useState('today');
  const [periodValue, setPeriodValue] = useState(() => currentMonthValue());
  const [rangeStart, setRangeStart] = useState(() => daysAgoValue(6));
  const [rangeEnd, setRangeEnd] = useState(() => todayValue());
  /*
    ลิงก์ที่มีตัวกรองประวัติสต็อกติดมา เปิดมาที่ประวัติสต็อกเลย.

    ตัวกรองอยู่ใน URL เพื่อให้ส่งลิงก์ให้คนอื่นดูได้ ลิงก์ที่เปิดมาแล้วเจอ
    รายการสต็อกเฉย ๆ คือลิงก์ที่ไม่ได้ทำสิ่งที่มันสัญญาไว้
  */
  const [panel, setPanel] = useState<string | null>(
    isLedgerFiltered(ledgerFilter) ? 'ledger' : null,
  ); // null | 'withdraw' | 'add' | 'adjust' | 'price' | 'bulk' | 'ledger'

  const stockScopedToAccess = stock.filter((s) => accessibleShops.some((a) => a.id === s.shop));

  /*
    ช่องเลือกสินค้าของสามแผง พิมพ์ค้นหาได้ (ร้านขอ 17 พ.ย. 2569).

    ร้านมีสินค้าหลายร้อยตัว และชื่อขึ้นต้นเหมือนกันเป็นพรวน ("Alpha Finnix
    กล้องบันทึกหน้า-หลัง F1 / F1 4K / F2 / F2 2K …") ดรอปดาวน์ธรรมดาตอบได้แค่
    "เลื่อนหาเอา" ซึ่งกับรายการแบบนั้นคือเลือกผิดตัวได้ง่ายมาก — แล้วการปรับ
    สต็อกผิดตัวก็กลายเป็นของขาดอีกตัวที่ไม่มีใครรู้ว่าหายไปตอนไหน

    ชื่อสาขาอยู่ใน `note` ไม่ใช่ต่อท้ายชื่อ เพราะสินค้าชื่อเดียวกันมีอยู่ทุก
    สาขา — คนต้องเห็นว่ากำลังจะแก้ของสาขาไหนโดยไม่ต้องอ่านจนจบบรรทัด และ
    ค้นด้วยชื่อสาขาได้ด้วย (`note` ถูกค้นเหมือนกัน)
  */
  const productOptions: SearchableOption[] = stockScopedToAccess.map((s) => ({
    value: String(s.id),
    label: s.name,
    note: shopName(s.shop),
  }));

  // The pristine shapes of the three data-entry panels, kept as functions so the
  // `useState` seed and the dirty comparison below can never drift apart — the
  // prototype inlined both copies and any edit had to be made twice (:3007-3009).
  const blankWithdraw = () => ({
    id: stock[0]?.id ?? 0,
    qty: 1,
    type: 'สินค้าตัวอย่าง',
    reason: '',
    ticketId: '',
  });
  const blankAdjust = () => ({ id: stock[0]?.id ?? 0, counted: 0, note: '' });

  const [wd, setWd] = useState(blankWithdraw);
  const [adjustments, setAdjustments] = useState<
    {
      id: number;
      item: string;
      before: number;
      after: number;
      diff: number;
      note: string;
      date: string;
    }[]
  >([]);
  const [adj, setAdj] = useState(blankAdjust);

  // Warn before discarding a half-filled panel — the prototype's guard at :3010,
  // which the port had dropped. Only the open panel counts as dirty, exactly as
  // the prototype scoped it, so a stale closed panel never blocks navigation.
  const isWithdrawDirty =
    panel === 'withdraw' && JSON.stringify(wd) !== JSON.stringify(blankWithdraw());
  // แผงรับของถือสถานะของตัวเอง (ReceiveStockPanel) จึงบอกขึ้นมาแทนที่จะให้
  // หน้านี้เดาเอาจากก้อน state ที่มันไม่ได้ถืออยู่แล้ว
  const [addStockDirty, setAddStockDirty] = useState(false);

  /*
    พิมพ์ทีละใบ — หน้านี้มีสองอย่างที่พิมพ์ได้ แต่มี `.print-area` ได้ใบเดียว.

    ตั้งค่าว่าจะพิมพ์อะไรก่อน แล้วค่อยสั่งพิมพ์ — `window.print()` อ่านหน้าจอ
    ณ วินาทีที่ถูกเรียก ถ้าเรียกก่อน React วาดเสร็จ กระดาษจะออกมาเป็นของเดิม

    เคยรอด้วย `useEffect` + `requestAnimationFrame` ซึ่งวาดทันเหมือนกัน แต่บน
    iPhone แล้วไม่มีอะไรเกิดขึ้นเลย เพราะคำสั่งพิมพ์หลุดจากจังหวะที่นิ้วแตะไป
    แล้ว `flushSync` วาดเสร็จเดี๋ยวนั้น จึงสั่งพิมพ์ต่อได้ในจังหวะเดิม
    (เหตุผลเต็ม: lib/print/userGesture.ts)
  */
  const [printing, setPrinting] = useState<'list' | 'report' | null>(null);
  function printSheet(which: 'list' | 'report') {
    flushSync(() => setPrinting(which));
    window.print();
    setPrinting(null);
  }
  const isAddStockDirty = panel === 'add' && addStockDirty;
  const isAdjustDirty = panel === 'adjust' && JSON.stringify(adj) !== JSON.stringify(blankAdjust());
  useUnsavedChangesGuard(
    isWithdrawDirty || isAddStockDirty || isAdjustDirty,
    'มีข้อมูลสต็อกที่ยังไม่ได้บันทึก',
  );

  const [bulkRows, setBulkRows] = useState<
    {
      sku: string;
      name: string;
      shortName: string;
      category: string;
      shop: string;
      shopRaw: string;
      qty: number;
      cost: number;
      sellPrice: number;
      serviceCount: number;
      valid: boolean;
    }[]
  >([]);
  const [bulkFileName, setBulkFileName] = useState('');

  async function downloadStockTemplate() {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const data = [
      {
        SKU: 'SKU-EXAMPLE-01',
        ชื่อสินค้า: 'ฟิล์ม 3M CRM 40%',
        ชื่อย่อ: '3M40',
        หมวดหมู่: 'ฟิล์มกรองแสง',
        สาขา: 'FINNIX FILM เชียงใหม่',
        จำนวน: 10,
        ราคาทุน: 800,
        ราคาขาย: 1600,
        'จำนวนครั้ง Service (เฉพาะฟิล์มกันรอย)': '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, 'stock-import-template.xlsx');
  }

  async function handleBulkFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFileName(file.name);
    const XLSX = await import('xlsx');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const parsed = rows.map((r) => {
      const shopRaw = String(r['สาขา'] || '').trim();
      const shopMatch = accessibleShops.find((s) => s.name === shopRaw || s.id === shopRaw);
      const name = String(r['ชื่อสินค้า'] || '').trim();
      const category = String(r['หมวดหมู่'] || '').trim();
      return {
        sku: String(r['SKU'] || '').trim(),
        name,
        shortName: String(r['ชื่อย่อ'] || '').trim(),
        category,
        shop: shopMatch ? shopMatch.id : '',
        shopRaw,
        qty: Number(r['จำนวน']) || 0,
        cost: Number(r['ราคาทุน']) || 0,
        sellPrice: Number(r['ราคาขาย']) || 0,
        serviceCount: Number(r['จำนวนครั้ง Service (เฉพาะฟิล์มกันรอย)']) || 0,
        valid: !!(name && category && shopMatch),
      };
    });
    setBulkRows(parsed);
    e.target.value = '';
  }

  async function confirmBulkImport() {
    const validRows = bulkRows.filter((r) => r.valid);
    if (validRows.length === 0) return;
    // Categories arriving from the spreadsheet join the managed list for real.
    // This used to be a setState only, which is how "จอ" ended up on fifteen
    // products and in no dropdown anywhere.
    const newCats = [...new Set(validRows.map((r) => r.category))].filter(
      (c) => c && !categories.includes(c),
    );
    if (newCats.length) setCategories([...categories, ...newCats]);
    await actions.bulkImport?.(
      validRows.map((r) => ({
        sku: r.sku,
        name: r.name,
        shortName: r.shortName,
        category: r.category,
        shop: r.shop,
        qty: r.qty,
        cost: r.cost,
        sellPrice: r.sellPrice,
        // คอลัมน์นี้ถูกอ่านจากไฟล์มาตลอด แล้วถูกทิ้งตรงนี้จนถึง 0095
        serviceCount: r.serviceCount,
      })),
    );
    const skipped = bulkRows.length - validRows.length;
    setBulkRows([]);
    setBulkFileName('');
    setPanel(null);
    window.alert(
      `นำเข้าสำเร็จ ${validRows.length} รายการ` +
        (skipped > 0 ? ` (ข้าม ${skipped} แถวที่ข้อมูลไม่ครบ)` : ''),
    );
  }

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<StockItem | null>(null);
  const [search, setSearch] = useSearchFromUrl(initialSearch);
  const [branchFilter, setBranchFilter] = useState('all');

  /**
   * สมุดบัญชีสต็อก — กรองมาจากฐานข้อมูลแล้ว อ่านอย่างเดียว.
   *
   * เคยกรองที่นี่ด้วย `branchFilter` ของการ์ด "รายการสต็อก" ซึ่งอยู่คนละแท็บ
   * — ตารางถูกกรองด้วยปุ่มที่มองไม่เห็นบนหน้าจอขณะนั้น ตอนนี้แท็บนี้มีตัวกรอง
   * สาขาของตัวเองที่เห็นอยู่ตรงนั้น
   *
   * บันทึกที่แก้ได้ ไม่ใช่บันทึก จึงไม่มีอะไรให้กดนอกจากอ่าน
   */
  const ledgerRows = movements;

  /*
    ตัวกรองของสมุดบัญชีอยู่ใน URL ไม่ใช่ใน useState.

    เพราะคนที่กรองแล้วได้คำตอบ มักต้องส่งคำตอบนั้นให้คนอื่นดู — ลิงก์ที่กดแล้ว
    เห็นตารางเดียวกันคือสิ่งที่ใช้ส่งได้ และเป็นที่เดียวกับที่หน้าเซิร์ฟเวอร์
    อ่านเพื่อถามฐานข้อมูล สองฝั่งจึงไม่มีทางเห็นคนละชุด (แบบเดียวกับตัวกรอง
    ของแดชบอร์ด — components/dashboard/DashboardFilter.tsx)
  */
  const setLedgerParams = (updates: Record<string, string>) => {
    const next = new URLSearchParams(ledgerSearch.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.push(`${ledgerPath}?${next.toString()}`, { scroll: false });
  };
  const setLedgerList = (key: string, values: string[]) =>
    setLedgerParams({ [key]: ledgerParamValue(values) });
  const clearLedger = () =>
    setLedgerParams(Object.fromEntries(Object.values(LEDGER_PARAM).map((k) => [k, ''])));

  /*
    สาขาเลือกด้วยชื่อ แต่เก็บด้วยรหัส.

    ตัวกรองหลายค่าทำงานกับข้อความ ส่วนฐานข้อมูลรู้จักแต่รหัสสาขา การเก็บชื่อลง
    URL จะพังทันทีที่ร้านเปลี่ยนชื่อสาขา — ลิงก์เก่าจะกรองไม่เจออะไรเลย
  */
  const shopIdOf = (name: string) => accessibleShops.find((sh) => sh.name === name)?.id ?? name;

  /** ชื่อสินค้าที่เลือกได้ — รวมของที่เคยมีในสมุดแต่ถูกลบออกจากคลังไปแล้ว. */
  const ledgerNameOptions = [
    ...new Set([...stock.map((x) => x.name), ...movements.map((m) => m.itemName)]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'th'));
  const ledgerKindOptions = [...new Set([...LEDGER_KINDS, ...movements.map((m) => m.kind)])].filter(
    Boolean,
  );
  /*
    รายงานสต็อกของช่วงที่เลือก.

    ใช้ตัวกรองชุดเดียวกับตารางประวัติ ยกเว้นประเภทการเคลื่อนไหว — ยอดยกมา/
    รับเข้า/ใช้ไป ต้องนับทุกประเภท ไม่งั้นสี่ตัวเลขบวกลบกันไม่ลงตัว
  */
  const reportShown = !!(ledgerFilter.from && ledgerFilter.to);
  const reportProducts = stockScopedToAccess.filter(
    (s) =>
      (!ledgerFilter.shops.length || ledgerFilter.shops.includes(s.shop)) &&
      (!ledgerFilter.cats.length || ledgerFilter.cats.includes(s.category)) &&
      (!ledgerFilter.names.length || ledgerFilter.names.includes(s.name)),
  );
  const report = buildStockReport({
    products: reportProducts,
    movements: reportMovements,
    reworkByTicket,
    from: ledgerFilter.from,
    to: ledgerFilter.to,
  });
  const reportShopLabel = ledgerFilter.shops.length
    ? ledgerFilter.shops.map(shopName).join(', ')
    : 'ทุกสาขา';

  async function exportReportExcel() {
    const XLSX = await import('xlsx');
    /*
      หนึ่งบรรทัดต่อสินค้า และมีทั้งสองหน่วยในบรรทัดเดียว.

      คนเอาไฟล์นี้ไปทำต่อใน Excel — การซ่อนหน่วยที่สั่งซื้อไว้ในบรรทัดเล็ก
      แบบบนหน้าจอ จะกลายเป็นข้อมูลที่หายไปเมื่อกรองหรือ pivot
    */
    const data = report.rows.map((r) => ({
      สาขา: shopName(r.product.shop),
      ชนิดสินค้า: r.product.category,
      สินค้า: r.product.name,
      ชื่อย่อ: r.product.shortName || '',
      'ยกมา (ตร.ฟ.)': r.sqft.opening,
      'รับเข้า (ตร.ฟ.)': r.sqft.received,
      'ใช้ปกติ (ตร.ฟ.)': r.sqft.usedNormal,
      'งานแก้ไข/ของเสีย (ตร.ฟ.)': r.sqft.usedRework,
      'ใช้ไปรวม (ตร.ฟ.)': r.sqft.used,
      'คงเหลือ (ตร.ฟ.)': r.sqft.closing,
      หน่วยหลัก: r.subUnit,
      หน่วยที่สั่งซื้อ: r.sellUnit,
      'ยกมา (หน่วยสั่งซื้อ)': r.opening,
      'รับเข้า (หน่วยสั่งซื้อ)': r.received,
      'ใช้ไป (หน่วยสั่งซื้อ)': r.used,
      'คงเหลือ (หน่วยสั่งซื้อ)': r.closing,
      ต้องเบิก: r.reorder ? 'ให้เบิก' : '',
    }));
    /*
      จำนวนคันอยู่คนละชีต ไม่ใช่คอลัมน์ในชีตสินค้า.

      รถคันเดียวใช้สินค้าได้หลายชนิด ถ้าคันไปอยู่ในแถวของสินค้า คนที่ sum
      คอลัมน์นั้นใน Excel จะได้จำนวนรถที่มากกว่าความจริง โดยไม่มีอะไรเตือน
    */
    const cars = [...new Set(report.rows.map((r) => r.product.category))]
      .sort((a, b) => a.localeCompare(b, 'th'))
      .map((cat) => {
        const catRows = report.rows.filter((r) => r.product.category === cat);
        return {
          ชนิดสินค้า: cat,
          'ใช้ปกติ (คัน)': new Set(catRows.flatMap((r) => r.ticketsNormal)).size,
          'งานแก้ไข/ของเสีย (คัน)': new Set(catRows.flatMap((r) => r.ticketsRework)).size,
          'ทั้งหมด (คัน ไม่ซ้ำ)': new Set(
            catRows.flatMap((r) => [...r.ticketsNormal, ...r.ticketsRework]),
          ).size,
        };
      })
      .filter((r) => r['ทั้งหมด (คัน ไม่ซ้ำ)'] > 0);
    cars.push({
      ชนิดสินค้า: 'รวมทุกหมวด',
      'ใช้ปกติ (คัน)': new Set(report.rows.flatMap((r) => r.ticketsNormal)).size,
      'งานแก้ไข/ของเสีย (คัน)': new Set(report.rows.flatMap((r) => r.ticketsRework)).size,
      'ทั้งหมด (คัน ไม่ซ้ำ)': new Set(
        report.rows.flatMap((r) => [...r.ticketsNormal, ...r.ticketsRework]),
      ).size,
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'สรุปสต็อก');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cars), 'จำนวนคัน');
    XLSX.writeFile(wb, `stock-report-${ledgerFilter.from}-${ledgerFilter.to}.xlsx`);
  }

  /** ตารางมาจากหลายสาขาได้ไหม — ถ้าใช่ แถวต้องบอกว่าของตัวเองมาจากสาขาไหน. */
  const showLedgerShop = new Set(movements.map((m) => m.shop)).size > 1;

  /** ล็อตของสาขาที่กำลังดูอยู่ — เรียงตามที่โหลดมา คือใหม่สุดก่อน. */
  const lotRows = batches.filter((b) => {
    const product = stock.find((x) => x.id === b.stockId);
    return branchFilter === 'all' || product?.shop === branchFilter;
  });

  const [catFilter, setCatFilter] = useState('all');
  const [nameFilterSel, setNameFilterSel] = useState('all');
  // "ต่ำกว่าขั้นต่ำ" — the ใกล้หมด card counts these but there was no way to list
  // them, so restocking meant scrolling the whole catalogue looking for red rows.
  const [levelFilter, setLevelFilter] = useState<'all' | 'low'>('all');

  const visible = shopFilter === 'all' ? stock : stock.filter((s) => s.shop === shopFilter);
  const visibleWithdrawals =
    shopFilter === 'all' ? withdrawals : withdrawals.filter((w) => w.shop === shopFilter);
  const lowStock = visible.filter((s) => s.qty < s.min).length;
  const totalValue = visible.reduce((sum, i) => sum + i.qty * (i.cost || 0), 0);
  const shopScoped =
    branchFilter === 'all' ? visible : visible.filter((s) => s.shop === branchFilter);
  const catOptions = [...new Set(shopScoped.map((s) => s.category))];
  const catScoped =
    catFilter === 'all' ? shopScoped : shopScoped.filter((s) => s.category === catFilter);
  const nameOptions = [...new Set(catScoped.map((s) => s.name))];
  const filtered = catScoped.filter(
    (s) =>
      (nameFilterSel === 'all' || s.name === nameFilterSel) &&
      (levelFilter === 'all' || s.qty < s.min) &&
      matchesSearch(search, [s.name, s.shortName, s.sku, s.category]),
  );
  const filteredTotalValue = filtered.reduce((sum, i) => sum + i.qty * (i.cost || 0), 0);
  const exportShopIds = accessibleShops
    .map((sh) => sh.id)
    .filter((id) => filtered.some((s) => s.shop === id));
  const exportGroups = exportShopIds.map((id) => ({
    shopId: id,
    items: filtered
      .filter((s) => s.shop === id)
      .sort(
        (a, b) => a.category.localeCompare(b.category, 'th') || a.name.localeCompare(b.name, 'th'),
      ),
  }));

  /*
    "บันทึกแล้ว" — บอกว่าอะไรถูกบันทึก (ร้านขอ 8 ธ.ค. 2569).

    แผงปิดลงไปเฉย ๆ คือคำตอบที่กำกวม: บันทึกสำเร็จ กับกดปิดไปเอง หน้าตาเหมือนกัน
    ทุกประการ และโมดูลนี้แก้ของที่เป็นตัวเลขของจริงบนชั้น — ความไม่แน่ใจว่า
    "กดไปแล้วหรือยัง" จบลงด้วยการกดซ้ำ ซึ่งที่นี่แปลว่าเบิกซ้ำ
  */
  const [saved, setSaved] = useState<string | null>(null);

  async function submitWithdraw() {
    if (!wd.id) return;
    await actions.withdraw?.({
      id: wd.id,
      qty: Number(wd.qty),
      type: wd.type,
      reason: wd.reason,
      ticketId: wd.ticketId,
    });
    setPanel(null);
    setSaved(
      `บันทึกการเบิกแล้ว · ${stock.find((s) => s.id === wd.id)?.name ?? ''} ${fmt(Number(wd.qty))}`,
    );
  }

  function startEdit(s: StockItem) {
    setEditingId(s.id);
    setEditForm({ ...s });
  }
  async function saveEdit() {
    if (!editForm) return;
    await actions.saveProduct?.({
      id: editingId,
      name: editForm.name,
      shortName: editForm.shortName,
      sku: editForm.sku,
      category: editForm.category,
      qty: Number(editForm.qty),
      min: Number(editForm.min),
      cost: Number(editForm.cost),
      sellPrice: Number(editForm.sellPrice),
      unitSize: Number(editForm.unitSize) || 0,
      unitLabel: editForm.unitLabel ?? '',
      serviceCount: Number(editForm.serviceCount) || 0,
    });
    setEditingId(null);
    setEditForm(null);
    setSaved(`บันทึกสินค้าแล้ว · ${editForm.name}`);
  }
  async function deleteStockItem(id: number) {
    if (window.confirm('ยืนยันการลบสินค้านี้ออกจากสต็อก?')) {
      const name = stock.find((s) => s.id === id)?.name ?? '';
      await actions.deleteProduct?.(id);
      setSaved(`ลบสินค้าแล้ว · ${name}`);
    }
  }

  async function submitAdjust() {
    const item = stock.find((s) => s.id === adj.id);
    const diff = Number(adj.counted) - (item?.qty || 0);
    setAdjustments([
      {
        id: Date.now(),
        item: item?.name || '',
        before: item?.qty || 0,
        after: Number(adj.counted),
        diff,
        note: adj.note,
        date: 'วันนี้',
      },
      ...adjustments,
    ]);
    await actions.adjustStock?.({ id: adj.id, counted: Number(adj.counted) });
    setPanel(null);
    setAdj({ id: stock[0]?.id ?? 0, counted: 0, note: '' });
    setSaved(`ปรับสต็อกแล้ว · ${item?.name ?? ''} เหลือ ${fmt(Number(adj.counted))}`);
  }

  async function exportExcel() {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    if (exportGroups.length === 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([]), 'สต็อก');
    } else {
      exportGroups.forEach((g) => {
        const data = g.items.map((s) => ({
          ชื่อย่อสินค้า: s.shortName || '-',
          สินค้า: s.name,
          หมวด: s.category,
          คงเหลือ: s.qty,
          ขั้นต่ำ: s.min,
          'ราคา/หน่วย': s.cost || 0,
          มูลค่ารวม: s.qty * (s.cost || 0),
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const sheetName =
          shopName(g.shopId)
            .replace(/[:\\/?*[\]]/g, '')
            .slice(0, 31) || g.shopId;
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      });
    }
    XLSX.writeFile(wb, `stock-${branchFilter}-${exportStamp()}.xlsx`);
  }
  function exportPDF() {
    window.print();
  }

  const adjustItem = stock.find((s) => s.id === adj.id);

  return (
    <OptionManageProvider canManage={can('options.manage')}>
      <div className="fade-page">
        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
          <h1 className="text-xl font-bold">สต็อกสินค้า</h1>
          <div className="flex gap-2 flex-wrap">
            {can('stock.addProduct') && (
              <button
                onClick={() => setPanel(panel === 'add' ? null : 'add')}
                className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'add' ? 'btn-primary' : 'btn-outline'}`}
              >
                <i className="fa-solid fa-cart-plus"></i>เพิ่มสินค้า
              </button>
            )}
            {can('stock.adjustStock') && (
              <button
                onClick={() => setPanel(panel === 'adjust' ? null : 'adjust')}
                className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'adjust' ? 'btn-primary' : 'btn-outline'}`}
              >
                <i className="fa-solid fa-scale-balanced"></i>ปรับสต็อก
              </button>
            )}
            {can('stock.withdraw') && (
              <button
                onClick={() => setPanel(panel === 'withdraw' ? null : 'withdraw')}
                className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'withdraw' ? 'btn-primary' : 'btn-outline'}`}
              >
                <i className="fa-solid fa-arrow-up-from-bracket"></i>เบิกใช้ภายใน
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setPanel(panel === 'price' ? null : 'price')}
                className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'price' ? 'btn-primary' : 'btn-outline'}`}
              >
                <i className="fa-solid fa-tags"></i>ตั้งราคาฟิล์ม/กันรอย
              </button>
            )}
            <button
              onClick={() => setPanel(panel === 'lots' ? null : 'lots')}
              className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'lots' ? 'btn-primary' : 'btn-outline'}`}
            >
              <i className="fa-solid fa-layer-group"></i>ล็อตสินค้า
            </button>
            <button
              onClick={() => setPanel(panel === 'ledger' ? null : 'ledger')}
              className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'ledger' ? 'btn-primary' : 'btn-outline'}`}
            >
              <i className="fa-solid fa-clock-rotate-left"></i>ประวัติสต็อก
            </button>
            {can('stock.editDelete') && (
              <button
                onClick={() => setPanel(panel === 'insurance' ? null : 'insurance')}
                className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'insurance' ? 'btn-primary' : 'btn-outline'}`}
              >
                <i className="fa-solid fa-shield-halved"></i>ตั้งราคาประกัน
              </button>
            )}
            {can('stock.addProduct') && (
              <button
                onClick={() => setPanel(panel === 'bulk' ? null : 'bulk')}
                className={`text-sm px-3.5 py-2 rounded-xl font-semibold flex items-center gap-2 ${panel === 'bulk' ? 'btn-primary' : 'btn-outline'}`}
              >
                <i className="fa-solid fa-file-arrow-up"></i>นำเข้าหลาย SKU
              </button>
            )}
          </div>
        </div>

        {panel === 'bulk' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-1">นำเข้าสินค้าหลาย SKU พร้อมกัน</p>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
              ดาวน์โหลด template กรอกข้อมูลในไฟล์
              แล้วอัปโหลดกลับเข้าระบบเพื่อขึ้นทะเบียนสินค้าใหม่หลายรายการพร้อมกัน
            </p>
            <div className="flex flex-wrap gap-2 mb-4">
              <button
                onClick={downloadStockTemplate}
                className="btn-outline text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5"
              >
                <i className="fa-solid fa-file-arrow-down"></i>ดาวน์โหลด Template
              </button>
              <label className="btn-outline text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5 cursor-pointer">
                <i className="fa-solid fa-file-arrow-up"></i>
                {bulkFileName || 'เลือกไฟล์ที่กรอกแล้ว...'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleBulkFile}
                />
              </label>
            </div>
            {bulkRows.length > 0 && (
              <>
                <div className="overflow-x-auto mb-3">
                  <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                    <thead>
                      <tr>
                        {['SKU', 'ชื่อสินค้า', 'หมวดหมู่', 'สาขา'].map((h) => (
                          <th
                            key={h}
                            className="text-xs text-left px-2 py-2"
                            style={{
                              borderBottom: '1px solid var(--line)',
                              color: 'var(--ink-soft)',
                            }}
                          >
                            {h}
                          </th>
                        ))}
                        <th
                          className="text-xs text-right px-2 py-2"
                          style={{
                            borderBottom: '1px solid var(--line)',
                            color: 'var(--ink-soft)',
                          }}
                        >
                          จำนวน
                        </th>
                        <th
                          className="text-xs text-right px-2 py-2"
                          style={{
                            borderBottom: '1px solid var(--line)',
                            color: 'var(--ink-soft)',
                          }}
                        >
                          ราคาขาย
                        </th>
                        <th
                          className="text-xs text-center px-2 py-2"
                          style={{
                            borderBottom: '1px solid var(--line)',
                            color: 'var(--ink-soft)',
                          }}
                        >
                          สถานะ
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {bulkRows.map((r, i) => (
                        <tr key={i}>
                          <td
                            className="text-xs px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {r.sku || '-'}
                          </td>
                          <td
                            className="text-xs px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {r.name || '-'}
                          </td>
                          <td
                            className="text-xs px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {r.category || '-'}
                          </td>
                          <td
                            className="text-xs px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {r.shopRaw || '-'}
                          </td>
                          <td
                            className="text-xs text-right px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {r.qty}
                          </td>
                          <td
                            className="text-xs text-right px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {fmt(r.sellPrice)}
                          </td>
                          <td
                            className="text-xs text-center px-2 py-1.5"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {r.valid ? (
                              <span style={{ color: '#4C7A3E' }} title="พร้อมนำเข้า">
                                <i className="fa-solid fa-circle-check"></i>
                              </span>
                            ) : (
                              <span
                                style={{ color: '#B23A48' }}
                                title="ข้อมูลไม่ครบ (ต้องมีชื่อสินค้า, หมวดหมู่, และสาขาที่ตรงกับชื่อสาขาในระบบ)"
                              >
                                <i className="fa-solid fa-triangle-exclamation"></i>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
                  พร้อมนำเข้า {bulkRows.filter((r) => r.valid).length} จาก {bulkRows.length} แถว{' '}
                  {bulkRows.some((r) => !r.valid) && '(แถวที่มีเครื่องหมายเตือนจะถูกข้าม)'}
                </p>
                <button
                  onClick={confirmBulkImport}
                  disabled={bulkRows.filter((r) => r.valid).length === 0}
                  className="btn-primary w-full rounded-xl py-2.5 text-sm font-semibold"
                  style={{ opacity: bulkRows.filter((r) => r.valid).length === 0 ? 0.5 : 1 }}
                >
                  ยืนยันนำเข้า {bulkRows.filter((r) => r.valid).length} รายการ
                </button>
              </>
            )}
          </div>
        )}

        {panel === 'lots' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-1">ล็อตสินค้า (ต้นทุนแต่ละรอบ)</p>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
              รับของแต่ละรอบเก็บราคาของรอบนั้น ใช้ของเก่าก่อน —
              ต้นทุนเฉลี่ยของสินค้าคำนวณจากล็อตที่เหลือ
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ color: 'var(--ink-soft)' }}>
                    <th className="text-left font-medium py-2">วันที่รับ</th>
                    <th className="text-left font-medium py-2">สินค้า</th>
                    <th className="text-left font-medium py-2">ผู้ขาย / ใบส่งของ</th>
                    <th className="text-right font-medium py-2">รับมา</th>
                    <th className="text-right font-medium py-2">เหลือ</th>
                    {canSeePrices && <th className="text-right font-medium py-2">ต้นทุน/หน่วย</th>}
                    {canSeePrices && <th className="text-right font-medium py-2">มูลค่าคงเหลือ</th>}
                  </tr>
                </thead>
                <tbody>
                  {lotRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={canSeePrices ? 7 : 5}
                        className="py-3 text-xs"
                        style={{ color: 'var(--ink-faint)' }}
                      >
                        ยังไม่มีล็อตในสาขานี้
                      </td>
                    </tr>
                  )}
                  {lotRows.map((b) => {
                    const product = stock.find((x) => x.id === b.stockId);
                    return (
                      <tr key={b.id} style={{ borderTop: '1px solid var(--line)' }}>
                        <td className="py-2 whitespace-nowrap text-xs">
                          {fmtThaiDate(new Date(`${b.receivedAt}T00:00:00`))}
                        </td>
                        <td className="py-2">{product?.name ?? `#${b.stockId}`}</td>
                        <td className="py-2 text-xs">
                          {[b.supplier, b.docNo].filter(Boolean).join(' · ') ||
                            String.fromCharCode(8212)}
                          {b.note && <div style={{ color: 'var(--ink-faint)' }}>{b.note}</div>}
                        </td>
                        <td className="py-2 text-right">{b.qtyReceived}</td>
                        <td
                          className="py-2 text-right font-semibold"
                          style={{ color: b.qtyRemaining > 0 ? undefined : 'var(--ink-faint)' }}
                        >
                          {b.qtyRemaining}
                        </td>
                        {canSeePrices && <td className="py-2 text-right">{fmt(b.unitCost)}</td>}
                        {canSeePrices && (
                          <td className="py-2 text-right font-semibold">
                            {fmt(b.qtyRemaining * b.unitCost)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {panel === 'ledger' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-1">ประวัติการเคลื่อนไหวสต็อก</p>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
              ทุกครั้งที่จำนวนเปลี่ยน พร้อมจำนวนก่อน/หลัง — รับเข้า, ตัดจากใบงาน, เบิกใช้, ปรับสต็อก
            </p>

            <div className="flex flex-wrap items-center gap-2 mb-2">
              {/* สาขาก่อน เพราะเป็นคำถามแรกของคนที่มาตรวจ: ของหายที่ไหน */}
              {accessibleShops.length > 1 && (
                <MultiSelectFilter
                  ariaLabel="กรองประวัติสต็อกตามสาขา"
                  label="ทุกสาขา"
                  unit="สาขา"
                  options={accessibleShops.map((sh) => sh.name)}
                  values={ledgerFilter.shops.map(shopName)}
                  onChange={(next) => setLedgerList(LEDGER_PARAM.shops, next.map(shopIdOf))}
                />
              )}
              <MultiSelectFilter
                ariaLabel="กรองประวัติสต็อกตามชื่อสินค้า"
                label="ทุกสินค้า"
                unit="สินค้า"
                options={ledgerNameOptions}
                values={ledgerFilter.names}
                onChange={(next) => setLedgerList(LEDGER_PARAM.names, next)}
              />
              <MultiSelectFilter
                ariaLabel="กรองประวัติสต็อกตามชนิดสินค้า"
                label="ทุกชนิดสินค้า"
                unit="ชนิด"
                options={categories}
                values={ledgerFilter.cats}
                onChange={(next) => setLedgerList(LEDGER_PARAM.cats, next)}
              />
              <MultiSelectFilter
                ariaLabel="กรองประวัติสต็อกตามประเภทการเคลื่อนไหว"
                label="ทุกประเภท"
                unit="ประเภท"
                options={ledgerKindOptions}
                values={ledgerFilter.kinds}
                onChange={(next) => setLedgerList(LEDGER_PARAM.kinds, next)}
              />
              <div className="flex items-center gap-1.5">
                <span className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  ตั้งแต่
                </span>
                <ThaiDateInput
                  ariaLabel="ประวัติสต็อก ตั้งแต่วันที่"
                  className="field text-xs px-2 py-1.5"
                  value={ledgerFilter.from}
                  onChange={(v) => setLedgerParams({ [LEDGER_PARAM.from]: v })}
                />
                <span className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  ถึง
                </span>
                <ThaiDateInput
                  ariaLabel="ประวัติสต็อก ถึงวันที่"
                  className="field text-xs px-2 py-1.5"
                  value={ledgerFilter.to}
                  onChange={(v) => setLedgerParams({ [LEDGER_PARAM.to]: v })}
                />
              </div>
              {reportShown && (
                <>
                  <button
                    type="button"
                    onClick={exportReportExcel}
                    className="text-xs px-2.5 py-1.5 rounded-lg font-semibold"
                    style={{ border: '1.5px solid var(--line)', color: '#1F6F4A' }}
                  >
                    <i className="fa-solid fa-file-excel" /> Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => printSheet('report')}
                    className="text-xs px-2.5 py-1.5 rounded-lg font-semibold"
                    style={{ border: '1.5px solid var(--line)', color: '#B23A48' }}
                  >
                    <i className="fa-solid fa-file-pdf" /> PDF
                  </button>
                </>
              )}
              {isLedgerFiltered(ledgerFilter) && (
                <button
                  type="button"
                  onClick={clearLedger}
                  className="text-xs px-2.5 py-1.5 rounded-lg"
                  style={{ border: '1.5px solid var(--line)', color: 'var(--ink-soft)' }}
                >
                  {/* "ทั้งหมด" เพราะแต่ละตัวกรองมีปุ่มล้างของตัวเองอยู่ในกล่องของมัน
                      สองปุ่มที่เขียนเหมือนกันแต่ทำคนละอย่าง คือปุ่มที่กดผิด */}
                  ล้างตัวกรองทั้งหมด
                </button>
              )}
            </div>

            {/*
              รายงานต้องมีช่วงเวลา — "ยกมา" ไม่มีความหมายถ้าไม่มีวันเริ่มต้น
              และการเดาช่วงให้เอง คือการให้ตัวเลขที่ไม่มีใครสั่ง
            */}
            {reportShown ? (
              // ไม่มีกรอบนอกอีกชั้น — แต่ละหมวดเป็นการ์ดของตัวเองอยู่แล้ว
              <div className="mb-3">
                <StockReportView
                  report={report}
                  from={ledgerFilter.from}
                  to={ledgerFilter.to}
                  shopLabel={reportShopLabel}
                  lowSqft={LOW_SQFT}
                />
              </div>
            ) : (
              <p
                className="rounded-xl p-3 mb-3 text-xs"
                style={{ border: '1px dashed var(--line)', color: 'var(--ink-soft)' }}
              >
                <i className="fa-solid fa-chart-column" /> เลือก “ตั้งแต่” และ “ถึง”
                เพื่อดูรายงานสรุปสต็อก (ยกมา · รับเข้า · ใช้ไป · คงเหลือ) และส่งออก PDF / Excel
              </p>
            )}

            {/*
              บอกว่ากองนี้ถูกตัด ไม่ใช่ปล่อยให้เข้าใจว่าเท่านี้คือทั้งหมด —
              สมุดบัญชีไม่มีวันเล็กลง หน้าที่เปิดมาเฉย ๆ จึงอ่านแค่ของล่าสุด
            */}
            <p className="text-xs mb-3" style={{ color: 'var(--ink-faint)' }}>
              {isLedgerFiltered(ledgerFilter)
                ? `พบ ${ledgerRows.length} รายการตามตัวกรองนี้ — ค้นจากทั้งสมุด ไม่ใช่เฉพาะที่เห็นล่าสุด`
                : ledgerCapped
                  ? `แสดง ${ledgerRows.length} รายการล่าสุด — เลือกช่วงเวลาหรือสินค้า เพื่อค้นย้อนหลังทั้งหมด`
                  : `ทั้งหมด ${ledgerRows.length} รายการ`}
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ color: 'var(--ink-soft)' }}>
                    <th className="text-left font-medium py-2">วันที่</th>
                    {/* สาขาอยู่ในตารางก็ต่อเมื่อแถวมาจากหลายสาขาได้จริง —
                        คอลัมน์ที่ทุกแถวเขียนเหมือนกัน คือคอลัมน์ที่กินที่เปล่า */}
                    {showLedgerShop && <th className="text-left font-medium py-2">สาขา</th>}
                    <th className="text-left font-medium py-2">สินค้า</th>
                    <th className="text-left font-medium py-2">ประเภท</th>
                    <th className="text-left font-medium py-2">เอกสาร</th>
                    <th className="text-right font-medium py-2">เปลี่ยน</th>
                    <th className="text-right font-medium py-2">ก่อน &rarr; หลัง</th>
                    {canSeePrices && <th className="text-right font-medium py-2">ต้นทุน</th>}
                    <th className="text-left font-medium py-2">โดย</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={(canSeePrices ? 8 : 7) + (showLedgerShop ? 1 : 0)}
                        className="py-3 text-xs"
                        style={{ color: 'var(--ink-faint)' }}
                      >
                        {isLedgerFiltered(ledgerFilter)
                          ? 'ไม่มีรายการที่ตรงกับตัวกรองนี้'
                          : 'ยังไม่มีประวัติสต็อก'}
                      </td>
                    </tr>
                  )}
                  {ledgerRows.map((m) => (
                    <tr key={m.id} style={{ borderTop: '1px solid var(--line)' }}>
                      <td className="py-2 whitespace-nowrap text-xs">
                        {fmtThaiDate(new Date(m.movedAt))}
                      </td>
                      {showLedgerShop && (
                        <td className="py-2 text-xs whitespace-nowrap">{shopName(m.shop)}</td>
                      )}
                      <td className="py-2">{m.itemName}</td>
                      <td className="py-2 text-xs">{m.kind}</td>
                      <td className="py-2 text-xs">{m.documentId || String.fromCharCode(8212)}</td>
                      <td
                        className="py-2 text-right font-semibold"
                        style={{ color: m.change < 0 ? '#B23A48' : '#4C7A3E' }}
                      >
                        {m.change > 0 ? `+${m.change}` : m.change}
                      </td>
                      <td className="py-2 text-right text-xs" style={{ color: 'var(--ink-soft)' }}>
                        {m.qtyBefore} &rarr; {m.qtyAfter}
                      </td>
                      {/* The money the movement carried, taken from the lots it
                          actually drew on — not a quantity times an average. */}
                      {canSeePrices && (
                        <td className="py-2 text-right text-xs">
                          {m.costTotal ? fmt(Math.abs(m.costTotal)) : '—'}
                        </td>
                      )}
                      <td className="py-2 text-xs">{m.movedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {panel === 'insurance' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-1">ตั้งราคาประกันฟิล์มกันรอย</p>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
              แก้ไขได้ตลอด ประกันที่ขายไปแล้วเก็บราคาและความคุ้มครองของตัวเองไว้ จึงไม่กระทบย้อนหลัง
            </p>

            <div className="overflow-x-auto mb-3">
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ color: 'var(--ink-soft)' }}>
                    <th className="text-left font-medium py-2">แผน</th>
                    <th className="text-right font-medium py-2">ราคา</th>
                    <th className="text-center font-medium py-2">ความคุ้มครอง</th>
                    <th className="text-center font-medium py-2">ระยะเวลา</th>
                    <th className="text-center font-medium py-2">สถานะ</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {plans.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-3 text-xs"
                        style={{ color: 'var(--ink-faint)' }}
                      >
                        ยังไม่มีแผนประกัน
                      </td>
                    </tr>
                  )}
                  {plans.map((p) => (
                    <tr key={p.id} style={{ borderTop: '1px solid var(--line)' }}>
                      <td className="py-2 font-medium">{p.name}</td>
                      <td className="py-2 text-right">{fmt(p.price)}</td>
                      <td className="py-2 text-center text-xs">
                        {p.bigPieces} ชิ้นใหญ่, {p.smallPieces} ชิ้นเล็ก
                      </td>
                      <td className="py-2 text-center text-xs">{p.months} เดือน</td>
                      <td className="py-2 text-center text-xs">
                        {p.active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button
                          onClick={() => setPlanDraft({ ...p })}
                          className="btn-outline text-xs px-2.5 py-1 rounded-lg mr-1.5"
                          aria-label={`แก้ไขแผนประกัน ${p.name}`}
                        >
                          <i className="fa-solid fa-pen"></i>
                        </button>
                        <button
                          onClick={() => removePlan(p)}
                          className="text-xs px-2"
                          style={{ color: '#B23A48' }}
                          aria-label={`ลบแผนประกัน ${p.name}`}
                        >
                          <i className="fa-solid fa-trash"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {planDraft ? (
              <div className="rounded-xl p-3" style={{ background: 'var(--paper)' }}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                  <div className="sm:col-span-3">
                    <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                      ชื่อแผน
                    </label>
                    <input
                      aria-label="ชื่อแผนประกัน"
                      value={planDraft.name}
                      onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })}
                      placeholder="เช่น ประกันฟิล์มกันรอย 1 ปี"
                      className="field w-full text-sm px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                      ราคา (บาท)
                    </label>
                    <input
                      aria-label="ราคาแผนประกัน"
                      type="number"
                      value={planDraft.price}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, price: Number(e.target.value) })
                      }
                      className="field w-full text-sm px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                      ความคุ้มครอง — ชิ้นใหญ่
                    </label>
                    <input
                      aria-label="ชิ้นใหญ่"
                      type="number"
                      value={planDraft.bigPieces}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, bigPieces: Number(e.target.value) })
                      }
                      className="field w-full text-sm px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                      ชิ้นเล็ก
                    </label>
                    <input
                      aria-label="ชิ้นเล็ก"
                      type="number"
                      value={planDraft.smallPieces}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, smallPieces: Number(e.target.value) })
                      }
                      className="field w-full text-sm px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                      ระยะเวลา (เดือน)
                    </label>
                    <input
                      aria-label="ระยะเวลาคุ้มครอง"
                      type="number"
                      value={planDraft.months}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, months: Number(e.target.value) })
                      }
                      className="field w-full text-sm px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                      เงื่อนไขเพิ่มเติม
                    </label>
                    <input
                      aria-label="เงื่อนไขแผนประกัน"
                      value={planDraft.terms}
                      onChange={(e) => setPlanDraft({ ...planDraft, terms: e.target.value })}
                      className="field w-full text-sm px-3 py-2"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm mb-3">
                  <input
                    type="checkbox"
                    checked={planDraft.active}
                    onChange={(e) => setPlanDraft({ ...planDraft, active: e.target.checked })}
                    className="w-4 h-4"
                  />
                  เปิดให้เลือกในใบงาน
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setPlanDraft(null)}
                    className="btn-outline flex-1 rounded-lg py-2 text-sm"
                  >
                    ยกเลิก
                  </button>
                  <button
                    onClick={savePlan}
                    className="btn-primary flex-1 rounded-lg py-2 text-sm font-semibold"
                  >
                    บันทึกแผน
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setPlanDraft(blankPlan())}
                className="btn-outline text-sm px-3.5 py-2 rounded-xl font-semibold"
              >
                <i className="fa-solid fa-plus mr-1.5"></i>เพิ่มแผนประกัน
              </button>
            )}
          </div>
        )}

        {panel === 'price' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-1">ตั้งราคาฟิล์มกรองแสง / ฟิล์มกันรอย</p>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
              ราคาแปรผันตาม ชื่อสินค้า &rarr; ตำแหน่งติดตั้ง &rarr; ประเภทรถ ตั้งค่าได้เฉพาะแอดมิน
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  ชนิดสินค้า
                </label>
                <select
                  value={priceProdCat}
                  aria-label="ชนิดสินค้าสำหรับตั้งราคา"
                  onChange={(e) => {
                    setPriceProdCat(e.target.value);
                    setPriceProd('');
                  }}
                  className="field w-full text-sm px-3 py-2"
                >
                  <option value="ฟิล์มกรองแสง">ฟิล์มกรองแสง</option>
                  <option value="ฟิล์มกันรอย">ฟิล์มกันรอย</option>
                </select>
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  สินค้า
                </label>
                <select
                  value={priceProd}
                  aria-label="สินค้าสำหรับตั้งราคา"
                  onChange={(e) => setPriceProd(e.target.value)}
                  className="field w-full text-sm px-3 py-2"
                >
                  <option value="">เลือกสินค้า...</option>
                  {[
                    ...new Set(stock.filter((s) => s.category === priceProdCat).map((s) => s.name)),
                  ].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  ราคาของ
                </label>
                <select
                  value={priceShop}
                  aria-label="สาขาสำหรับตั้งราคา"
                  onChange={(e) => setPriceShop(e.target.value)}
                  className="field w-full text-sm px-3 py-2"
                >
                  <option value="">ราคากลาง (ทุกสาขา)</option>
                  {accessibleShops.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-faint)' }}>
              {priceShop
                ? 'ราคาเฉพาะสาขานี้ ทับราคากลาง — เว้นว่างไว้ = ใช้ราคากลาง'
                : 'ราคากลางใช้กับทุกสาขาที่ไม่ได้ตั้งราคาของตัวเอง'}
            </p>
            {priceProd ? (
              <div className="overflow-x-auto">
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <th
                        className="text-xs text-left px-2 py-2"
                        style={{ borderBottom: '1px solid var(--line)', color: 'var(--ink-soft)' }}
                      >
                        ตำแหน่งติดตั้ง \ ประเภทรถ
                      </th>
                      {carTypes.map((ct) => (
                        <th
                          key={ct}
                          className="text-xs px-2 py-2 whitespace-nowrap"
                          style={{
                            borderBottom: '1px solid var(--line)',
                            color: 'var(--ink-soft)',
                          }}
                        >
                          {ct}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(priceProdCat === 'ฟิล์มกรองแสง' ? filmPositions : wrapPositions).map(
                      (pos) => (
                        <tr key={pos}>
                          <td
                            className="text-xs font-medium px-2 py-1.5 whitespace-nowrap"
                            style={{ borderBottom: '1px solid var(--line)' }}
                          >
                            {pos}
                          </td>
                          {carTypes.map((ct) => (
                            <td
                              key={ct}
                              className="px-1 py-1"
                              style={{ borderBottom: '1px solid var(--line)' }}
                            >
                              <input
                                type="number"
                                aria-label={`ราคา ${pos} ${ct}`}
                                value={getFilmPrice(priceProdCat, priceProd, pos, ct)}
                                onChange={(e) =>
                                  setFilmPrice(priceProdCat, priceProd, pos, ct, e.target.value)
                                }
                                placeholder={String(
                                  inheritedFilmPrice(priceProdCat, priceProd, pos, ct) || 0,
                                )}
                                title={
                                  inheritedFilmPrice(priceProdCat, priceProd, pos, ct)
                                    ? 'เว้นว่าง = ใช้ราคากลาง'
                                    : undefined
                                }
                                className="field text-xs px-2 py-1.5 w-24"
                              />
                            </td>
                          ))}
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                เลือกสินค้าด้านบนเพื่อตั้งราคา
              </p>
            )}
          </div>
        )}

        <PeriodShopFilter
          shopFilter={shopFilter}
          setShopFilter={setShopFilter}
          period={period}
          setPeriod={setPeriod}
          periodValue={periodValue}
          setPeriodValue={setPeriodValue}
          rangeStart={rangeStart}
          setRangeStart={setRangeStart}
          rangeEnd={rangeEnd}
          setRangeEnd={setRangeEnd}
          allowAllShops={canSeeAllShops}
          shopOptions={accessibleShops}
        />

        {panel === 'add' && (
          <ReceiveStockPanel
            stock={stockScopedToAccess}
            categories={categories}
            setCategories={setCategories}
            shops={accessibleShops}
            suppliers={suppliers}
            paymentSources={paymentSources}
            today={today}
            canSeePrices={canSeePrices}
            receiveAction={actions.receiveDelivery}
            onDirtyChange={setAddStockDirty}
            onDone={() => {
              setAddStockDirty(false);
              setPanel(null);
            }}
          />
        )}

        {panel === 'adjust' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-3">ปรับสต็อกให้ตรงกับการนับจริง</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <div className="sm:col-span-1">
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  สินค้า
                </label>
                <SearchableSelect
                  label="สินค้าที่ต้องการปรับสต็อก"
                  placeholder="พิมพ์ชื่อสินค้าหรือสาขาเพื่อค้นหา"
                  options={productOptions}
                  value={String(adj.id)}
                  onChange={(v) => setAdj({ ...adj, id: Number(v) })}
                />
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  ในระบบ
                </label>
                <div className="field text-sm px-3 py-2" style={{ color: 'var(--ink-soft)' }}>
                  {adjustItem?.qty ?? '-'}
                </div>
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  นับได้จริง
                </label>
                <input
                  type="number"
                  value={adj.counted}
                  onChange={(e) => setAdj({ ...adj, counted: Number(e.target.value) })}
                  className="field w-full text-sm px-3 py-2"
                />
              </div>
            </div>
            <div className="mb-3">
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                หมายเหตุ
              </label>
              <input
                value={adj.note}
                onChange={(e) => setAdj({ ...adj, note: e.target.value })}
                placeholder="เช่น นับสต็อกประจำเดือน"
                className="field w-full text-sm px-3 py-2"
              />
            </div>
            <button
              onClick={submitAdjust}
              className="btn-primary w-full rounded-xl py-2.5 text-sm font-semibold"
            >
              บันทึกการปรับสต็อก
            </button>
          </div>
        )}

        {panel === 'withdraw' && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-3">เบิกสต็อกใช้ภายใน</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  สินค้า
                </label>
                <SearchableSelect
                  label="สินค้าที่ต้องการเบิก"
                  placeholder="พิมพ์ชื่อสินค้าหรือสาขาเพื่อค้นหา"
                  options={productOptions}
                  value={String(wd.id)}
                  onChange={(v) => setWd({ ...wd, id: Number(v) })}
                />
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  จำนวน
                </label>
                <input
                  type="number"
                  value={wd.qty}
                  onChange={(e) => setWd({ ...wd, qty: Number(e.target.value) })}
                  className="field w-full text-sm px-3 py-2"
                />
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  ประเภทการเบิก
                </label>
                <select
                  value={wd.type}
                  aria-label="ประเภทการเบิกใช้"
                  onChange={(e) => setWd({ ...wd, type: e.target.value })}
                  className="field w-full text-sm px-3 py-2"
                >
                  <option>สินค้าตัวอย่าง</option>
                  <option>ของแถมลูกค้า</option>
                  <option>ใช้ภายในร้าน</option>
                  <option>ของเสีย/ตัดบัญชี</option>
                  <option>อื่นๆ</option>
                </select>
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  เหตุผล
                </label>
                {/*
                  ช่องนี้มีมาตลอด แต่ไม่เคยถูกเก็บจนถึง 0093 — ประวัติจึงบอกได้
                  แค่ว่าใครเบิกอะไรไป และร้านต้องเดินไปถามคนเบิกทุกครั้ง
                */}
                <input
                  aria-label="เหตุผลที่เบิก"
                  value={wd.reason}
                  onChange={(e) => setWd({ ...wd, reason: e.target.value })}
                  placeholder="เช่น ติดฟิล์มกระจกหน้าร้าน / ตัวอย่างให้ลูกค้าดู"
                  className="field w-full text-sm px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  เลขที่ใบงาน (ถ้าเบิกไปใช้กับงานลูกค้า)
                </label>
                {/*
                  ว่างได้ และเป็นค่าที่ถูกสำหรับการเบิกส่วนใหญ่ — ของที่เบิกไป
                  ใช้ในร้านไม่ได้ผูกกับงานของใคร ส่วนของที่ผูก จะไปโผล่ในใบงาน
                  นั้นเอง (0093)
                */}
                <SearchableSelect
                  label="เลขที่ใบงานที่เกี่ยวข้อง"
                  placeholder="เว้นว่างได้ ถ้าเบิกใช้ในร้าน"
                  options={[
                    { value: '', label: 'ไม่ผูกกับใบงาน (เบิกใช้ในร้าน)' },
                    ...openTickets.map((t) => ({
                      value: t.id,
                      label: t.id,
                      note: [t.customer, t.plate].filter(Boolean).join(' · '),
                    })),
                  ]}
                  value={wd.ticketId}
                  onChange={(v) => setWd({ ...wd, ticketId: v })}
                />
              </div>
            </div>
            <button
              onClick={submitWithdraw}
              className="btn-primary w-full rounded-xl py-2.5 text-sm font-semibold"
            >
              บันทึกการเบิก
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div className="card p-4">
            <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              รายการทั้งหมด
            </p>
            <p className="text-xl font-bold mt-1">{visible.length}</p>
          </div>
          <div
            className="card p-4"
            style={{
              background: lowStock > 0 ? '#FBEAEC' : 'var(--surface)',
              borderColor: lowStock > 0 ? 'transparent' : 'var(--line)',
            }}
          >
            <p className="text-xs" style={{ color: lowStock > 0 ? '#B23A48' : 'var(--ink-soft)' }}>
              ใกล้หมด
            </p>
            <p
              className="text-xl font-bold mt-1"
              style={{ color: lowStock > 0 ? '#B23A48' : 'var(--ink)' }}
            >
              {lowStock}
            </p>
          </div>
          {canSeePrices && (
            <div
              className="card p-4"
              style={{ background: 'var(--primary-soft)', borderColor: 'transparent' }}
            >
              <p className="text-xs" style={{ color: 'var(--primary)' }}>
                มูลค่าสต็อกรวม
              </p>
              <p className="text-xl font-bold mt-1" style={{ color: 'var(--primary)' }}>
                {fmt(totalValue)}
              </p>
            </div>
          )}
        </div>

        <div className="card p-5 sm:p-6 mb-4">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <p className="text-sm font-semibold">รายการสต็อก</p>
            <div className="flex gap-2 flex-wrap items-center">
              <select
                value={branchFilter}
                aria-label="กรองตามสาขา"
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setCatFilter('all');
                  setNameFilterSel('all');
                }}
                className="field text-xs px-2.5 py-2 rounded-lg"
              >
                <option value="all">ทุกสาขา</option>
                {accessibleShops.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
              <select
                value={catFilter}
                aria-label="กรองตามชนิดสินค้า"
                onChange={(e) => {
                  setCatFilter(e.target.value);
                  setNameFilterSel('all');
                }}
                className="field text-xs px-2.5 py-2 rounded-lg"
              >
                <option value="all">ทุกชนิดสินค้า</option>
                {catOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={nameFilterSel}
                aria-label="กรองตามชื่อสินค้า"
                onChange={(e) => setNameFilterSel(e.target.value)}
                className="field text-xs px-2.5 py-2 rounded-lg"
              >
                <option value="all">ทุกชื่อสินค้า</option>
                {nameOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                value={levelFilter}
                aria-label="กรองตามระดับสต็อก"
                onChange={(e) => setLevelFilter(e.target.value as 'all' | 'low')}
                className="field text-xs px-2.5 py-2 rounded-lg"
                style={levelFilter === 'low' ? { color: '#B23A48', fontWeight: 600 } : undefined}
              >
                <option value="all">ทุกระดับสต็อก</option>
                <option value="low">ต่ำกว่าขั้นต่ำ</option>
              </select>
              {can('stock.export') && (
                <div className="flex gap-2">
                  <button
                    onClick={exportExcel}
                    className="btn-outline text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-file-excel" style={{ color: '#1D6F42' }}></i>Excel
                  </button>
                  <button
                    onClick={exportPDF}
                    className="btn-outline text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-file-pdf" style={{ color: '#C0392B' }}></i>PDF
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="relative mb-4">
            <i
              className="fa-solid fa-magnifying-glass absolute left-3.5 top-3 text-xs"
              style={{ color: 'var(--ink-faint)' }}
            ></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อสินค้า / ชื่อย่อ / SKU / ชนิดสินค้า"
              aria-label="ค้นหาสินค้า"
              className="field w-full text-sm pl-9 pr-3.5 py-2.5"
            />
          </div>
          <div className="flex items-center justify-between px-1 mb-2">
            <span className="text-xs font-medium" style={{ color: 'var(--ink-faint)' }}>
              สินค้า
            </span>
            <span
              className="text-xs font-medium flex-shrink-0"
              style={{ color: 'var(--ink-faint)' }}
            >
              คงเหลือ
            </span>
          </div>
          {(() => {
            const cats = [...new Set(filtered.map((s) => s.category))];
            if (filtered.length === 0)
              return (
                <p className="text-sm py-8 text-center" style={{ color: 'var(--ink-faint)' }}>
                  ไม่พบสินค้าตรงกับคำค้นหา
                </p>
              );
            return cats.map((cat) => (
              <div key={cat} className="mb-4">
                <p
                  className="text-xs font-bold uppercase tracking-wide mb-2"
                  style={{ color: 'var(--primary)' }}
                >
                  {cat} ({filtered.filter((s) => s.category === cat).length})
                </p>
                <div className="flex flex-col gap-2.5">
                  {filtered
                    .filter((s) => s.category === cat)
                    .map((s) =>
                      editingId === s.id && editForm ? (
                        <div
                          key={s.id}
                          className="rounded-2xl p-3.5"
                          style={{
                            border: '1px solid var(--primary)',
                            background: 'var(--primary-soft)',
                          }}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
                            <input
                              value={editForm.name}
                              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                              placeholder="ชื่อสินค้า"
                              className="field text-sm px-2.5 py-1.5"
                            />
                            <input
                              value={editForm.shortName || ''}
                              onChange={(e) =>
                                setEditForm({ ...editForm, shortName: e.target.value })
                              }
                              placeholder="ชื่อย่อ (keyword)"
                              className="field text-sm px-2.5 py-1.5"
                            />
                            <input
                              value={editForm.sku}
                              onChange={(e) => setEditForm({ ...editForm, sku: e.target.value })}
                              placeholder="SKU"
                              className="field text-sm px-2.5 py-1.5"
                            />
                            <ManagedDropdown
                              value={editForm.category}
                              onChange={(v) => setEditForm({ ...editForm, category: v })}
                              options={categories}
                              setOptions={setCategories}
                            />
                            <div>
                              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                คงเหลือ
                              </label>
                              <input
                                type="number"
                                value={editForm.qty}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, qty: Number(e.target.value) })
                                }
                                className="field text-sm px-2.5 py-1.5 w-full"
                              />
                            </div>
                            <div>
                              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                ขั้นต่ำ
                              </label>
                              <input
                                type="number"
                                value={editForm.min}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, min: Number(e.target.value) })
                                }
                                className="field text-sm px-2.5 py-1.5 w-full"
                              />
                            </div>
                            {/*
                              ปริมาณต่อหน่วย — ที่เดียวกับที่แก้สินค้าที่มีอยู่
                              แล้ว 135 ตัวได้ (0088). สินค้าทุกตัวเกิดมาพร้อม 0
                              คือไม่ได้ระบุ ฟอร์มนี้จึงเป็นทางเดียวที่จะเติมให้
                              ของเก่า
                            */}
                            <div>
                              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                ปริมาณต่อหน่วย
                              </label>
                              <input
                                aria-label="ปริมาณต่อหน่วย"
                                type="number"
                                step="any"
                                min="0"
                                // 0 แปลว่า "ไม่ได้ระบุ" ไม่ใช่ศูนย์ตารางฟุต —
                                // ช่องว่างกับ placeholder จึงตรงความหมายกว่าเลข 0
                                value={editForm.unitSize || ''}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, unitSize: Number(e.target.value) })
                                }
                                placeholder={
                                  readsSizeFromName(editForm)
                                    ? `จากชื่อสินค้า ${unitSizeFromName(editForm.name)}`
                                    : 'เช่น 500'
                                }
                                className="field text-sm px-2.5 py-1.5 w-full"
                              />
                              {/*
                                ร้านเขียนขนาดม้วนไว้ท้ายชื่ออยู่แล้วทุกตัว
                                (`... 40% (250)`) ระบบอ่านเอาเองได้ ประโยคนี้จึง
                                มีไว้บอกว่า "ไม่ต้องไล่กรอก 78 รายการ" ไม่ใช่
                                ปล่อยให้เดาว่าช่องว่างแปลว่าใช้ไม่ได้
                              */}
                              {!editForm.unitSize && readsSizeFromName(editForm) && (
                                <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                                  อ่านจากชื่อสินค้าได้ {unitSizeFromName(editForm.name)} —
                                  เว้นว่างไว้ได้ กรอกเมื่อชื่อไม่ตรงเท่านั้น
                                </p>
                              )}
                            </div>
                            <div>
                              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                หน่วยย่อย
                              </label>
                              <input
                                aria-label="ชื่อหน่วยย่อย"
                                value={editForm.unitLabel ?? ''}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, unitLabel: e.target.value })
                                }
                                placeholder="เช่น ตร.ฟ."
                                className="field text-sm px-2.5 py-1.5 w-full"
                              />
                            </div>
                            {/*
                              จำนวนครั้ง Service ที่ให้ฟรีเมื่อขายตัวนี้ (0095).

                              ต้นแบบมีช่องนี้ในแผงรับของ และไฟล์ Excel นำเข้า
                              ก็มีคอลัมน์นี้ แต่ไม่เคยมีที่เก็บ — กรอกแล้วหาย
                              ทุกครั้ง ร้านจึงต้องจำเอาแล้วพิมพ์ใหม่ทุกใบงาน

                              ใบงานที่กรอกจำนวนไว้เองชนะค่านี้เสมอ ค่านี้ใช้
                              เฉพาะใบที่ยังว่าง (รวมใบเก่าที่เว้นไว้)
                            */}
                            <div>
                              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                จำนวนครั้ง Service ที่ให้ฟรี
                              </label>
                              <input
                                aria-label="จำนวนครั้ง Service ที่ให้ฟรี"
                                type="number"
                                min="0"
                                // 0 = ไม่ได้ให้ Service ฟรี ซึ่งเป็นค่าที่ถูก
                                // สำหรับสินค้าส่วนใหญ่ — ช่องว่างจึงตรงกว่าเลข 0
                                value={editForm.serviceCount || ''}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, serviceCount: Number(e.target.value) })
                                }
                                placeholder="เว้นว่าง = ไม่ให้ฟรี"
                                className="field text-sm px-2.5 py-1.5 w-full"
                              />
                              <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                                ใบงานจะเติมให้เอง แก้รายคันได้
                              </p>
                            </div>
                            {canSeePrices && (
                              <>
                                <div>
                                  <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                    ราคาทุน
                                  </label>
                                  <input
                                    type="number"
                                    value={editForm.cost ?? 0}
                                    onChange={(e) =>
                                      setEditForm({ ...editForm, cost: Number(e.target.value) })
                                    }
                                    className="field text-sm px-2.5 py-1.5 w-full"
                                  />
                                </div>
                                <div>
                                  <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                                    ราคาขาย
                                  </label>
                                  <input
                                    type="number"
                                    value={editForm.sellPrice ?? 0}
                                    onChange={(e) =>
                                      setEditForm({
                                        ...editForm,
                                        sellPrice: Number(e.target.value),
                                      })
                                    }
                                    className="field text-sm px-2.5 py-1.5 w-full"
                                  />
                                </div>
                              </>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => {
                                setEditingId(null);
                                setEditForm(null);
                              }}
                              className="btn-outline flex-1 rounded-lg py-1.5 text-xs"
                            >
                              ยกเลิก
                            </button>
                            <button
                              onClick={saveEdit}
                              className="btn-primary flex-1 rounded-lg py-1.5 text-xs font-semibold"
                            >
                              บันทึก
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={s.id}
                          className="group rounded-2xl p-3.5 flex items-center justify-between gap-2"
                          style={{
                            border: s.qty < s.min ? '1px solid #C24B57' : '1px solid var(--line)',
                          }}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">
                              {s.name}{' '}
                              {s.shortName && (
                                <span
                                  className="text-xs font-normal"
                                  style={{ color: 'var(--ink-faint)' }}
                                >
                                  ({s.shortName})
                                </span>
                              )}
                            </p>
                            <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                              {s.sku} &middot; {shopFilter === 'all' ? shopName(s.shop) : ''}
                              {canSeePrices
                                ? `${shopFilter === 'all' ? ' · ' : ''}ทุน ${fmt(s.cost || 0)} · ขาย ${fmt(s.sellPrice || 0)}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <div className="text-right">
                              <p
                                className="text-base font-bold"
                                style={{ color: s.qty < s.min ? '#B23A48' : 'var(--ink)' }}
                              >
                                {s.qty}
                              </p>
                              <p
                                className="text-xs"
                                style={{ color: s.qty < s.min ? '#B23A48' : 'var(--ink-faint)' }}
                              >
                                {s.qty < s.min
                                  ? `ต่ำกว่าขั้นต่ำ (${s.min})`
                                  : canSeePrices
                                    ? `มูลค่า ${fmt(s.qty * (s.cost || 0))}`
                                    : ''}
                              </p>
                            </div>
                            {can('stock.editDelete') && (
                              <div className="flex flex-col gap-1 row-action">
                                {/* Icon-only, so the SKU carries the accessible name —
                                  otherwise every row's pair is indistinguishable. */}
                                <button
                                  onClick={() => startEdit(s)}
                                  aria-label={`แก้ไขสินค้า ${s.sku}`}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-xs"
                                  style={{ background: 'var(--paper)', color: 'var(--primary)' }}
                                >
                                  <i className="fa-solid fa-pen"></i>
                                </button>
                                {accessibleShops.length > 1 && actions.transferStock && (
                                  <button
                                    onClick={() => startTransfer(s)}
                                    aria-label={`โอนสินค้า ${s.sku} ไปสาขาอื่น`}
                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-xs"
                                    style={{ background: 'var(--paper)', color: 'var(--primary)' }}
                                  >
                                    <i className="fa-solid fa-right-left"></i>
                                  </button>
                                )}
                                <button
                                  onClick={() => deleteStockItem(s.id)}
                                  aria-label={`ลบสินค้า ${s.sku}`}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-xs"
                                  style={{ background: 'var(--paper)', color: '#B23A48' }}
                                >
                                  <i className="fa-solid fa-trash"></i>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ),
                    )}
                </div>
              </div>
            ));
          })()}
        </div>

        {adjustments.length > 0 && (
          <>
            <p className="text-sm font-semibold mb-3">ประวัติการปรับสต็อก</p>
            <div className="card p-5 sm:p-6 mb-4">
              <div className="flex flex-col gap-2.5">
                {adjustments.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between py-2"
                    style={{ borderBottom: '1px solid var(--line)' }}
                  >
                    <div>
                      <p className="text-sm font-medium">{a.item}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                        {a.before} &rarr; {a.after} &middot; {a.note || '-'} &middot; {a.date}
                      </p>
                    </div>
                    <span
                      className="text-sm font-semibold"
                      style={{ color: a.diff >= 0 ? '#4C7A3E' : '#B23A48' }}
                    >
                      {a.diff >= 0 ? '+' : ''}
                      {a.diff}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        <p className="text-sm font-semibold mb-3">ประวัติการเบิกใช้ภายใน</p>
        <div className="card p-5 sm:p-6">
          <div className="flex flex-col gap-2.5">
            {visibleWithdrawals.length === 0 && (
              <p className="text-sm py-6 text-center" style={{ color: 'var(--ink-faint)' }}>
                ยังไม่มีประวัติการตัดสต็อก
              </p>
            )}
            {visibleWithdrawals.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between py-2"
                style={{ borderBottom: '1px solid var(--line)' }}
              >
                <div>
                  <p className="text-sm font-medium">
                    {w.item}{' '}
                    <span style={{ color: w.qty >= 0 ? '#B23A48' : '#4C7A3E' }}>
                      {w.qty >= 0 ? `-${w.qty}` : `+${Math.abs(w.qty)}`}
                    </span>
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                    {shopName(w.shop)} &middot; {w.type} &middot; {w.by} &middot; {w.date}
                    {w.ticketId && (
                      <>
                        {' '}
                        &middot;{' '}
                        <Link href={`/tickets/${w.ticketId}`} style={{ color: 'var(--primary)' }}>
                          {w.ticketId}
                        </Link>
                      </>
                    )}
                  </p>
                  {/*
                    เหตุผลอยู่บรรทัดของตัวเอง ไม่ใช่ต่อท้ายบรรทัดที่มีสี่อย่าง
                    อยู่แล้ว — มันคือสิ่งที่ร้านเปิดหน้านี้มาหา (ร้านแจ้ง 1 ธ.ค. 2569)
                  */}
                  {w.reason && (
                    <p className="text-xs mt-0.5" style={{ color: 'var(--ink)' }}>
                      {w.reason}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <StatusPill
                    label={w.status}
                    colorMap={{
                      รออนุมัติ: { bg: '#FBF1DA', text: '#8A5A12', dot: '#E8B23D' },
                      อนุมัติแล้ว: { bg: '#E6EFDC', text: '#3F6B33', dot: '#6BA24F' },
                      ไม่อนุมัติ: { bg: '#FBEAEC', text: '#B23A48', dot: '#D08A94' },
                    }}
                  />
                  {/* The pill used to be the whole story — nothing in the app
                      could ever change it. Rejecting returns the stock. */}
                  {w.status === 'รออนุมัติ' && can('stock.approveWithdraw') && (
                    <>
                      <button
                        onClick={() => decide(w, true)}
                        className="btn-outline text-xs px-2.5 py-1 rounded-lg"
                        aria-label={`อนุมัติใบเบิก ${w.item}`}
                      >
                        อนุมัติ
                      </button>
                      <button
                        onClick={() => decide(w, false)}
                        className="text-xs px-2.5 py-1 rounded-lg"
                        style={{ color: '#B23A48' }}
                        aria-label={`ไม่อนุมัติใบเบิก ${w.item}`}
                      >
                        ไม่อนุมัติ
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/*
          โอนไปสาขาอื่น. One act with two ends: the goods leave one branch and
          arrive at another carrying the SAME lot costs, because they did not
          become cheaper by being driven down the road (migration 0028).
        */}
        {transferFor && (
          <div className="card p-5 mb-4 fade-page">
            <p className="text-sm font-semibold mb-1">โอนสต็อกไปสาขาอื่น — {transferFor.name}</p>
            <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
              {shopName(transferFor.shop)} · คงเหลือ {transferFor.qty} —
              ต้นทุนของแต่ละล็อตจะถูกโอนไปด้วย
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  โอนไปสาขา
                </label>
                <select
                  aria-label="สาขาปลายทาง"
                  value={transferTo}
                  onChange={(e) => setTransferTo(e.target.value)}
                  className="field w-full text-sm px-3 py-2"
                >
                  {accessibleShops
                    .filter((sh) => sh.id !== transferFor.shop)
                    .map((sh) => (
                      <option key={sh.id} value={sh.id}>
                        {sh.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  จำนวน
                </label>
                <input
                  aria-label="จำนวนที่โอน"
                  type="number"
                  value={transferQty}
                  onChange={(e) => setTransferQty(Number(e.target.value))}
                  className="field w-full text-sm px-3 py-2"
                />
              </div>
              <div>
                <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  หมายเหตุ
                </label>
                <input
                  aria-label="หมายเหตุการโอน"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="เช่น ลูกค้ารอที่ลำพูน"
                  className="field w-full text-sm px-3 py-2"
                />
              </div>
            </div>

            {transferError && (
              <p
                className="text-xs mb-3 px-2.5 py-1.5 rounded-lg"
                role="alert"
                style={{ background: '#FBEAEC', color: '#B23A48' }}
              >
                <i className="fa-solid fa-triangle-exclamation mr-1"></i>
                {transferError}
              </p>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => setTransferFor(null)}
                className="btn-outline flex-1 rounded-lg py-2 text-sm"
              >
                ยกเลิก
              </button>
              <button
                onClick={submitTransfer}
                className="btn-primary flex-1 rounded-lg py-2 text-sm font-semibold"
              >
                ยืนยันการโอน
              </button>
            </div>
          </div>
        )}

        {mounted &&
          createPortal(
            <div className="print-area">
              {printing === 'report' ? (
                <>
                  <h2>รายงานสต็อกสินค้า · {reportShopLabel}</h2>
                  <p>
                    ช่วง {fmtThaiDate(new Date(`${ledgerFilter.from}T00:00:00`))} –{' '}
                    {fmtThaiDate(new Date(`${ledgerFilter.to}T00:00:00`))} · พิมพ์เมื่อ{' '}
                    {fmtThaiDate(new Date())}
                  </p>
                  <p>
                    <b>คงเหลือรวม {fmt(report.totals.closingSqft)} ตร.ฟ.</b> · รับเข้า{' '}
                    {fmt(report.totals.receivedSqft)} · ใช้ไป {fmt(report.totals.usedSqft)} ·
                    ต้องเบิก {report.reorderCount} รายการ
                  </p>
                  {/*
                    กระดาษแยกตารางต่อหมวด เหมือนบนจอ — ตารางยาวใบเดียวที่มีชื่อ
                    หมวดปนอยู่ในคอลัมน์ คือสิ่งที่ร้านตีกลับมาตั้งแต่รอบแรก
                  */}
                  {[...new Set(report.rows.map((r) => r.product.category))]
                    .sort((a, b) => a.localeCompare(b, 'th'))
                    .map((cat) => {
                      const catRows = report.rows.filter((r) => r.product.category === cat);
                      const unit = catRows[0]?.subUnit === 'ตร.ฟ.' ? 'ตร.ฟ.' : 'ชิ้น';
                      const catClosing = catRows.reduce((a, r) => a + r.sqft.closing, 0);
                      return (
                        <div key={cat} style={{ marginBottom: 14 }}>
                          <h3>
                            {cat} · {catRows.length} รายการ · ตัวเลขเป็น {unit} · คงเหลือ{' '}
                            {fmt(catClosing)}
                          </h3>
                          <table className="report-sections">
                            <thead>
                              <tr className="section-head">
                                <th></th>
                                <th className="sec-order" colSpan={2}>
                                  1. ของเข้า
                                </th>
                                <th className="sec-pay" colSpan={2}>
                                  2. ใช้ไป
                                </th>
                                <th className="sec-bal" colSpan={2}>
                                  3. คงเหลือ
                                </th>
                              </tr>
                              <tr>
                                <th>สินค้า</th>
                                <th className="sec-order" style={{ textAlign: 'right' }}>
                                  ยกมา
                                </th>
                                <th className="sec-order" style={{ textAlign: 'right' }}>
                                  รับเข้า
                                </th>
                                <th className="sec-pay" style={{ textAlign: 'right' }}>
                                  ใช้ปกติ
                                </th>
                                <th className="sec-pay" style={{ textAlign: 'right' }}>
                                  งานแก้ไข/ของเสีย
                                </th>
                                <th className="sec-bal" style={{ textAlign: 'right' }}>
                                  คงเหลือ
                                </th>
                                <th className="sec-bal"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {catRows.map((r) => (
                                <tr key={`${r.product.shop}-${r.product.id}`}>
                                  <td>
                                    {r.product.name}
                                    {r.sellUnit ? ` (สั่งเป็น${r.sellUnit})` : ''}
                                  </td>
                                  <td className="sec-order" style={{ textAlign: 'right' }}>
                                    {fmt(r.sqft.opening)}
                                  </td>
                                  <td className="sec-order" style={{ textAlign: 'right' }}>
                                    {fmt(r.sqft.received)}
                                  </td>
                                  <td className="sec-pay" style={{ textAlign: 'right' }}>
                                    {fmt(r.sqft.usedNormal)}
                                  </td>
                                  <td className="sec-pay" style={{ textAlign: 'right' }}>
                                    {fmt(r.sqft.usedRework)}
                                  </td>
                                  {/* ตัวหนาเพราะเป็นคอลัมน์เดียวที่คนเปิดรายงานนี้มาหา */}
                                  <td
                                    className="sec-bal"
                                    style={{ textAlign: 'right', fontWeight: 'bold' }}
                                  >
                                    {fmt(r.sqft.closing)}
                                  </td>
                                  <td className="sec-bal">{r.reorder ? '● ให้เบิก' : ''}</td>
                                </tr>
                              ))}
                              <tr style={{ fontWeight: 'bold' }}>
                                <td>รวม {cat}</td>
                                <td className="sec-order" style={{ textAlign: 'right' }}>
                                  {fmt(catRows.reduce((a, r) => a + r.sqft.opening, 0))}
                                </td>
                                <td className="sec-order" style={{ textAlign: 'right' }}>
                                  {fmt(catRows.reduce((a, r) => a + r.sqft.received, 0))}
                                </td>
                                <td className="sec-pay" style={{ textAlign: 'right' }}>
                                  {fmt(catRows.reduce((a, r) => a + r.sqft.usedNormal, 0))}
                                </td>
                                <td className="sec-pay" style={{ textAlign: 'right' }}>
                                  {fmt(catRows.reduce((a, r) => a + r.sqft.usedRework, 0))}
                                </td>
                                <td className="sec-bal" style={{ textAlign: 'right' }}>
                                  {fmt(catClosing)}
                                </td>
                                <td className="sec-bal"></td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      );
                    })}
                  {/*
                    จำนวนคันอยู่ท้ายรายงาน ไม่ใช่ในแถวสินค้า — รถคันเดียวใช้
                    สินค้าได้หลายชนิด (ร้านแจ้ง 30 พ.ย. 2569)
                  */}
                  <h3>จำนวนคัน / ใบงาน (นับใบงานที่ไม่ซ้ำกัน)</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>ชนิดสินค้า</th>
                        <th style={{ textAlign: 'right' }}>ใช้ปกติ</th>
                        <th style={{ textAlign: 'right' }}>งานแก้ไข/ของเสีย</th>
                        <th style={{ textAlign: 'right' }}>ทั้งหมด</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...new Set(report.rows.map((r) => r.product.category))]
                        .sort((a, b) => a.localeCompare(b, 'th'))
                        .map((cat) => {
                          const catRows = report.rows.filter((r) => r.product.category === cat);
                          const n = new Set(catRows.flatMap((r) => r.ticketsNormal)).size;
                          const w = new Set(catRows.flatMap((r) => r.ticketsRework)).size;
                          const all = new Set(
                            catRows.flatMap((r) => [...r.ticketsNormal, ...r.ticketsRework]),
                          ).size;
                          if (all === 0) return null;
                          return (
                            <tr key={cat}>
                              <td>{cat}</td>
                              <td style={{ textAlign: 'right' }}>{n || '-'}</td>
                              <td style={{ textAlign: 'right' }}>{w || '-'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 'bold' }}>{all}</td>
                            </tr>
                          );
                        })}
                      <tr style={{ fontWeight: 'bold' }}>
                        <td>รวมทุกหมวด</td>
                        <td style={{ textAlign: 'right' }}>
                          {new Set(report.rows.flatMap((r) => r.ticketsNormal)).size || '-'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {new Set(report.rows.flatMap((r) => r.ticketsRework)).size || '-'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {
                            new Set(
                              report.rows.flatMap((r) => [...r.ticketsNormal, ...r.ticketsRework]),
                            ).size
                          }
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p style={{ fontSize: 10 }}>
                    ตัวเลขเป็นตารางฟุต · รถคันเดียวใช้สินค้าได้หลายชนิด จำนวนคันรายหมวดจึงบวกกัน
                    ไม่ได้ · สินค้าที่ไม่มีความเคลื่อนไหวในช่วงนี้ แสดงยอดคงเหลือ ณ ปัจจุบัน ·
                    “ให้เบิก” = {REORDER_CATEGORY} คงเหลือต่ำกว่า {LOW_SQFT} ตร.ฟ.
                  </p>
                </>
              ) : (
                <>
                  <h2>
                    รายการสต็อกสินค้า{branchFilter !== 'all' ? ' · ' + shopName(branchFilter) : ''}
                  </h2>
                  <p>วันที่พิมพ์: {fmtThaiDate(new Date())}</p>
                  {exportGroups.map((g) => (
                    <div key={g.shopId} style={{ marginBottom: 16 }}>
                      <h3>{shopName(g.shopId)}</h3>
                      <table>
                        <thead>
                          <tr>
                            <th>ชื่อย่อสินค้า</th>
                            <th>สินค้า</th>
                            <th>หมวด</th>
                            <th>คงเหลือ</th>
                            <th>ขั้นต่ำ</th>
                            <th style={{ textAlign: 'right' }}>ราคา/หน่วย</th>
                            <th style={{ textAlign: 'right' }}>มูลค่ารวม</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.items.map((s) => (
                            <tr key={s.id}>
                              <td>{s.shortName || '-'}</td>
                              <td>{s.name}</td>
                              <td>{s.category}</td>
                              <td>{s.qty}</td>
                              <td>{s.min}</td>
                              <td style={{ textAlign: 'right' }}>{fmt(s.cost || 0)}</td>
                              <td style={{ textAlign: 'right' }}>{fmt(s.qty * (s.cost || 0))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                  <p style={{ textAlign: 'right' }}>
                    <strong style={{ background: '#FFEB3B', padding: '2px 8px', borderRadius: 4 }}>
                      มูลค่าสต็อกรวม: {fmt(filteredTotalValue)} บาท
                    </strong>
                  </p>
                </>
              )}
            </div>,
            document.body,
          )}
        <SavedToast message={saved} onDone={() => setSaved(null)} />
      </div>
    </OptionManageProvider>
  );
}
