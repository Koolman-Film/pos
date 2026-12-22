'use client';

import { useRouter } from 'next/navigation';
import { SavedToast } from '@/components/ui/SavedToast';
import { useMemo, useState } from 'react';

import { getStatus, type StatusConfig } from '@/components/ui/Badge';
import { OptionManageProvider } from '@/components/ui/optionManage';
import { confirmDiscardIfDirty, useUnsavedChangesGuard } from '@/lib/hooks/useUnsavedChangesGuard';
import { fmtThaiDate, fmtThaiDateTime } from '@/lib/domain/format';
import { resolveFilmPrice } from '@/lib/domain/filmPrice';
import { branchShare } from '@/lib/domain/finnixShare';
import { PICKUP_ORDER_ERROR, datesBlockSave } from '@/lib/domain/ticketDates';
import { itemNetPrice } from '@/lib/domain/tickets';
import { dateInputValue } from '@/lib/domain/now';
import { newPaymentUid } from '@/lib/domain/paymentUid';
import {
  defaultPayMethod,
  payableAccounts,
  payAccountLine,
  type PayAccount,
} from '@/lib/domain/payAccount';
import { missingStockCut, reworkTicked, techOpenWhileLocked } from '@/lib/domain/techQty';
import { ticketsHref } from '@/lib/browser/ticketFilter';
import { flushSync } from 'react-dom';
import { fitPrintPages } from '@/lib/print/fitToPage';
import { PRINT_AGAIN } from '@/lib/print/userGesture';

import { PrintJobSheet, TAX_DOC_TYPE, docPrefixFor, type PrintMode } from './PrintJobSheet';
import { extrasForSave, serializeTicket } from './serialize';
import { findProductStock } from './serviceForm';
import { ExtrasSection } from './detail/ExtrasSection';
import { EXPIRY_WARNING_DAYS, InsuranceSection, daysLeft } from './detail/InsuranceSection';
import { FormSection, SECTION_TONES } from './detail/FormSection';
import { ItemsSection } from './detail/ItemsSection';
import { MemoSection } from './detail/MemoSection';
import { NotesSection } from './detail/NotesSection';
import { PaymentsSection } from './detail/PaymentsSection';
import { ServiceVisitsSection } from './detail/ServiceVisitsSection';
import { TechSection } from './detail/TechSection';
import { VehicleInfoSection } from './detail/VehicleInfoSection';
import { WrapOptionsSection } from './detail/WrapOptionsSection';
import { WRAP_CATEGORY } from './wrapOptions';
import { SERVICE_VISIT } from './types';
import type {
  CarModel,
  CorporateBuyer,
  FilmPriceRow,
  InsuranceClaim,
  InsurancePlan,
  InsurancePolicy,
  OptionListName,
  PriceMatrixRow,
  RetailCustomer,
  ServiceVisit,
  Shop,
  ShopInfo,
  StockRow,
  Ticket,
  TicketItem,
  TicketPayment,
  TicketPosition,
  TicketSavePayload,
} from './types';

type Options = Record<OptionListName, string[]>;

export type SaveResult = {
  ok: boolean;
  error?: string;
  id?: string;
  /**
   * Saved, but some materials could not be deducted — the product was renamed or
   * removed since the usage was recorded. Not an error; a message somebody has to
   * read, because the alternative is stock quietly drifting.
   */
  stockWarning?: string;
};

/**
 * ยอดที่สาขาขายเอง — what a ใบกำกับภาษี from this branch could cover.
 *
 * ตั้งแต่ 0084 บรรทัดหนึ่งแบ่งกันได้ ของสาขาจึงไม่ใช่ "บรรทัดที่ไม่ใช่รับแทน"
 * อีกต่อไป แต่เป็นผลรวมของส่วนที่เป็นของสาขาในทุกบรรทัด — ใบงานที่มีลำโพง
 * 4,500 ซึ่ง 1,500 เป็นของ Finnix ยังออกใบกำกับภาษีได้ สำหรับ 3,000 ที่เหลือ
 */
function branchSells(items: Ticket['items']): number {
  return Math.round(items.reduce((n, i) => n + branchShare(i), 0) * 100) / 100;
}

/**
 * The parts of a ticket this form edits — everything a save would send.
 *
 * What is left out is server-owned: written by its own action, refreshed from
 * the server, and never carried in the form's payload.
 */
function formOwned(x: Ticket): Partial<Ticket> {
  const rest: Partial<Ticket> = { ...x };
  for (const key of [
    'memos',
    'serviceVisits',
    'serviceVisitsForPlate',
    'insurancePolicies',
    'insuranceForPlate',
    'locked',
  ] as const) {
    delete rest[key];
  }
  return rest;
}

/**
 * The job-ticket detail / new-ticket form.
 * Ported from reference/v0.4/finnix-film.html:1310-2469, split into the source's
 * own sections under `detail/`. The prototype's local `updateTicket(t)` is
 * replaced by the `saveAction` server action (optimistic UI, inline error on
 * failure); the `Managed*` pickers' `setOptions` now persist through
 * `optionAction` while updating local state optimistically.
 */
export function TicketDetail({
  initialTicket,
  isNew,
  shops,
  accessibleShops = [],
  statuses,
  canDo,
  canSeeHistory = false,
  currentUserId,
  currentUserName,
  initialOptions,
  initialStock,
  withdrawals = [],
  initialCarModels,
  initialPriceMatrix,
  filmPriceMatrix,
  initialRetailCustomers,
  initialCorporateBuyers,
  shopInfo,
  saveAction,
  optionAction,
  deleteAction,
  unlockAction,
  attachmentUrlAction,
  corporateBuyerAction,
  carModelAction,
  extrasAction,
  techAction,
  finnixDocAction,
  payAccounts = [],
  payAccountAction,
  serviceVisitAction,
  serviceVisitDeleteAction,
  canDeleteAnyMemo = false,
  memoAddAction,
  memoDeleteAction,
  insurancePlans = [],
  insuranceAction,
  insuranceDeleteAction,
  documentAction,
}: {
  initialTicket: Ticket;
  isNew: boolean;
  shops: Shop[];
  /**
   * สาขาที่ผู้ใช้คนนี้เปิดใบงานให้ได้ — normally the shops they may see.
   * More than one turns on the branch picker while the ticket is new.
   */
  accessibleShops?: Shop[];
  statuses: StatusConfig[];
  canDo: (key: string) => boolean;
  /** Role admin — shows ประวัติการแก้ไข (migration 0061). */
  canSeeHistory?: boolean;
  /** ใช้ตัดสินว่าข้อความ MEMO ไหนเป็นของคนที่เปิดหน้าอยู่ */
  currentUserId: string;
  currentUserName: string;
  initialOptions: Options;
  initialStock: StockRow[];
  /** การเบิกใช้ภายในที่ผูกกับใบงานนี้ — อ่านอย่างเดียว (0093). */
  withdrawals?: {
    id: number;
    item: string;
    qty: number;
    type: string;
    by: string;
    date: string;
    status: string;
    reason: string;
  }[];
  initialCarModels: CarModel[];
  initialPriceMatrix: PriceMatrixRow[];
  filmPriceMatrix: FilmPriceRow[];
  initialRetailCustomers: RetailCustomer[];
  initialCorporateBuyers: CorporateBuyer[];
  shopInfo: Record<string, ShopInfo>;
  saveAction: (payload: TicketSavePayload) => Promise<SaveResult>;
  optionAction: (
    listKey: OptionListName,
    values: string[],
  ) => Promise<{ ok: boolean; error?: string }>;
  /** Soft-delete action; omitted (or without `list.delete`) hides the button. */
  deleteAction?: (ticketId: string) => Promise<{ ok: boolean; error?: string }>;
  /** Reopens a closed ticket; shown only to a `list.unlock` holder. */
  unlockAction?: (ticketId: string) => Promise<{ ok: boolean; error?: string }>;
  /** Signed-URL minter for the slips and QC photos stored on this ticket. */
  attachmentUrlAction?: (path: string) => Promise<{ url?: string; error?: string }>;
  /** Persists ข้อมูลนิติบุคคล for the financial document. */
  corporateBuyerAction?: (input: {
    name: string;
    address: string;
    taxId: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  /** Persists รุ่นรถ → ยี่ห้อ/ประเภทรถ so the next ticket autofills them. */
  carModelAction?: (input: {
    model: string;
    brand: string;
    carType: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  /**
   * Saves ข้อมูลเพิ่มเติม on its own. The only write a CLOSED ticket accepts —
   * service visits and a later ประกัน happen after delivery (migration 0022).
   */
  extrasAction?: (input: {
    ticketId: string;
    extras: Record<string, unknown>;
  }) => Promise<{ ok: boolean; error?: string }>;
  /**
   * Saves ข้อมูลของช่าง on its own, for the same reason `extrasAction` exists:
   * the technician's part of a job is often finished after the ticket closed
   * (migration 0066).
   */
  techAction?: (input: {
    ticketId: string;
    shop: string;
    extras: Record<string, unknown>;
    techByCategory: Record<string, string[]>;
    actualQty: Record<string, number>[];
    /** ในจำนวนข้างบน เป็นของงานแก้เท่าไหร่ (migration 0091). */
    reworkQty?: Record<string, number>[];
  }) => Promise<SaveResult>;
  /** เลขที่เอกสาร PEAK ของแต่ละรายการ — its own write, allowed on a closed ticket (0073). */
  finnixDocAction?: (input: {
    ticketId: string;
    docNos: string[];
  }) => Promise<{ ok: boolean; error?: string }>;
  /** แหล่งเงินของสาขาที่ผู้ใช้เข้าถึงได้ — บัญชีรับชำระบนใบเสนอราคา (0062). */
  payAccounts?: PayAccount[];
  /** Saves the บัญชีรับชำระ on its own, the moment it is picked. */
  payAccountAction?: (input: {
    ticketId: string;
    accountId: number | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  /** Records one ใบเซอร์วิส visit against this ticket (migration 0020). */
  serviceVisitAction?: (input: {
    id?: number;
    ticketId: string;
    visit: Record<string, unknown>;
    points: { seq: number; position: string; detail: string; note: string }[];
    claim?: { policyId: number; bigUsed: number; smallUsed: number; detail: string } | null;
  }) => Promise<{ ok: boolean; error?: string; id?: number }>;
  serviceVisitDeleteAction?: (id: number) => Promise<{ ok: boolean; error?: string }>;
  /**
   * ลบข้อความ MEMO ของคนอื่นได้ไหม — แอดมินโดยบทบาท ตรงกับกติกาใน RLS (0082).
   *
   * ไม่ใช่ `canSeeHistory` ที่บังเอิญเป็นค่าเดียวกันวันนี้: ปุ่มนี้กับสิทธิ์
   * เห็นประวัติการแก้ไข ไม่มีเหตุผลที่จะต้องเปลี่ยนไปด้วยกันตลอดไป
   */
  canDeleteAnyMemo?: boolean;
  /** MEMO — เขียนเพิ่มทีละข้อความ ไม่ผ่านปุ่มบันทึกใบงาน (migration 0082) */
  memoAddAction?: (input: {
    ticketId: string;
    body: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  memoDeleteAction?: (input: {
    id: number;
    ticketId: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  /** แผนประกัน the branch sells, for the picker (migration 0023). */
  insurancePlans?: InsurancePlan[];
  /** Records one กรมธรรม์ประกัน against this ticket, with its claims. */
  insuranceAction?: (input: {
    id?: number;
    ticketId: string;
    policy: Record<string, unknown>;
    claims: Record<string, unknown>[];
  }) => Promise<{ ok: boolean; error?: string; id?: number }>;
  insuranceDeleteAction?: (id: number) => Promise<{ ok: boolean; error?: string }>;
  /**
   * Records that a ใบเสร็จ / ใบกำกับภาษี was issued (migration 0024), so
   * โมดูลรายได้ can say which sales carry a tax invoice.
   */
  documentAction?: (input: {
    ticketId: string;
    docType: string;
    docNo: string;
    buyerName: string;
    buyerTaxId: string;
    buyerAddress: string;
    amount: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [t, setT] = useState<Ticket>(initialTicket);
  /*
    เทียบเฉพาะสิ่งที่ฟอร์มเป็นเจ้าของ (ร้านแจ้ง 26 ก.ย. 2569).

    Visits, policies and the lock flag are written by their own actions and
    come back through `router.refresh()`, which replaces `initialTicket` and
    leaves the draft alone — the draft is seeded once, on purpose, so a refresh
    cannot throw away what somebody is typing. The comparison did not know
    that, so recording ONE ใบเซอร์วิส left the ticket claiming unsaved changes
    for the rest of the session.

    A warning that is always on is a warning nobody reads, and this one is what
    stands between the counter and losing an edit.
  */
  const isDirty = useMemo(
    () => JSON.stringify(formOwned(t)) !== JSON.stringify(formOwned(initialTicket)),
    [t, initialTicket],
  );
  useUnsavedChangesGuard(isDirty, 'มีข้อมูลในใบงานนี้ที่ยังไม่ได้บันทึก');

  // Admin-managed option lists — optimistic local state, persisted via optionAction.
  const [options, setOptions] = useState<Options>(initialOptions);
  function setOption(name: OptionListName, values: string[]) {
    setOptions((prev) => ({ ...prev, [name]: values }));
    void optionAction(name, values);
  }
  const opt = (name: OptionListName) => (values: string[]) => setOption(name, values);

  /*
    Registries the form edits as a side effect of doing a job. Each is optimistic
    in state AND written to its table, except where noted:

    - `stock` is a PREVIEW ONLY — see updateActualQty. The server moves stock on
      save, because only it can diff against what is stored.
    - `priceMatrix` is deliberately session-local. `commitPrice` fires on every
      keystroke in the sold-price box, so persisting it would let a one-off
      discount — or the "3" on the way to typing "3000" — become the standard
      price for that ประเภทรถ + สินค้า on every future ticket. Film prices have a
      proper editor in สต็อกสินค้า → ตั้งราคาฟิล์ม/กันรอย, which does persist.
    - `retailCustomers` is written by the ticket save itself
      (`resolveRetailCustomerId`), keyed on name + phone.
  */
  const [stock, setStock] = useState<StockRow[]>(initialStock);
  const [carModels, setCarModels] = useState<CarModel[]>(initialCarModels);
  const [priceMatrix, setPriceMatrix] = useState<PriceMatrixRow[]>(initialPriceMatrix);
  const [retailCustomers, setRetailCustomers] = useState<RetailCustomer[]>(initialRetailCustomers);
  const [corporateBuyers, setCorporateBuyers] = useState<CorporateBuyer[]>(initialCorporateBuyers);
  const [savingBuyer, setSavingBuyer] = useState(false);
  const [buyerSaveMsg, setBuyerSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** "บันทึกแล้ว" — set on a successful save, cleared by the toast itself. */
  const [saved, setSaved] = useState<string | null>(null);

  // Frozen record. `initialTicket.locked` rather than `t.locked` on purpose: the
  // flag is not something the form edits, and reading it from the draft would
  // let a stray field() call appear to unlock the ticket on screen.
  const locked = !isNew && !!initialTicket.locked;

  /**
   * ประกันของรถคันนี้ที่ใกล้หมดอายุ — the same 30-day window the dashboard warns
   * on, repeated here because this is the screen open when the customer is at
   * the counter. Read across the CAR, not just this ticket: the cover may have
   * been sold on an earlier job.
   */
  const expiringPolicies = (initialTicket.insuranceForPlate ?? [])
    .map((p) => ({ policy: p, days: daysLeft(p.endsAt) }))
    .filter((x) => x.days != null && x.days <= EXPIRY_WARNING_DAYS)
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  /**
   * บันทึก ข้อมูลเพิ่มเติม on a CLOSED ticket.
   *
   * The main save button is hidden while locked and the database would refuse
   * it anyway, so this narrow path exists instead: it writes `extras` and
   * nothing else (migration 0022). Only rendered when the ticket is locked —
   * an open ticket saves its extras with everything else.
   */
  const [savingExtras, setSavingExtras] = useState(false);
  const [extrasSaved, setExtrasSaved] = useState(false);
  async function saveExtras() {
    if (!extrasAction) return;
    setSaveError(null);
    setExtrasSaved(false);
    setSavingExtras(true);
    const result = await extrasAction({
      ticketId: t.id,
      // `extrasForSave`, ไม่ใช่ `t.extras` ตรง ๆ — ดูเหตุผลที่ serialize.ts
      extras: extrasForSave(t),
    });
    setSavingExtras(false);
    if (!result.ok) {
      setSaveError(result.error || 'บันทึกข้อมูลเพิ่มเติมไม่สำเร็จ');
      return;
    }
    setExtrasSaved(true);
    router.refresh();
  }

  /**
   * ข้อมูลของช่าง บนใบงานที่ปิดแล้ว — ยังกรอกได้จนกว่าจะครบ.
   *
   * A technician often writes their part down after the customer has paid and
   * gone, so the lock lets this block through while any จำนวนสินค้าที่ใช้จริง is
   * still blank, and again whenever แก้งาน is ticked — a rework takes more
   * material off the shelf.
   *
   * The two halves are read from different places on purpose. The quantities
   * come from `initialTicket` — what is STORED — because reading the draft
   * would close the section under the technician's hands: typing the last
   * number would make it complete, and the save button would disappear before
   * it could be pressed. The tick comes from the draft, so ticking แก้งาน opens
   * the boxes straight away rather than after saving and reloading.
   */
  const techOpen = locked && techOpenWhileLocked({ items: initialTicket.items, extras: t.extras });
  /*
    งานที่ลงมือแล้วแต่ยังไม่ได้ตัดสต็อก (ร้านถาม 7 ธ.ค. 2569).

    อ่านจาก `initialTicket` คือสิ่งที่บันทึกไว้แล้ว ไม่ใช่ร่างที่กำลังพิมพ์ —
    สต็อกตัดตอนกดบันทึก คำเตือนจึงต้องอยู่จนกว่าจะบันทึกจริง ไม่ใช่หายไปตอนพิมพ์
    ตัวเลขตัวสุดท้ายเสร็จ ซึ่งจะทำให้คนคิดว่าเรียบร้อยแล้วทั้งที่ยังไม่ได้กด

    สถานะตัดสินจากลำดับใน `statuses` ไม่ใช่ชื่อ — ร้านเปลี่ยนชื่อสถานะเองได้
  */
  const uncutRows = isNew
    ? 0
    : missingStockCut(
        { items: initialTicket.items, status: t.status },
        statuses.map((x) => x.key),
      );
  const techFrozen = locked && !techOpen;

  const [savingTech, setSavingTech] = useState(false);
  const [techSaved, setTechSaved] = useState(false);
  async function saveTech() {
    if (!techAction) return;
    setSaveError(null);
    setTechSaved(false);
    setSavingTech(true);
    // Through the serializer, so the quantities are cleaned exactly as a full
    // save cleans them — blanks and zeros dropped rather than sent as NaN.
    const payload = serializeTicket(t, false);
    const result = await techAction({
      ticketId: t.id,
      shop: payload.shop,
      extras: payload.extras,
      techByCategory: payload.techByCategory,
      actualQty: payload.items.map((i) => i.actualQty),
      reworkQty: payload.items.map((i) => i.reworkQty),
    });
    setSavingTech(false);
    if (!result.ok) {
      setSaveError(result.error || 'บันทึกข้อมูลของช่างไม่สำเร็จ');
      return;
    }
    if (result.stockWarning) setSaveError(result.stockWarning);
    setTechSaved(true);
    router.refresh();
  }

  /**
   * เลขที่เอกสาร PEAK ของทุกรายการ — เขียนลงฐานข้อมูลทันที (0073).
   *
   * Its own write, like the บัญชีรับชำระ picker: the number arrives from the
   * accounts long after the car has gone, and by then the ticket has usually
   * locked itself and บันทึกใบงาน is not on screen at all.
   *
   * All the lines go together rather than the one just typed — the database
   * matches them by position and checks the count, which is what stops a
   * stale form writing a number onto the wrong row.
   */
  async function saveFinnixDocs() {
    if (isNew || !finnixDocAction) return;
    const docNos = t.items.map((i) => (i.finnixDocNo ?? '').trim());
    const stored = (initialTicket.items ?? []).map((i) => (i.finnixDocNo ?? '').trim());
    // Blur fires whenever focus moves; writing on every one of those would put
    // a row in ประวัติการแก้ไข for doing nothing.
    if (docNos.length === stored.length && docNos.every((d, i) => d === stored[i])) return;
    setSaveError(null);
    const result = await finnixDocAction({ ticketId: t.id, docNos });
    if (!result.ok) {
      setSaveError(result.error || 'บันทึกเลขที่เอกสาร PEAK ไม่สำเร็จ');
      return;
    }
    setSaved('บันทึกเลขที่เอกสาร PEAK แล้ว');
  }

  async function unlock() {
    if (!unlockAction) return;
    setSaveError(null);
    setUnlocking(true);
    const result = await unlockAction(t.id);
    setUnlocking(false);
    if (!result.ok) {
      setSaveError(result.error || 'ปลดล็อกไม่สำเร็จ');
      return;
    }
    router.refresh();
  }

  // Financial-document + print state.
  const [docType, setDocType] = useState('ใบเสร็จรับเงิน');
  const [showCompanyInfo, setShowCompanyInfo] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  /*
    บัญชีรับชำระบนใบเสนอราคา (0062). Its own state, not a field on `t`: it is
    saved the moment it is picked, so it must not make the form read as
    unsaved, and บันทึกใบงาน must not write it back from a stale copy.
  */
  const [payToAccountId, setPayToAccountId] = useState<number | null>(
    initialTicket.payToAccountId ?? null,
  );
  const [payAccountError, setPayAccountError] = useState('');
  const shopPayAccounts = payableAccounts(payAccounts, t.shop);
  const payToAccount = shopPayAccounts.find((a) => a.id === payToAccountId) ?? null;
  async function choosePayAccount(accountId: number | null) {
    const before = payToAccountId;
    setPayToAccountId(accountId);
    setPayAccountError('');
    if (!payAccountAction) return;
    const res = await payAccountAction({ ticketId: t.id, accountId });
    if (!res.ok) {
      // Put the old choice back: the paper must not name an account the
      // ticket does not.
      setPayToAccountId(before);
      setPayAccountError(res.error || 'บันทึกบัญชีรับชำระไม่สำเร็จ');
    }
  }
  const [buyerTaxId, setBuyerTaxId] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [showDisclaimer, setShowDisclaimer] = useState(true);
  const [printMode, setPrintMode] = useState<PrintMode>('job');
  const [printVisit, setPrintVisit] = useState<ServiceVisit | null>(null);
  const [printPolicy, setPrintPolicy] = useState<InsurancePolicy | null>(null);
  const [printClaim, setPrintClaim] = useState<InsuranceClaim | null>(null);

  const productCategories = options.product_categories;
  const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? id;

  /**
   * วิธีชำระเงิน = the branch's แหล่งเงิน (migration 0064, ร้านขอ 22 ก.ย. 2569).
   *
   * It used to be the shop's ช่องทางการชำระเงิน from จัดการสิทธิ์, falling back
   * to a global list — words that reached a balance only if they happened to
   * match an account's name. Picking the account itself is what ties the
   * payment to the money: whatever is chosen here is where the balance moves.
   */
  const paymentMethodOptions = payableAccounts(payAccounts, t.shop).map((a) => a.name);

  /**
   * ใบกำกับภาษีออกไม่ได้ถ้าใบงานเป็น "รับแทน Finnix".
   *
   * A tax invoice says this shop made this sale, and a held job is another
   * shop’s sale — issuing one here would put a document into the shop’s tax
   * position for money it never earned. ใบเสนอราคา and ใบเสร็จรับเงิน stay
   * available: the customer did pay at this counter and can still be given
   * paperwork for it.
   */
  const shopIsVatRegistered = !!shopInfo[t.shop]?.vatRegistered;
  /*
    ใบกำกับภาษีออกให้เฉพาะรายได้ของสาขา (ร้านแจ้ง 25 ก.ย. 2569).

    A tax invoice asserts that THIS shop made the sale and charged VAT on it,
    so it carries the branch's lines and total only — Finnix's lines are simply
    not on it (see the document itself in PrintJobSheet). A job with nothing of
    the branch's on it has nothing to invoice at all, and that is the only case
    the button is refused for. ใบเสร็จรับเงิน stays available for the whole
    amount, because the customer really did pay it here.
  */
  const branchTotal = branchSells(t.items);
  const heldForFinnix =
    branchTotal <= 0 &&
    (t.revenueKind === 'รับแทน' || t.items.some((i) => Number(i.soldPrice || 0) > 0));
  const taxDocBlocked = heldForFinnix || !shopIsVatRegistered;
  // Two ways to be refused, and the counter has to be told WHICH — "ออกไม่ได้"
  // with no reason is how a rule gets worked around.
  const taxBlockedReason = heldForFinnix
    ? 'ใบงานนี้ไม่มีรายการที่เป็นรายได้ของสาขา มีแต่รายได้ Finnix จึงออกใบกำกับภาษีไม่ได้ — ออกใบเสร็จรับเงินได้ตามปกติ เต็มจำนวนที่ลูกค้าจ่าย'
    : `${shopName(t.shop)} ไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม จึงออกใบกำกับภาษีไม่ได้ — ออกใบเสนอราคาหรือใบเสร็จรับเงินได้ตามปกติ`;

  function changeDocType(dt: string) {
    if (dt === TAX_DOC_TYPE && taxDocBlocked) return;
    setDocType(dt);
    setShowCompanyInfo(dt === TAX_DOC_TYPE);
  }

  function changeDocTypeTo(dt: string) {
    setDocType(dt);
    setShowCompanyInfo(dt === TAX_DOC_TYPE);
  }
  /**
   * ใบเซอร์วิส — one recorded visit, or a blank sheet when given null.
   *
   * The visit has to be in state before the print portal renders, hence the
   * separate setter rather than reusing `doPrint` alone.
   */
  /** This car’s policies — the ones a service visit may claim from. */
  const carPolicies = initialTicket.insuranceForPlate?.length
    ? initialTicket.insuranceForPlate
    : (initialTicket.insurancePolicies ?? []);

  function printServiceSheet(visit: ServiceVisit | null) {
    /*
      A visit that used the cover prints as ONE sheet: the ใบเซอร์วิส with the
      claim box on it (ร้านขอ 17 ก.ย. 2569), with the cover as it stands now.
    */
    const claim = visit?.claim;
    const policy = claim ? carPolicies.find((p) => p.id === claim.policyId) : undefined;
    if (visit && claim && policy) {
      setPrintPolicy(policy);
      setPrintClaim(
        policy.claims.find((c) => c.serviceVisitId === visit.id) ?? {
          claimedAt: visit.receivedAt,
          bigUsed: claim.bigUsed,
          smallUsed: claim.smallUsed,
          detail: claim.detail,
          technician: visit.technicians.join(', '),
          receivedAt: visit.receivedAt,
          receivedTime: visit.receivedTime,
          deliveredAt: visit.deliveredAt,
          deliveredTime: visit.deliveredTime,
        },
      );
      setPrintVisit(visit);
      void doPrint('claim');
      return;
    }
    setPrintVisit(visit);
    void doPrint('service');
  }

  /** Save a visit, then pull the ticket's list back from the server. */
  async function saveServiceVisit(visit: ServiceVisit) {
    if (!serviceVisitAction) return { ok: false, error: 'ยังไม่พร้อมใช้งาน' };
    const result = await serviceVisitAction({
      id: visit.id,
      ticketId: t.id,
      visit: {
        // เซอร์วิส or เคลมประกัน (0067). The database defaults a missing kind to
        // เซอร์วิส and refuses to change an existing visit's kind.
        kind: visit.kind ?? SERVICE_VISIT,
        plate: t.plate,
        receivedAt: visit.receivedAt || null,
        receivedTime: visit.receivedTime,
        deliveredAt: visit.deliveredAt || null,
        deliveredTime: visit.deliveredTime,
        salesBy: visit.salesBy,
        qcBy: visit.qcBy,
        technicians: visit.technicians,
        filmProduct: visit.filmProduct,
        customerWaits: visit.customerWaits,
        overallOk: visit.overallOk,
        checks: visit.checks,
        notes: visit.notes,
      },
      points: visit.points,
      claim: visit.claim ?? null,
    });
    // The list lives on the server-rendered ticket, so a refresh is what shows
    // the new visit — and the visit_no the database actually issued.
    if (result.ok) router.refresh();
    return result;
  }

  async function deleteServiceVisit(id: number) {
    if (!serviceVisitDeleteAction) return { ok: false, error: 'ยังไม่พร้อมใช้งาน' };
    const result = await serviceVisitDeleteAction(id);
    if (result.ok) router.refresh();
    return result;
  }

  /** ใบเสร็จค่าประกัน — its own document, on the policy’s own date. */
  function printInsuranceReceipt(policy: InsurancePolicy) {
    setPrintPolicy(policy);
    setPrintClaim(null);
    void doPrint('insurance');
  }

  /**
   * ใบเคลมประกัน — the ใบเซอร์วิส form with the cover printed on it.
   *
   * A claim IS a workshop visit, so the sheet is filled the same way — but
   * NOTHING on it is asked for twice. Everything the ใบงาน already knows is
   * printed: the ฟิล์มกันรอย product that was fitted, who sold it, the team
   * that did the work, and the dates the car came in and went back. Only what
   * happens at the car during the claim is left empty to write on.
   *
   * `claim` null means the caller did not name one — the ปุ่มใบเคลม on the
   * policy. It then prints the LATEST recorded claim, because printing the
   * claim boxes blank while a claim is on file is the paperwork done twice.
   * A policy with no claims yet still gives the blank sheet to carry to the car.
   */
  function printInsuranceClaim(policy: InsurancePolicy, claim: InsuranceClaim | null) {
    const saved = policy.claims.filter((c) => c.claimedAt || c.detail);
    const latest = saved.length
      ? saved.reduce((a, b) => ((b.claimedAt || 0) >= (a.claimedAt || 0) ? b : a))
      : null;
    const c = claim ?? latest;

    // ฟิล์มที่ใช้ — the same source the ใบเซอร์วิส uses: the product on the
    // ฟิล์มกันรอย line, resolved to the stock name (`sold` carries a position
    // prefix). A recorded visit outranks it: that is what was actually fitted.
    const wrapItem = t.items.find((i) => i.category === WRAP_CATEGORY);
    const wrapStock = wrapItem ? findProductStock(stock, wrapItem.sold) : null;
    const lastVisit = t.serviceVisits?.[0] ?? null;

    setPrintPolicy(policy);
    setPrintClaim(c);
    setPrintVisit({
      visitNo: 0,
      plate: policy.plate || t.plate,
      // Blank on purpose. The sheet takes its วันรับรถ / วันส่งมอบรถ from the
      // CLAIM now (migration 0041) — this synthesised visit used to supply the
      // ticket’s own dates there, so a claim handled today printed the day the
      // film was fitted. Those install dates still print, in their own labelled
      // line, and the sheet reads them straight off the ticket.
      receivedAt: '',
      receivedTime: '',
      deliveredAt: '',
      deliveredTime: '',
      salesBy: t.createdBy || currentUserName,
      // The ticket names the QC for the install itself; a later visit only
      // answers for that visit.
      qcBy: t.qcBy || lastVisit?.qcBy || '',
      // ช่างที่รับผิดชอบ from the ticket, plus whoever did the claim.
      technicians: [
        ...new Set([
          ...(t.techByCategory?.[WRAP_CATEGORY] ?? []),
          ...(c?.technician ? [c.technician] : []),
        ]),
      ],
      filmProduct: lastVisit?.filmProduct || wrapStock?.name || wrapItem?.sold || '',
      customerWaits: null,
      overallOk: null,
      checks: {},
      notes: policy.notes,
      points: c?.detail ? [{ seq: 1, position: '', detail: c.detail, note: '' }] : [],
    });
    void doPrint('claim');
  }

  /** Save a policy with its claims, then pull the list back from the server. */
  async function saveInsurancePolicy(policy: InsurancePolicy) {
    if (!insuranceAction) return { ok: false, error: 'ยังไม่พร้อมใช้งาน' };
    const result = await insuranceAction({
      id: policy.id,
      ticketId: t.id,
      policy: {
        plate: t.plate,
        planName: policy.planName,
        price: policy.price,
        bigPieces: policy.bigPieces,
        smallPieces: policy.smallPieces,
        terms: policy.terms,
        soldAt: policy.soldAt || null,
        startsAt: policy.startsAt || null,
        endsAt: policy.endsAt || null,
        notes: policy.notes,
        // การรับเงินค่าประกัน (0071) — its own, on its own day, into its own
        // แหล่งเงิน. A policy is often bought after the job closed, so this
        // money never goes through the ticket.
        paidAmount: policy.paidAmount || 0,
        paidAt: policy.paidAt || null,
        paidMethod: policy.paidMethod || '',
      },
      claims: policy.claims.map((c) => ({
        claimedAt: c.claimedAt || null,
        bigUsed: c.bigUsed,
        smallUsed: c.smallUsed,
        detail: c.detail,
        technician: c.technician,
        receivedAt: c.receivedAt || '',
        receivedTime: c.receivedTime || '',
        deliveredAt: c.deliveredAt || '',
        deliveredTime: c.deliveredTime || '',
      })),
    });
    if (result.ok) router.refresh();
    return result;
  }

  async function deleteInsurancePolicy(id: number) {
    if (!insuranceDeleteAction) return { ok: false, error: 'ยังไม่พร้อมใช้งาน' };
    const result = await insuranceDeleteAction(id);
    if (result.ok) router.refresh();
    return result;
  }

  /**
   * ออกเอกสารการเงิน — record it, then print it.
   *
   * The record is what lets โมดูลรายได้ answer "which sales did we issue a
   * ใบกำกับภาษี for". It is fired and not awaited: the customer is standing
   * at the counter waiting for the paper, and a reporting row is not worth
   * making them wait for — or worth cancelling the print over if it fails.
   */
  async function issueDocument() {
    // เอกสารการเงินต้องตรงกับสิ่งที่ระบบเก็บไว้ ไม่ใช่สิ่งที่ยังอยู่แค่บนหน้าจอ
    const snapshot = JSON.stringify(formOwned(t));
    if (!locked && isDirty && savedForPrint !== snapshot) {
      if (await save()) {
        setSavedForPrint(snapshot);
        setSaved(PRINT_AGAIN);
      }
      return;
    }
    void documentAction?.({
      ticketId: t.id,
      docType,
      docNo: `${docPrefixFor(docType)}-${t.id.replace('JT-', '')}`,
      buyerName: buyerName || t.customer,
      buyerTaxId,
      buyerAddress,
      amount: total,
    });
    printNow('doc');
  }

  /*
    บันทึกก่อนพิมพ์เสมอ (ร้านแจ้ง 9 ต.ค. 2569).

    "พนักงานกรอกข้อมูลไปแล้วกดพิมพ์เอกสาร โดยที่ยังไม่ได้มีการบันทึกข้อมูล
    ทำให้มีเอกสารออกมาถูกต้อง แต่ในระบบไม่มีข้อมูลจริง"

    กระดาษที่ยื่นให้ลูกค้าคือสิ่งที่ยืนยันกับคนนอก ระบบที่ไม่มีข้อมูลนั้นคือ
    ระบบที่เถียงกับกระดาษของตัวเอง — และรู้ตัวอีกทีตอนกระทบยอดสิ้นเดือน

    เลือกบันทึกให้ ไม่ใช่เตือนแล้วให้กดเอง: กล่องเตือนที่มีปุ่ม "พิมพ์ต่อไป"
    จะถูกกดผ่านเหมือนทุกกล่องเตือน และคนที่พิมพ์เอกสารก็ตั้งใจจะเก็บข้อมูลนั้น
    อยู่แล้ว ไม่มีใครอยากได้เอกสารของงานที่ไม่มีอยู่

    บันทึกไม่ผ่าน = ไม่พิมพ์ แถบแดงที่ `save()` ขึ้นไว้คือคำอธิบาย

    บน iPhone บันทึกแล้วพิมพ์ต่อในแตะเดียวไม่ได้ (ดู `printNow` ข้างล่าง) จึง
    บันทึกให้ก่อนแล้วบอกให้แตะอีกครั้ง กฎยังเหมือนเดิมทุกอย่าง คือไม่มีทาง
    ได้กระดาษของงานที่ระบบยังไม่มี เพียงแต่แยกเป็นสองแตะ
  */
  /*
    สแนปช็อตของใบงาน ณ ตอนที่บันทึกให้เพราะจะพิมพ์.

    ไม่พึ่ง `isDirty` กลับเป็น false เอง เพราะนั่นต้องรอ `router.refresh()`
    วิ่งกลับมาก่อน และถ้าเซิร์ฟเวอร์คืนค่าที่ต่างจากร่างแม้นิดเดียว ใบนั้นก็จะ
    พิมพ์ไม่ออกตลอดกาล เทียบกับสแนปช็อตตรง ๆ แทน: แตะที่สองพิมพ์ได้ทันทีถ้า
    ไม่มีอะไรเปลี่ยนตั้งแต่บันทึก และถ้าแก้อะไรต่อ ก็กลับไปบันทึกก่อนอีกรอบ
  */
  const [savedForPrint, setSavedForPrint] = useState<string | null>(null);

  async function doPrint(mode: PrintMode) {
    const snapshot = JSON.stringify(formOwned(t));
    if (locked || !isDirty || savedForPrint === snapshot) {
      printNow(mode);
      return;
    }
    if (await save()) {
      setSavedForPrint(snapshot);
      setSaved(PRINT_AGAIN);
    }
  }

  /*
    สั่งพิมพ์ — ต้องเกิดในจังหวะเดียวกับนิ้วที่แตะ (ร้านแจ้ง 15 ธ.ค. 2569).

    เดิมที่นี่เป็น `setTimeout(…, 50)` เพื่อรอให้ React วาดใบเสร็จ
    ก่อนวัดหน้ากระดาษ บนคอมพิวเตอร์ใช้ได้ แต่บน iPhone ไม่: Safari บน iOS ยอมเปิด
    หน้าต่างพิมพ์เฉพาะตอนที่ `window.print()` ถูกเรียก "ในจังหวะเดียวกับนิ้วที่แตะ"
    ถ้ามี `await` หรือ `setTimeout` คั่นก่อน มันทิ้งคำสั่งนั้นไปเงียบ Ɔ ไม่มีกล่อง
    ไม่มี error

    `flushSync` วาดใบที่จะพิมพ์ให้เสร็จเดี๋ยวนั้น จึงวัดหน้ากระดาษได้ถูกใบ
    และสั่งพิมพ์ได้ในจังหวะเดิม — ไม่ต้องเดาเวลา และไม่หลุดจังหวะของ iOS
  */
  function printNow(mode: PrintMode) {
    flushSync(() => setPrintMode(mode));
    // Shrink any page that would spill onto a second sheet, then print.
    fitPrintPages();
    window.print();
  }

  /** @returns บันทึกสำเร็จไหม — คนเรียกบางคนต้องรู้ก่อนจะทำขั้นต่อไป (เช่นการพิมพ์) */
  async function save(): Promise<boolean> {
    setSaveError(null);
    /*
      ช่วงเวลาที่กลับหัว หยุดไว้ตรงนี้ก่อนถึงเซิร์ฟเวอร์ (ร้านขอ 15 ต.ค. 2569).

      ฐานข้อมูลก็ปฏิเสธเหมือนกัน (0085) แต่ข้อความที่เด้งกลับมาจากตรงนั้นมาถึง
      ตอนที่คนกดบันทึกไปแล้วและหน้าจอเลื่อนไปที่อื่น การบอกตั้งแต่ตรงนี้ทำให้
      เขายังอยู่กับช่องที่ต้องแก้

      หยุดเฉพาะใบใหม่หรือเมื่อมีคนแก้วันที่ (0090): ใบที่วันที่ผิดมาแต่เดิม
      ยังบันทึกเรื่องอื่นได้ คำเตือนข้างช่องยังขึ้นให้เห็นอยู่
    */
    const stored = isNew
      ? null
      : { dropOff: initialTicket.dropOffDateObj, pickup: initialTicket.pickupDateObj };
    if (datesBlockSave(stored, t.dropOffDateObj, t.pickupDateObj)) {
      setSaveError(PICKUP_ORDER_ERROR);
      return false;
    }
    setSaved(null);
    setSaving(true);
    const finalTicket: Ticket = t.createdBy ? t : { ...t, createdBy: currentUserName || 'ไม่ระบุ' };
    try {
      const result = await saveAction(serializeTicket(finalTicket, isNew));
      if (!result.ok) {
        setSaveError(result.error || 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
        setSaving(false);
        return false;
      }
      window.__hasUnsavedFormChanges = false;
      // The save worked, so this is not an error banner — but the shop has to
      // SEE it. A product renamed after its usage was recorded stops being
      // deducted, and stock drifts from then on unless somebody fixes the name.
      if (result.stockWarning) window.alert(result.stockWarning);
      /*
        บันทึกแล้ว แต่ไม่ปิดใบงาน.

        Saving used to close the ticket and drop the user back on the list, so
        carrying on with the same job meant finding it again — and on a list of
        any length that is a search, after every single save. The ticket stays
        open and the toast says the save happened.

        A NEW ticket is the one case that still navigates: it was created at
        /tickets/new and now has a real job number, so the URL has to become
        that ticket or the next save would create a second one. `replace`, not
        `push`, so Back does not lead to a blank form for a job already saved.
      */
      if (isNew && result.id) {
        router.replace(`/tickets/${result.id}`);
      }
      router.refresh();
      setSaved(`บันทึกแล้ว${result.id ? ` · ${result.id}` : ''}`);
      setSaving(false);
      return true;
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
      setSaving(false);
      return false;
    }
  }

  /**
   * ลบใบงาน. Soft delete, so the confirmation says where the ticket goes rather
   * than warning that it is gone forever — an admin can pull it back out of the
   * bin. The unsaved-changes guard is cleared first, otherwise leaving the page
   * right after deleting prompts to save a ticket that no longer shows anywhere.
   */
  async function remove() {
    if (!deleteAction) return;
    if (
      !window.confirm(
        `ลบใบงาน #${t.id} ของ ${t.customer || 'ลูกค้า'}?\n\n` +
          'ใบงานจะถูกย้ายไปถังขยะ ไม่แสดงในรายการและไม่ถูกนับในแดชบอร์ดอีก ' +
          'แอดมินกู้คืนได้ภายหลัง (สต็อกที่ตัดไปแล้วจะไม่ถูกคืนอัตโนมัติ)',
      )
    )
      return;
    setSaveError(null);
    setDeleting(true);
    try {
      const result = await deleteAction(t.id);
      if (!result.ok) {
        setSaveError(result.error || 'ลบใบงานไม่สำเร็จ');
        setDeleting(false);
        return;
      }
      window.__hasUnsavedFormChanges = false;
      router.push('/tickets');
      router.refresh();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'ลบใบงานไม่สำเร็จ');
      setDeleting(false);
    }
  }

  function field(key: keyof Ticket, value: unknown) {
    if (key === 'shop' && value !== t.shop) {
      // A new ticket moving branch: a payment method is the OLD branch's
      // account, which the new branch's balance would never see. Swap any
      // such row for the new branch's default rather than carry it across.
      const names = new Set(payableAccounts(payAccounts, String(value)).map((a) => a.name));
      const fallback = defaultPayMethod(payAccounts, String(value));
      setT({
        ...t,
        shop: String(value),
        payments: t.payments.map((p) => (names.has(p.method) ? p : { ...p, method: fallback })),
      });
      return;
    }
    setT({ ...t, [key]: value });
  }
  /** หมายเหตุของชนิดสินค้าหนึ่ง — prints only on that category's ใบงานติดตั้ง. */
  function setCategoryNote(category: string, value: string) {
    setT({ ...t, notesByCategory: { ...(t.notesByCategory || {}), [category]: value } });
  }
  function changeStatus(newStatus: string) {
    setT({
      ...t,
      status: newStatus,
      statusHistory: [...(t.statusHistory || []), { status: newStatus, date: new Date() }],
    });
  }
  function onModelChange(v: string) {
    const match = carModels.find((m) => m.model.trim().toLowerCase() === v.trim().toLowerCase());
    if (match) setT({ ...t, model: v, brand: match.brand, carType: match.carType });
    else setT({ ...t, model: v });
  }
  /**
   * Teaches the รุ่นรถ registry so the next ticket for the same model fills in
   * ยี่ห้อ and ประเภทรถ by itself. Optimistic locally, then persisted — it used
   * to be local only, so the lesson lasted until the page reloaded.
   */
  function commitModelRegistry(brand: string, carType: string) {
    if (!t.model) return;
    setCarModels((prev) => {
      const idx = prev.findIndex(
        (m) => m.model.trim().toLowerCase() === t.model.trim().toLowerCase(),
      );
      const entry = { model: t.model, brand, carType };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [...prev, entry];
    });
    // Fire and forget: the registry is a convenience, and a failed write must
    // not interrupt someone filling in a ticket. The action ignores half-filled
    // rows rather than storing a model with no brand.
    void carModelAction?.({ model: t.model, brand, carType });
  }

  /** ข้อมูลนิติบุคคล — the button says it saves for next time, so it must. */
  async function saveBuyer() {
    const name = buyerName.trim();
    if (!name) {
      setBuyerSaveMsg({ ok: false, text: 'กรุณากรอกชื่อลูกค้าในเอกสารก่อนบันทึก' });
      return;
    }
    setCorporateBuyers((prev) => {
      const idx = prev.findIndex((x) => x.name === name);
      const entry = { name, address: buyerAddress, taxId: buyerTaxId };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [...prev, entry];
    });
    if (!corporateBuyerAction) {
      setBuyerSaveMsg({ ok: true, text: 'บันทึกไว้ในหน้านี้แล้ว' });
      return;
    }
    setSavingBuyer(true);
    const result = await corporateBuyerAction({
      name,
      address: buyerAddress,
      taxId: buyerTaxId,
    });
    setSavingBuyer(false);
    setBuyerSaveMsg(
      result.ok
        ? { ok: true, text: 'บันทึกแล้ว — ครั้งหน้าเลือกจากรายการได้เลย' }
        : { ok: false, text: result.error || 'บันทึกไม่สำเร็จ' },
    );
  }
  function lookupPrice(product: string, fallback: number) {
    const m = priceMatrix.find((p) => p.carType === t.carType && p.product === product);
    return m ? m.price : fallback;
  }
  /**
   * ราคาของสาขานี้ ถ้าไม่ได้ตั้งไว้จึงใช้ราคากลาง (migration 0029) — สินค้า
   * ชื่อเดียวกันขายคนละราคาในแต่ละสาขาได้.
   */
  function lookupFilmPrice(category: string, product: string, position: string, fallback: number) {
    const m = resolveFilmPrice(
      filmPriceMatrix,
      { category, product, position, carType: t.carType },
      t.shop,
    );
    return m ? m.price : fallback;
  }
  function commitPrice(product: string, price: number | string) {
    if (!t.carType || !product) return;
    setPriceMatrix((prev) => {
      const idx = prev.findIndex((p) => p.carType === t.carType && p.product === product);
      const entry = { carType: t.carType, product, price: Number(price) };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [...prev, entry];
    });
  }
  /**
   * ประกัน used to add a ticket_item at ราคา 0 here. It has its own record now
   * (migration 0023), because the cover can be bought months after the ticket
   * closed and a ticket line would have moved that job’s numbers.
   */
  function toggleExtra(name: string) {
    const current = t.extras?.[name] || {};
    setT({
      ...t,
      extras: { ...t.extras, [name]: { ...current, checked: !current.checked } },
    });
  }

  function updateExtraDetail(name: string, key: string, val: unknown) {
    setT({ ...t, extras: { ...t.extras, [name]: { ...(t.extras?.[name] || {}), [key]: val } } });
  }

  /**
   * แก้แล้วบันทึกทันที — for the parts of ข้อมูลเพิ่มเติม that sit beside
   * something which already saves itself (ร้านแจ้ง 26 ก.ย. 2569).
   *
   * วันนัด Service is the case: a ใบเซอร์วิส saves the moment it is recorded,
   * so nothing on that screen suggests the appointment above it is still only
   * in the browser. It was — the schedule reached the database through
   * บันทึกใบงาน and nothing else — and since every unconfirmed row is rebuilt
   * from the start date, a lost save took the real dates with it and put the
   * plain six-month grid back.
   *
   * `save_ticket_extras` writes the whole extras column and is allowed on a
   * closed ticket (0022), which is the same path บันทึกข้อมูลเพิ่มเติม uses. A
   * brand-new ticket has no row to write to yet, so it keeps the draft
   * behaviour until it is saved for the first time.
   */
  async function saveExtraDetail(name: string, key: string, val: unknown) {
    const extras = { ...t.extras, [name]: { ...(t.extras?.[name] || {}), [key]: val } };
    setT({ ...t, extras });
    if (isNew || !extrasAction) return;
    const result = await extrasAction({
      ticketId: t.id,
      extras: extrasForSave(t, extras),
    });
    if (!result.ok) {
      setSaveError(result.error || 'บันทึกวันนัดไม่สำเร็จ');
      return;
    }
    setSaved('บันทึกวันนัดแล้ว');
  }
  function setSlideType(st: string) {
    const current = t.extras?.['รถสไลด์'] || {};
    const legCount = st === 'Walk-in' ? 1 : st === 'Showroom' ? 2 : 0;
    const prevLegs = (current.legs as unknown[]) || [];
    const legs = Array.from(
      { length: legCount },
      (_, i) => prevLegs[i] || { from: '', to: '', date: '', time: '' },
    );
    setT({ ...t, extras: { ...t.extras, รถสไลด์: { ...current, slideType: st, legs } } });
  }
  function updateSlideLeg(legIdx: number, key: string, val: unknown) {
    const current = t.extras?.['รถสไลด์'] || {};
    const legs = [...((current.legs as Record<string, unknown>[]) || [])];
    legs[legIdx] = { ...(legs[legIdx] || {}), [key]: val };
    setT({ ...t, extras: { ...t.extras, รถสไลด์: { ...current, legs } } });
  }
  function addItem() {
    setT({
      ...t,
      items: [
        ...t.items,
        {
          category: '',
          booked: '',
          bookedPrice: 0,
          sold: '',
          soldPrice: 0,
          /*
            A new line joins whichever side the job is on (0068). Marking a
            job รับแทน and then adding what was sold must not quietly put that
            money back into the branch's takings.

            ธงยังตั้งไว้ เพราะบรรทัดใหม่ยังไม่มีราคา จึงยังไม่มีจำนวนเงินให้
            ตั้ง — `finnixShare` อ่านธงเป็นคำตอบสำรองพอดี และพอมีราคาเมื่อไหร่
            ปุ่มก็เขียนตัวเลขทับให้เอง (0084)
          */
          revenueKind: t.revenueKind === 'รับแทน' ? 'รับแทน' : 'รายได้',
        },
      ],
    });
  }
  function updateItem(idx: number, key: keyof TicketItem, val: unknown) {
    const items = [...t.items];
    items[idx] = { ...items[idx], [key]: val };
    setT({ ...t, items });
    /*
      The set-all buttons are gone (ร้านแจ้ง 26 ก.ย. 2569) but the guard they
      carried is not: marking the LAST branch line as Finnix leaves nothing
      for a ใบกำกับภาษี to cover, and leaving it selected would leave the ออก…
      button offering the one document that is now refused.
    */
    // ตั้งแต่ 0084 สิ่งที่ย้ายเงินข้างคือ `finnixAmount` ไม่ใช่ธงอีกต่อไป
    if (
      (key === 'finnixAmount' || key === 'revenueKind') &&
      docType === TAX_DOC_TYPE &&
      branchSells(items) <= 0
    ) {
      changeDocTypeTo('ใบเสร็จรับเงิน');
    }
  }
  function updateItemFields(idx: number, fields: Partial<TicketItem>) {
    const items = [...t.items];
    items[idx] = { ...items[idx], ...fields };
    setT({ ...t, items });
  }
  function removeItem(idx: number) {
    setT({ ...t, items: t.items.filter((_, i) => i !== idx) });
  }
  function updateFilmPositions(idx: number, positions: TicketPosition[]) {
    const items = [...t.items];
    const soldPrice = positions.reduce((s, p) => s + Number(p.price || 0), 0);
    const sold = positions.map((p) => `${p.position}: ${p.product || '?'}`).join(', ');
    items[idx] = { ...items[idx], positions, soldPrice, sold };
    const hasBuildingFilm = positions.some((p) => p.position === 'ฟิล์มอาคาร');
    const extras = hasBuildingFilm
      ? { ...t.extras, นอกสถานที่: { ...(t.extras?.['นอกสถานที่'] || {}), checked: true } }
      : t.extras;
    setT({ ...t, items, extras });
  }
  /**
   * Record how much of a product was actually used on this job item.
   *
   * The prototype decremented `stock` here, inline, on every keystroke
   * (:1409-1421). That worked because its stock array WAS the database. In the
   * port the authoritative movement happens server-side when the ticket is saved
   * (`syncTicketStock` in app/(app)/tickets/actions.ts), which is the only place
   * that can diff against what is stored and avoid two technicians racing.
   *
   * The local `setStock` below is therefore a PREVIEW only — it keeps the
   * on-screen remaining-quantity hint responsive while typing, and the server is
   * what actually moves stock. It used to be the whole mechanism, which meant
   * nothing was ever persisted.
   */
  function updateActualQty(idx: number, productName: string, newQty: string) {
    const it = t.items[idx];
    const currentMap = it.actualQtyMap || {};
    const prevQty = Number(currentMap[productName]) || 0;
    const delta = Number(newQty) - prevQty;
    if (delta !== 0 && productName) {
      setStock((prevStock) =>
        prevStock.map((s) =>
          s.name === productName && s.shop === t.shop ? { ...s, qty: s.qty - delta } : s,
        ),
      );
    }
    const items = [...t.items];
    items[idx] = { ...it, actualQtyMap: { ...currentMap, [productName]: newQty } };
    setT({ ...t, items });
  }

  /**
   * ในจำนวนที่ใช้จริง เป็นของงานแก้เท่าไหร่ (migration 0091).
   *
   * ไม่แตะ `setStock` เหมือน `updateActualQty` เพราะตัวเลขนี้ไม่ได้ตัดสต็อก
   * เพิ่ม — มันอธิบายยอดที่ตัดไปแล้วว่าส่วนไหนเป็นของงานแก้
   */
  function updateReworkQty(idx: number, productName: string, newQty: string) {
    const it = t.items[idx];
    const items = [...t.items];
    items[idx] = { ...it, reworkQtyMap: { ...(it.reworkQtyMap || {}), [productName]: newQty } };
    setT({ ...t, items });
  }
  function addPayment() {
    setT({
      ...t,
      payments: [
        ...t.payments,
        {
          type: 'มัดจำ',
          method: defaultPayMethod(payAccounts, t.shop),
          amount: 0,
          // วันนี้ as the starting point, SHOWN on the row so it can be moved to
          // the day the money actually arrived. It used to be blank here and
          // filled in as today on the way to the database, where nobody could
          // see it and nobody could correct it.
          date: dateInputValue(new Date()),
          uid: newPaymentUid(),
          attachments: [],
        },
      ],
    });
  }
  /**
   * Remove a payment row. The form had no way to do this: a row added by
   * mistake stayed on the ticket as a 0-baht entry forever, and the only bin
   * icon on the row belonged to the payment-method dropdown (it deletes the
   * METHOD from the system-wide list, which is not what anyone wanted there).
   */
  function removePayment(idx: number) {
    setT({ ...t, payments: t.payments.filter((_, i) => i !== idx) });
  }
  function updatePayment(idx: number, key: keyof TicketPayment, val: unknown) {
    const payments = [...t.payments];
    payments[idx] = { ...payments[idx], [key]: val };
    setT({ ...t, payments });
  }
  function shareLink(link?: string) {
    if (!link) return;
    if (navigator.share)
      navigator.share({ title: 'ตำแหน่งงานนอกสถานที่', url: link }).catch(() => {});
    else if (navigator.clipboard) {
      navigator.clipboard.writeText(link);
      window.alert('คัดลอกลิงก์แล้ว');
    }
  }
  function confirmInstall() {
    setT((prev) => ({
      ...prev,
      installConfirmed: true,
      installConfirmedAt: new Date().toLocaleString('th-TH'),
    }));
  }
  function shareQcAlbum() {
    // The drive album when there is one — that is a page the customer can
    // actually open. The in-app link only resolves for someone who can sign in.
    const external = (t.qcAlbumUrl || '').trim();
    const link = /^https?:\/\/\S+$/i.test(external)
      ? external
      : `${window.location.origin}${window.location.pathname}#qc-album-${t.id}`;
    const text = `อัลบั้มรูป QC ก่อนติดตั้ง — ${t.customer || ''} (${t.plate || ''})`;
    if (navigator.share)
      navigator
        .share({ title: 'อัลบั้มรูป QC ก่อนติดตั้ง (ดูอย่างเดียว)', text, url: link })
        .catch(() => {});
    else if (navigator.clipboard) {
      navigator.clipboard.writeText(link);
      window.alert('คัดลอกลิงก์อัลบั้มรูป QC แล้ว (ลูกค้าดูได้อย่างเดียว)');
    }
  }

  /*
    ยอดของใบงาน = ค่าสินค้า. ค่าประกันมีการรับเงินของตัวเอง (0071).

    The premium is NOT added here, and that is deliberate (ร้านแจ้ง 26 ก.ย.
    2569): a job is often delivered, paid in full and locked, and the customer
    comes back weeks later to buy the cover. Putting it on the ticket would
    reopen a balance on a closed record that the lock then refuses to let
    anybody clear. The policy is received on its own day, into its own
    แหล่งเงิน, in ข้อมูลเพิ่มเติม → ประกัน.
  */
  const total = t.items.reduce(
    (s, i) =>
      s +
      itemNetPrice({
        soldPrice: Number(i.soldPrice || 0),
        discountType: i.discountType ?? undefined,
        discountValue:
          i.discountValue != null && i.discountValue !== '' ? Number(i.discountValue) : undefined,
      }),
    0,
  );
  const paid = t.payments.reduce((s, p) => s + Number(p.amount || 0), 0);

  /*
    ด่านล็อก — ครอบทีเดียวแทนการใส่ `disabled` ให้ตัวควบคุมทั้งสี่สิบตัวข้างใน
    ส่วนที่อ่านได้ยังอ่านได้ และไม่มีช่องไหนหลุดด่านเมื่อมีคนเพิ่มช่องใหม่

    เป็นค่าคงที่เพราะตอนนี้มีสามกลุ่ม (ซ้ายบน · ขวา · ซ้ายล่าง) ไม่ใช่กลุ่มเดียว
    เหมือนตอนที่ฟอร์มเป็นคอลัมน์เดียว เขียนซ้ำสามรอบคือสามที่ที่เผลอแก้ไม่ครบได้
  */
  const guard = locked
    ? ({ pointerEvents: 'none', opacity: 0.65, userSelect: 'text' } as const)
    : undefined;

  return (
    <OptionManageProvider canManage={canDo('options.manage')}>
      <div className="max-w-2xl xl:max-w-[1360px] fade-page">
        <div className="flex items-center justify-between gap-2 mb-4">
          <button
            onClick={() => {
              if (
                confirmDiscardIfDirty(
                  isDirty,
                  'มีข้อมูลในใบงานนี้ที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้โดยไม่บันทึกหรือไม่?',
                )
              )
                router.push(ticketsHref());
            }}
            className="text-sm flex items-center gap-2 font-medium"
            style={{ color: 'var(--ink-soft)' }}
          >
            <i className="fa-solid fa-arrow-left"></i>กลับไปรายการใบงาน
          </button>
          {/*
            ใครแก้ใบงานนี้ เมื่อไหร่ จากอะไรเป็นอะไร — the question the history
            was built for (ร้านขอ 19 ก.ย. 2569). Admin only, like the page.
          */}
          {!isNew && canSeeHistory && (
            <button
              onClick={() => {
                if (
                  confirmDiscardIfDirty(
                    isDirty,
                    'มีข้อมูลในใบงานนี้ที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้โดยไม่บันทึกหรือไม่?',
                  )
                )
                  router.push(`/activity?doc=${encodeURIComponent(t.id)}`);
              }}
              className="text-xs flex items-center gap-1.5 font-medium btn-outline px-3 py-1.5 rounded-lg"
            >
              <i className="fa-solid fa-clock-rotate-left"></i>ประวัติการแก้ไข
            </button>
          )}
        </div>
        <div className="card p-5 sm:p-7">
          <div className="flex items-start justify-between mb-1">
            <p
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--primary)' }}
            >
              <i className="fa-solid fa-store"></i>
              {shopName(t.shop)}
            </p>
            <select
              value={t.status}
              aria-label="สถานะใบงาน"
              onChange={(e) => changeStatus(e.target.value)}
              className="text-sm font-bold px-3 py-1.5 rounded-full border-none cursor-pointer"
              style={{
                background: getStatus(statuses, t.status).bg,
                color: getStatus(statuses, t.status).text,
              }}
            >
              {statuses.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.key}
                </option>
              ))}
            </select>
          </div>
          <p className={`text-lg font-bold ${isNew ? 'mb-5' : 'mb-1'}`}>
            {isNew ? 'สร้างใบงานใหม่' : `ใบงาน #${t.id}`}
          </p>
          {/*
            บันทึกโดย (ร้านขอ 22 ก.ย. 2569) — the name was only ever on the
            printed sheet, so finding out who raised a ticket meant printing it.
            The same name, on screen, under the number. Same line the PO carries
            ("เปิด PO โดย …"). Who edited it afterwards is in ประวัติการแก้ไข.
          */}
          {!isNew && (
            <p
              className="text-xs mb-5 flex items-center gap-1.5 flex-wrap"
              style={{ color: 'var(--ink-soft)' }}
            >
              <i className="fa-solid fa-user-pen"></i>
              บันทึกโดย
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                {t.createdBy || 'ไม่ทราบ'}
              </span>
              {t.createdAt && <span>· {fmtThaiDateTime(new Date(t.createdAt))}</span>}
            </p>
          )}

          {/*
            A closed ticket (ส่งมอบแล้ว + ชำระครบ) is what commission, revenue and
            any later dispute are read from, so it is frozen. The fields below
            stay visible — this is still the record of the job — but nothing in
            them can be changed or saved until an admin reopens it.
          */}
          {expiringPolicies.length > 0 && (
            <div
              className="rounded-2xl p-4 mb-5"
              style={{ background: '#FBF0DF', border: '1.5px solid #E2C48A' }}
            >
              <p className="text-sm font-semibold flex items-center gap-2">
                <i className="fa-solid fa-shield-halved"></i>ประกันของรถคันนี้ใกล้หมดอายุ
              </p>
              {expiringPolicies.map(({ policy, days }) => (
                <p key={policy.id} className="text-xs mt-1" style={{ color: 'var(--ink-soft)' }}>
                  {policy.planName || 'ประกัน'} · หมดอายุ{' '}
                  {policy.endsAt ? fmtThaiDate(new Date(`${policy.endsAt}T00:00:00`)) : '-'}
                  {days != null && days < 0
                    ? ' (หมดอายุแล้ว)'
                    : days === 0
                      ? ' (วันนี้)'
                      : ` (อีก ${days} วัน)`}
                </p>
              ))}
            </div>
          )}

          {uncutRows > 0 && (
            <div
              className="rounded-2xl p-4 mb-5"
              style={{ background: '#FBEAEC', border: '1.5px solid #E7A6AE' }}
              role="alert"
            >
              <p
                className="text-sm font-semibold flex items-center gap-2"
                style={{ color: '#B23A48' }}
              >
                <i className="fa-solid fa-triangle-exclamation"></i>
                งานนี้ลงมือแล้ว แต่ยังไม่ได้ตัดสต็อก
              </p>
              <p className="text-xs mt-1" style={{ color: 'var(--ink-soft)' }}>
                ยังไม่ได้กรอกจำนวนที่ใช้จริงอีก{' '}
                <b style={{ color: 'var(--ink)' }}>{uncutRows} รายการ</b> —
                สต็อกบนจอจะมากกว่าของบนชั้น และใบงานนี้จะเข้ารายงานรายเดือนเป็นรายได้ที่ไม่มีต้นทุน
                ทำให้กำไรขั้นต้นสูงกว่าความจริง
              </p>
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById('tech-section')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="btn-outline text-xs px-3 py-1.5 rounded-lg mt-2 font-semibold"
              >
                <i className="fa-solid fa-arrow-down mr-1.5"></i>ไปที่ข้อมูลของช่าง
              </button>
            </div>
          )}

          {locked && (
            <div
              className="rounded-2xl p-4 mb-5"
              style={{ background: '#F1EDE7', border: '1.5px solid #B5AAA1' }}
            >
              <p className="text-sm font-semibold flex items-center gap-2">
                <i className="fa-solid fa-lock"></i>ใบงานนี้ปิดงานแล้ว — ล็อกไม่ให้แก้ไข
              </p>
              <p className="text-xs mt-1" style={{ color: 'var(--ink-soft)' }}>
                ส่งมอบงานและชำระเงินครบแล้ว
                ข้อมูลจึงถูกล็อกไว้เพื่อไม่ให้ยอดขายและค่าคอมมิชชั่นเปลี่ยนย้อนหลัง
                {canDo('list.unlock')
                  ? ' — กดปลดล็อกด้านล่างเพื่อแก้ไข แล้วระบบจะล็อกกลับเองเมื่อบันทึก'
                  : ' หากต้องแก้ไขกรุณาแจ้งแอดมิน'}
              </p>
              {canDo('list.unlock') && unlockAction && (
                <button
                  onClick={unlock}
                  disabled={unlocking}
                  className="btn-outline mt-3 rounded-xl px-4 py-2 text-sm font-semibold flex items-center gap-2"
                  style={{ opacity: unlocking ? 0.7 : 1 }}
                >
                  <i
                    className={`fa-solid ${unlocking ? 'fa-spinner fa-spin' : 'fa-lock-open'}`}
                  ></i>
                  {unlocking ? 'กำลังปลดล็อก...' : 'ปลดล็อกเพื่อแก้ไข'}
                </button>
              )}
            </div>
          )}

          {/*
            จอกว้าง = สินค้า/การติดตั้ง ย้ายไปอยู่คอลัมน์ขวา (ร้านขอ 8 ต.ค. 2569).

            ฟอร์มถูกหนีบไว้ที่ 672px ตั้งแต่ต้นแบบ บนจอร้านจริงจึงเหลือพื้นที่ว่าง
            ทางขวาเกือบครึ่งจอ ขณะที่การ์ดที่เหลือต้องเลื่อนลงไปหา — และการ์ด
            สินค้า/การติดตั้ง เป็นใบที่สูงที่สุดของหน้า ทุกใบที่อยู่ใต้มันจึงอยู่
            ไกลจากสายตาโดยไม่จำเป็น

            วางด้วย col-start/row-start ไม่ใช่เรียงสองกล่องต่อกัน เพราะลำดับบน
            มือถือต้องเป็น 1 → 2 → 3 เหมือนเดิม: กล่องขวาจึงอยู่ระหว่างส่วนที่ 1
            กับส่วนที่ 3 ใน DOM และกระโดดไปคอลัมน์ขวาเฉพาะตอนที่กริดทำงาน
            (ไม่ใช่กริดก่อน xl — ต่ำกว่านั้นมันคือหน้าเดิมทุกพิกเซล)

            ขวา row-span-2 เพื่อให้ยืดคร่อมทั้งสองแถวของคอลัมน์ซ้ายได้ ถ้าไม่มี
            มันจะดันแถวแรกให้สูงเท่าตัวเอง แล้วเกิดช่องว่างใต้ส่วนที่ 1
          */}
          <div className="xl:grid xl:grid-cols-2 xl:gap-x-6 xl:items-start">
            <div
              className="min-w-0 xl:col-start-1 xl:row-start-1"
              data-guard="form"
              style={guard}
              aria-disabled={locked || undefined}
            >
              <FormSection
                step={1}
                title="ข้อมูลงานและลูกค้า"
                icon="fa-car"
                tone={SECTION_TONES.job}
              >
                <VehicleInfoSection
                  t={t}
                  field={field}
                  bookingChannels={options.booking_channels}
                  setBookingChannels={opt('booking_channels')}
                  serviceTypes={options.service_types}
                  setServiceTypes={opt('service_types')}
                  carTypes={options.car_types}
                  setCarTypes={opt('car_types')}
                  carBrands={options.car_brands}
                  setCarBrands={opt('car_brands')}
                  retailCustomers={retailCustomers}
                  setRetailCustomers={setRetailCustomers}
                  onSelectCustomer={(c) => setT({ ...t, customer: c.name, phone: c.phone })}
                  onModelChange={onModelChange}
                  commitModelRegistry={commitModelRegistry}
                  shopChoices={isNew ? accessibleShops : []}
                />
              </FormSection>
            </div>

            <div
              className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2"
              data-guard="form"
              style={guard}
              aria-disabled={locked || undefined}
            >
              <FormSection
                step={2}
                title={`สินค้า/การติดตั้ง (${t.items.length})`}
                icon="fa-bag-shopping"
                tone={SECTION_TONES.items}
              >
                <ItemsSection
                  t={t}
                  stock={stock}
                  productCategories={productCategories}
                  filmPositions={options.film_positions}
                  setFilmPositions={opt('film_positions')}
                  wrapPositions={options.wrap_positions}
                  setWrapPositions={opt('wrap_positions')}
                  addItem={addItem}
                  removeItem={removeItem}
                  updateItem={updateItem}
                  saveFinnixDocs={saveFinnixDocs}
                  updateItemFields={updateItemFields}
                  updateFilmPositions={updateFilmPositions}
                  lookupPrice={lookupPrice}
                  lookupFilmPrice={lookupFilmPrice}
                  commitPrice={commitPrice}
                />

                {/*
                These three sit BELOW the products on purpose: the wrap tick-list
                and the per-category notes only mean anything once the ชนิดสินค้า
                on the ticket are known, and a note box that appears above the
                item you just added is a box nobody scrolls back up to.
              */}
                <div className="mt-4">
                  {t.items.some((i) => i.category === WRAP_CATEGORY) && (
                    <WrapOptionsSection
                      selected={t.wrapOptions ?? []}
                      onChange={(next) => field('wrapOptions', next)}
                    />
                  )}

                  <NotesSection
                    t={t}
                    setNote={(v) => field('notes', v)}
                    setCategoryNote={setCategoryNote}
                  />

                  {/*
                  pointerEvents back on: this one block escapes the lock. A
                  car comes back for service — and sometimes buys ประกัน —
                  long after the ticket was delivered, paid and closed, so
                  freezing this along with the money made the shop ask an
                  admin to reopen a finished job just to write down a visit.
                */}
                  <div style={locked ? { pointerEvents: 'auto', opacity: 1 } : undefined}>
                    {locked && (
                      <p
                        className="text-xs mb-2 flex items-center gap-1.5"
                        style={{ color: '#4C7A3E' }}
                      >
                        <i className="fa-solid fa-lock-open"></i>
                        ส่วนนี้ยังแก้ไขได้แม้ใบงานปิดแล้ว (เซอร์วิส / ประกัน)
                      </p>
                    )}
                    <ExtrasSection
                      t={t}
                      extraOptions={options.extra_options}
                      setExtraOptions={opt('extra_options')}
                      slideTypes={options.slide_types}
                      stock={stock}
                      toggleExtra={toggleExtra}
                      updateExtraDetail={updateExtraDetail}
                      saveExtraDetail={saveExtraDetail}
                      setSlideType={setSlideType}
                      updateSlideLeg={updateSlideLeg}
                      shareLink={shareLink}
                      insurance={
                        // A policy is a child row of a saved ticket, like a visit.
                        isNew || !insuranceAction
                          ? undefined
                          : () => (
                              <InsuranceSection
                                t={t}
                                // Server-owned: from initialTicket, not the draft.
                                policies={initialTicket.insurancePolicies ?? []}
                                forPlate={initialTicket.insuranceForPlate ?? []}
                                plans={insurancePlans}
                                technicians={options.technicians}
                                canDelete={canDo('list.delete')}
                                onSave={saveInsurancePolicy}
                                onDelete={deleteInsurancePolicy}
                                onPrint={printInsuranceReceipt}
                                payAccounts={payAccounts}
                                attachmentUrlAction={attachmentUrlAction}
                                onPrintClaim={printInsuranceClaim}
                              />
                            )
                      }
                      claimVisits={
                        /*
                        งานเคลมประกัน (0067) — the way in that does not go through
                        Service. A claim is not always part of a service and a
                        car may hold cover with no Service package at all, so
                        this sits under ประกัน, where the cover is.
                      */
                        isNew || !serviceVisitAction || carPolicies.length === 0
                          ? undefined
                          : () => (
                              <ServiceVisitsSection
                                t={t}
                                claimOnly
                                // Server-owned: from initialTicket, not the draft.
                                visits={initialTicket.serviceVisits ?? []}
                                visitsForPlate={initialTicket.serviceVisitsForPlate ?? 0}
                                entitled={0}
                                technicians={options.technicians}
                                setTechnicians={opt('technicians')}
                                currentUserName={currentUserName}
                                filmProduct={initialTicket.serviceVisits?.[0]?.filmProduct ?? ''}
                                assignedTechnicians={t.techByCategory?.['ฟิล์มกันรอย'] ?? []}
                                canDelete={canDo('list.delete')}
                                onSave={saveServiceVisit}
                                onDelete={deleteServiceVisit}
                                onPrint={printServiceSheet}
                                policies={carPolicies}
                              />
                            )
                      }
                      serviceVisits={
                        // A visit is a child row of a saved ticket, so there is
                        // nothing for it to hang off until the ticket has an id.
                        isNew || !serviceVisitAction
                          ? undefined
                          : ({ entitled, filmProduct, assignedTechnicians, schedule }) => (
                              <ServiceVisitsSection
                                t={t}
                                // Server-owned: from initialTicket, not the draft.
                                visits={initialTicket.serviceVisits ?? []}
                                visitsForPlate={initialTicket.serviceVisitsForPlate ?? 0}
                                entitled={entitled}
                                technicians={options.technicians}
                                setTechnicians={opt('technicians')}
                                currentUserName={currentUserName}
                                filmProduct={filmProduct}
                                assignedTechnicians={assignedTechnicians}
                                canDelete={canDo('list.delete')}
                                onSave={saveServiceVisit}
                                onDelete={deleteServiceVisit}
                                onPrint={printServiceSheet}
                                schedule={schedule}
                                policies={carPolicies}
                              />
                            )
                      }
                    />
                    {/* Its own save: the ticket-wide one is gone while locked. */}
                    {locked && extrasAction && (
                      <div className="flex items-center gap-3 mt-3">
                        <button
                          onClick={saveExtras}
                          disabled={savingExtras}
                          className="btn-primary rounded-xl px-4 py-2 text-sm font-semibold flex items-center gap-2"
                          style={{ opacity: savingExtras ? 0.7 : 1 }}
                        >
                          <i
                            className={`fa-solid ${savingExtras ? 'fa-spinner fa-spin' : 'fa-floppy-disk'}`}
                          ></i>
                          {savingExtras ? 'กำลังบันทึก...' : 'บันทึกข้อมูลเพิ่มเติม'}
                        </button>
                        {/* On section 2's items fill (#EAF4F2), where #4C7A3E
                          is 4.50:1 — see InsuranceSection. */}
                        {extrasSaved && (
                          <span className="text-xs" style={{ color: '#3F6B33' }}>
                            <i className="fa-solid fa-circle-check mr-1"></i>บันทึกแล้ว
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </FormSection>
            </div>

            <div className="min-w-0 xl:col-start-1 xl:row-start-2">
              <div data-guard="form" style={guard} aria-disabled={locked || undefined}>
                <FormSection
                  step={3}
                  title="การชำระเงิน"
                  icon="fa-money-bill-wave"
                  tone={SECTION_TONES.payment}
                >
                  <PaymentsSection
                    t={t}
                    shop={t.shop}
                    paymentMethods={paymentMethodOptions}
                    payAccounts={payAccounts}
                    attachmentUrlAction={attachmentUrlAction}
                    addPayment={addPayment}
                    removePayment={removePayment}
                    updatePayment={updatePayment}
                    total={total}
                    paid={paid}
                  />
                </FormSection>
              </div>

              {saveError && (
                <p
                  className="text-sm mb-3 px-3 py-2 rounded-lg"
                  style={{ background: '#FBEAEC', color: '#B23A48' }}
                  role="alert"
                >
                  <i className="fa-solid fa-triangle-exclamation mr-1.5"></i>
                  {saveError}
                </p>
              )}
              <div className="flex gap-3">
                <button
                  onClick={() => router.push(ticketsHref())}
                  className="btn-outline flex-1 rounded-2xl py-3 text-sm font-medium"
                >
                  {locked ? 'กลับไปรายการใบงาน' : 'ยกเลิก'}
                </button>
                {/* Saving a locked ticket would be refused by the database anyway;
                not offering the button is the honest version of that. */}
                {!locked && (
                  <button
                    onClick={save}
                    disabled={saving}
                    className="btn-primary flex-1 rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
                    style={{ opacity: saving ? 0.7 : 1 }}
                  >
                    <i
                      className={`fa-solid ${saving ? 'fa-spinner fa-spin' : 'fa-floppy-disk'}`}
                    ></i>
                    {saving ? 'กำลังบันทึก...' : 'บันทึกใบงาน'}
                  </button>
                )}
              </div>

              {!isNew && t.items.some((i) => i.sold) && canDo('list.printSheet') && (
                <div className="flex gap-3 mt-3">
                  <button
                    onClick={() => void doPrint('job')}
                    className="btn-outline flex-1 rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <i className="fa-solid fa-print"></i> ใบงานติดตั้ง
                  </button>
                  <button
                    onClick={() => void doPrint('sale')}
                    className="btn-outline flex-1 rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <i className="fa-solid fa-print"></i> ใบงานขาย
                  </button>
                </div>
              )}
              {!isNew &&
                t.items.some((i) => i.sold) &&
                canDo('list.printSheet') &&
                t.extras?.['นอกสถานที่']?.checked && (
                  <button
                    onClick={() => void doPrint('offsite')}
                    className="btn-outline w-full mt-3 rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <i className="fa-solid fa-print"></i> ใบงานนอกสถานที่
                  </button>
                )}
              {!isNew && !locked && canDo('list.delete') && deleteAction && (
                <button
                  onClick={remove}
                  disabled={deleting}
                  className="btn-outline w-full mt-3 rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
                  style={{ color: '#B23A48', borderColor: '#B23A48', opacity: deleting ? 0.7 : 1 }}
                >
                  <i className={`fa-solid ${deleting ? 'fa-spinner fa-spin' : 'fa-trash'}`}></i>
                  {deleting ? 'กำลังลบ...' : 'ลบใบงาน'}
                </button>
              )}
              {!isNew && (
                <FormSection
                  step={4}
                  title="ออกเอกสารทางการเงิน"
                  icon="fa-file-invoice"
                  tone={SECTION_TONES.document}
                >
                  <div className="flex gap-1.5 mb-2.5">
                    {['ใบเสนอราคา', TAX_DOC_TYPE, 'ใบเสร็จรับเงิน'].map((dt) => {
                      const off = dt === TAX_DOC_TYPE && taxDocBlocked;
                      return (
                        <button
                          key={dt}
                          onClick={() => changeDocType(dt)}
                          disabled={off}
                          title={off ? taxBlockedReason : undefined}
                          className="text-xs px-2.5 py-1.5 rounded-full font-semibold flex-1 flex items-center justify-center gap-1"
                          style={{
                            background: docType === dt ? '#2563EB' : '#fff',
                            color: docType === dt ? '#fff' : '#1D4ED8',
                            opacity: off ? 0.45 : 1,
                            cursor: off ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {off && <i className="fa-solid fa-lock text-[10px]"></i>}
                          {dt}
                        </button>
                      );
                    })}
                  </div>
                  {taxDocBlocked && (
                    <p
                      className="text-xs mb-2.5 flex items-start gap-1.5"
                      style={{ color: '#8A5A12' }}
                    >
                      <i className="fa-solid fa-lock mt-0.5"></i>
                      <span>{taxBlockedReason}</span>
                    </p>
                  )}
                  {/*
                บัญชีรับชำระ (ร้านขอ 21 ก.ย. 2569) — which of this branch's
                แหล่งเงิน the quotation tells the customer to pay into. Only on a
                quotation: a receipt records what was paid and how, it does not
                ask for money.
              */}
                  {docType === 'ใบเสนอราคา' && (
                    <div className="mb-2.5">
                      <label className="text-xs" style={{ color: '#1D4ED8' }}>
                        บัญชีรับชำระ (พิมพ์ในใบเสนอราคา)
                      </label>
                      <select
                        aria-label="บัญชีรับชำระ"
                        value={payToAccountId ?? ''}
                        onChange={(e) =>
                          void choosePayAccount(e.target.value ? Number(e.target.value) : null)
                        }
                        className="field w-full text-xs px-2.5 py-1.5"
                      >
                        <option value="">ไม่ระบุ</option>
                        {shopPayAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {payAccountLine(a)}
                          </option>
                        ))}
                      </select>
                      {payAccountError && (
                        <p className="text-xs mt-1" style={{ color: '#B23A48' }}>
                          {payAccountError}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="mb-2.5">
                    <label className="text-xs" style={{ color: '#1D4ED8' }}>
                      ชื่อลูกค้าในเอกสาร
                    </label>
                    <input
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder={t.customer}
                      className="field w-full text-xs px-2.5 py-1.5"
                    />
                  </div>
                  {/*
                ข้อมูลนิติบุคคล shows for a tax invoice, and for any document going
                out under the shop's own company name and tax id — a ใบเสร็จรับเงิน
                made out to a company still needs the company on it, and at a
                branch that cannot issue a tax invoice there was nowhere to type it.
              */}
                  {(docType === TAX_DOC_TYPE || showCompanyInfo) && (
                    <div className="mb-2.5 rounded-lg p-2.5" style={{ background: '#fff' }}>
                      <p className="text-xs font-medium mb-2" style={{ color: '#1D4ED8' }}>
                        ข้อมูลนิติบุคคล
                      </p>
                      {corporateBuyers.length > 0 && (
                        <select
                          onChange={(e) => {
                            const b = corporateBuyers.find((x) => x.name === e.target.value);
                            if (b) {
                              setBuyerName(b.name);
                              setBuyerAddress(b.address);
                              setBuyerTaxId(b.taxId);
                            }
                          }}
                          defaultValue=""
                          className="field w-full text-xs px-2.5 py-1.5 mb-2"
                        >
                          <option value="" disabled>
                            เลือกจากที่บันทึกไว้...
                          </option>
                          {corporateBuyers.map((b) => (
                            <option key={b.name} value={b.name}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        value={buyerAddress}
                        onChange={(e) => setBuyerAddress(e.target.value)}
                        placeholder="ที่อยู่นิติบุคคล"
                        className="field w-full text-xs px-2.5 py-1.5 mb-2"
                      />
                      <input
                        value={buyerTaxId}
                        onChange={(e) => setBuyerTaxId(e.target.value)}
                        placeholder="เลขผู้เสียภาษี 13 หลัก"
                        className="field w-full text-xs px-2.5 py-1.5 mb-2"
                      />
                      <button
                        onClick={saveBuyer}
                        disabled={savingBuyer}
                        className="btn-outline w-full text-xs py-1.5 rounded-lg"
                        style={{
                          borderColor: '#2563EB',
                          color: '#1D4ED8',
                          opacity: savingBuyer ? 0.7 : 1,
                        }}
                      >
                        <i
                          className={`fa-solid ${savingBuyer ? 'fa-spinner fa-spin' : 'fa-floppy-disk'} mr-1.5`}
                        ></i>
                        {savingBuyer ? 'กำลังบันทึก...' : 'บันทึกข้อมูลนี้ไว้ใช้ครั้งถัดไป'}
                      </button>
                      {/* The button's whole promise is that this survives. Saying so
                      out loud is the difference between a saved buyer and one
                      that only looked saved. */}
                      {buyerSaveMsg && (
                        <p
                          className="text-xs mt-1.5"
                          role="status"
                          style={{ color: buyerSaveMsg.ok ? '#3F6B33' : '#B23A48' }}
                        >
                          <i
                            className={`fa-solid ${buyerSaveMsg.ok ? 'fa-circle-check' : 'fa-triangle-exclamation'} mr-1`}
                          ></i>
                          {buyerSaveMsg.text}
                        </p>
                      )}
                    </div>
                  )}
                  <label
                    className="flex items-center gap-2 text-xs mb-2.5 cursor-pointer"
                    style={{ color: '#1D4ED8' }}
                  >
                    <input
                      type="checkbox"
                      checked={showCompanyInfo}
                      onChange={(e) => setShowCompanyInfo(e.target.checked)}
                      className="w-3.5 h-3.5"
                    />
                    แสดงชื่อนิติบุคคล/เลขผู้เสียภาษีของร้าน
                  </label>
                  <label
                    className="flex items-center gap-2 text-xs mb-2.5 cursor-pointer"
                    style={{ color: '#1D4ED8' }}
                  >
                    <input
                      type="checkbox"
                      checked={showDisclaimer}
                      onChange={(e) => setShowDisclaimer(e.target.checked)}
                      className="w-3.5 h-3.5"
                    />
                    แสดงข้อความแจ้งเตือนตรวจเช็ครอบคัน
                  </label>
                  <button
                    onClick={() => void issueDocument()}
                    disabled={docType === TAX_DOC_TYPE && taxDocBlocked}
                    className="w-full rounded-xl py-2 text-sm font-semibold flex items-center justify-center gap-2"
                    style={{
                      background: '#2563EB',
                      color: '#fff',
                      opacity: docType === TAX_DOC_TYPE && taxDocBlocked ? 0.45 : 1,
                    }}
                  >
                    <i className="fa-solid fa-print"></i> ออก{docType}
                  </button>
                </FormSection>
              )}
              {/*
            MEMO — นอกกรอบที่ถูกปิดตอนใบงานล็อก โดยตั้งใจ.

            ด่านล็อกกันไม่ให้ตัวเลขของใบงานที่ปิดไปแล้วขยับ MEMO ไม่ใช่ตัวเลข
            ของใบงาน และคำถามเรื่องงานที่ปิดไปแล้วก็ยังโทรเข้ามาอยู่ดี
            ฐานข้อมูลก็ไม่ได้กันไว้เหมือนกัน (0082)
          */}
              {/*
                การเบิกใช้ภายในที่ผูกกับใบงานนี้ (0093, ร้านแจ้ง 1 ธ.ค. 2569).

                อ่านอย่างเดียว การเบิกเกิดที่หน้าสต็อก ที่นี่คือการตอบคำถาม
                "ใบนี้มีของออกจากคลังไปด้วยไหม" ซึ่งก่อนหน้านี้ตอบไม่ได้เลย
                นอกจากไปไล่ดูประวัติการเบิกทั้งร้าน
              */}
              {withdrawals.length > 0 && (
                <div className="card p-4 mb-3">
                  <p className="text-sm font-semibold mb-2">
                    เบิกใช้ภายในสำหรับใบงานนี้
                    <span
                      className="text-xs font-normal ml-2"
                      style={{ color: 'var(--ink-faint)' }}
                    >
                      {withdrawals.length} รายการ
                    </span>
                  </p>
                  <div className="flex flex-col gap-2">
                    {withdrawals.map((w) => (
                      <div
                        key={w.id}
                        className="flex items-start justify-between gap-3 flex-wrap pb-2"
                        style={{ borderBottom: '1px solid var(--line)' }}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {w.item} <span style={{ color: '#B23A48' }}>-{w.qty}</span>
                          </p>
                          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                            {w.type} &middot; {w.by} &middot; {w.date}
                          </p>
                          {w.reason && <p className="text-xs mt-0.5">{w.reason}</p>}
                        </div>
                        <span
                          className="text-xs flex-shrink-0"
                          style={{ color: 'var(--ink-soft)' }}
                        >
                          {w.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {memoAddAction && memoDeleteAction && (
                <MemoSection
                  /*
                Server-owned: จาก initialTicket ไม่ใช่ draft — เหมือนใบเซอร์วิส
                ร่างในฟอร์มถูกหว่านครั้งเดียวตอนเปิดหน้า มันจึงไม่มีวันรู้จัก
                ข้อความที่เพิ่งส่งไป หรือที่คนอื่นส่งเข้ามาระหว่างนี้
              */
                  memos={initialTicket.memos ?? []}
                  ticketId={initialTicket.id}
                  currentUserId={currentUserId}
                  canDeleteAny={canDeleteAnyMemo}
                  disabled={isNew}
                  disabledNote="บันทึกใบงานก่อน แล้วจึงเขียน MEMO ได้"
                  onAdd={memoAddAction}
                  onDelete={memoDeleteAction}
                  onDone={() => router.refresh()}
                />
              )}
              {/*
            ข้อมูลของช่าง sits at the very bottom, below the financial-document
            block. The ticket is filled top-to-bottom by whoever is with the
            customer — vehicle, products, extras, money, paperwork — and the
            technician block (QC photos, install confirmation, actual
            quantities) is worked on later, usually by someone else. Several
            roles open this screen; none of them should have to scroll past a
            section that is not theirs.
          */}
              <div
                id="tech-section"
                data-guard="tech"
                style={
                  techFrozen
                    ? { pointerEvents: 'none', opacity: 0.65, userSelect: 'text' }
                    : undefined
                }
                aria-disabled={techFrozen || undefined}
              >
                <FormSection
                  step={5}
                  title="ข้อมูลของช่าง"
                  icon="fa-user-gear"
                  tone={SECTION_TONES.tech}
                  hint="(แยกตามชนิดสินค้า เพราะแต่ละชนิดใช้ช่างคนละคนและตัดสต็อกต่างกัน)"
                >
                  <TechSection
                    t={t}
                    stock={stock}
                    attachmentUrlAction={attachmentUrlAction}
                    field={field}
                    technicians={options.technicians}
                    setTechnicians={opt('technicians')}
                    updateActualQty={updateActualQty}
                    updateReworkQty={updateReworkQty}
                    confirmInstall={confirmInstall}
                    shareQcAlbum={shareQcAlbum}
                    shopName={shopName}
                  />
                  {techOpen && (
                    <p
                      className="text-xs mt-1 flex items-start gap-1.5"
                      style={{ color: '#4C7A3E' }}
                    >
                      <i className="fa-solid fa-lock-open mt-0.5"></i>
                      <span>
                        ยังกรอกข้อมูลของช่างได้แม้ใบงานปิดแล้ว —{' '}
                        {reworkTicked(t.extras)
                          ? 'ใบงานนี้ติ๊ก "แก้งาน" ไว้ จึงแก้จำนวนสินค้าที่ใช้จริงได้อีกครั้ง'
                          : 'ยังกรอกจำนวนสินค้าที่ใช้จริงไม่ครบ'}{' '}
                        (ราคาและการรับเงินยังล็อกอยู่)
                      </span>
                    </p>
                  )}
                  {/* Its own save: the ticket-wide one is gone while locked. */}
                  {techOpen && techAction && (
                    <div className="flex items-center gap-3 mt-3">
                      <button
                        onClick={saveTech}
                        disabled={savingTech}
                        className="btn-primary rounded-xl px-4 py-2 text-sm font-semibold flex items-center gap-2"
                        style={{ opacity: savingTech ? 0.7 : 1 }}
                      >
                        <i
                          className={`fa-solid ${savingTech ? 'fa-spinner fa-spin' : 'fa-floppy-disk'}`}
                        ></i>
                        {savingTech ? 'กำลังบันทึก...' : 'บันทึกข้อมูลของช่าง'}
                      </button>
                      {techSaved && (
                        <span
                          className="text-xs font-semibold flex items-center gap-1.5"
                          style={{ color: '#4C7A3E' }}
                        >
                          <i className="fa-solid fa-circle-check"></i>บันทึกแล้ว
                        </span>
                      )}
                    </div>
                  )}
                </FormSection>
              </div>
            </div>
          </div>
        </div>

        <PrintJobSheet
          t={t}
          printMode={printMode}
          currentUserName={currentUserName}
          shopName={shopName}
          shopInfo={shopInfo}
          stock={stock}
          extraOptions={options.extra_options}
          total={total}
          paid={paid}
          docType={docType}
          buyerName={buyerName}
          buyerTaxId={buyerTaxId}
          buyerAddress={buyerAddress}
          showCompanyInfo={showCompanyInfo}
          showDisclaimer={showDisclaimer}
          payToAccount={payToAccount}
          serviceVisit={printVisit}
          insurancePolicy={printPolicy}
          insuranceClaim={printClaim}
          technicianOptions={options.technicians}
        />
      </div>
      <SavedToast message={saved} onDone={() => setSaved(null)} />
    </OptionManageProvider>
  );
}
