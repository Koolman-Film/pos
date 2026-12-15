'use client';

import { useState } from 'react';
import { ThaiDateInput } from '@/components/ui/ThaiDateInput';
import { createPortal, flushSync } from 'react-dom';

import { ProductPicker, type ProductOption } from '@/components/ui/ProductPicker';
import { SavedToast } from '@/components/ui/SavedToast';
import { ShopButtons } from '@/components/ui/ShopButtons';
import { OptionManageProvider } from '@/components/ui/optionManage';
import {
  fmt,
  fmtQty,
  fmtThaiDateLong,
  fmtThaiDayString,
  shopDayKey,
  thaiBahtText,
} from '@/lib/domain/format';
import { useIsMounted } from '@/lib/hooks/useIsMounted';
import { confirmDiscardIfDirty, useUnsavedChangesGuard } from '@/lib/hooks/useUnsavedChangesGuard';
import {
  orderTotal,
  orderPaid,
  orderReported,
  PAYMENT_BOUNCED,
  PAYMENT_RECEIVED,
  PAYMENT_REPORTED,
  ADJUSTMENT_APPROVED,
  ADJUSTMENT_PENDING,
  ADJUSTMENT_REJECTED,
  isApprovedAdjustment,
  orderPendingAdjustments,
  returnUnitPrice,
} from '@/lib/domain/orders';
import { dateInputValue, todayValue } from '@/lib/domain/now';
import { newPaymentUid } from '@/lib/domain/paymentUid';
import { deliveryProgress, fullyDelivered } from '@/lib/domain/deliveries';
import { scheduleStatus, scheduleTotal } from '@/lib/domain/installments';
import {
  defaultPayMethod,
  LEGACY_METHOD_SUFFIX,
  payableAccounts,
  payAccountLine,
  type PayAccount,
} from '@/lib/domain/payAccount';
import { uploadAttachments, discardAttachments } from '@/lib/storage/attachments';
import { bankOptions } from '@/lib/domain/banks';
import { toSellingUnits, toSubUnits, unitLabelOf, unitSizeOf } from '@/lib/domain/unitSize';
import { AttachmentField } from '@/components/ui/AttachmentField';
import { AttachmentLinks } from '@/components/ui/AttachmentLinks';

import { CustomerPicker } from './CustomerPicker';
import { SalesPersonPicker } from './SalesPersonPicker';
import {
  customerName,
  customerPurchasedProducts,
  shopName,
  DEFAULT_WS_STATUS,
  type Shop,
  type SalesPerson,
  type WsCustomer,
  type WsDelivery,
  type WsInstallment,
  type WsOrder,
  type WsPayment,
  type WsShopInfo,
  type WsStatusMap,
  type WsPrintMode,
  type WsStockItem,
} from './types';

/*
  แผงรายการสินค้า และแผงการคืนสินค้า.

  These two are where a PO is actually built, and on a long form they read as
  two more headings among six. A tinted panel with a coloured spine lifts each
  one off the page, and the two colours differ so the eye can tell "สินค้าที่
  ขายไป" from "ของที่รับคืนมา" without reading either heading.

  Colours picked from the ones this screen has NOT already spent on meaning:
  red is a discount awaiting approval or a debt, amber is money reported but
  not confirmed, green is money received. Blue and violet are free, so neither
  panel accidentally reads as a warning.

  Both live in `globals.css` with a dark-mode pair: the light hues measure
  under 3:1 on the dark ground, and a 7% tint on it is invisible.
*/
const PANEL = {
  items: { spine: 'var(--panel-goods)', tint: 'var(--panel-goods-soft)' },
  returns: { spine: 'var(--panel-return)', tint: 'var(--panel-return-soft)' },
} as const;

/** The shared shape: a tinted box with a thicker spine down its left edge. */
const panelStyle = (p: { spine: string; tint: string }): React.CSSProperties => ({
  background: p.tint,
  border: '1px solid var(--line)',
  borderLeft: `3px solid ${p.spine}`,
});

/**
 * Ported from reference/v0.4/finnix-film.html:2690-2967.
 *
 * Editing stays entirely client-side against a local draft `o` (exactly as the
 * prototype did); persistence and the capability-gated status transitions are
 * delegated to the optional server-action props supplied by
 * `app/(app)/wholesale/[id]/page.tsx`:
 *   - `onSaveOrder`     persists the whole PO (and redirects back to the list).
 *   - `onApprovePrice`  / `onRejectPrice` — gated by `wholesale.priceApproval`.
 *   - `onMarkBadDebt`   — gated by `wholesale.badDebt`.
 * Per correction C2 those server actions re-check the capability on the server;
 * the `canDo(...)` gates here only hide the controls. When the actions are
 * omitted (isolated unit test), the buttons fall back to the prototype's
 * local-only state change so the component still works standalone.
 *
 * Everything except `order` is optional so the component can be rendered bare
 * (see the Step-3 component test).
 */
/** ขายส่งออกสี่ใบนี้ ไม่มีใบกำกับภาษี — ยืนยันกับร้านแล้ว. */
const DOCS: {
  key: Exclude<WsPrintMode, null | 'label'>;
  label: string;
  icon: string;
  /** Why the button is off, shown only while it is. */
  blocked: string;
}[] = [
  {
    key: 'invoice',
    label: 'ใบแจ้งหนี้',
    icon: 'fa-file-lines',
    blocked: 'ต้องบันทึก PO ก่อนจึงจะออกใบแจ้งหนี้ได้',
  },
  {
    key: 'delivery',
    label: 'ใบส่งของ',
    icon: 'fa-truck-fast',
    blocked: 'ต้องมีรายการสินค้าก่อนจึงจะออกใบส่งของได้',
  },
  {
    key: 'ret',
    label: 'ใบรับคืนสินค้า',
    icon: 'fa-rotate-left',
    blocked: 'ต้องบันทึกการคืนสินค้าก่อนจึงจะออกใบรับคืนได้',
  },
  {
    key: 'receipt',
    label: 'ใบเสร็จรับเงิน',
    icon: 'fa-receipt',
    blocked: 'ต้องมีการรับชำระเงินก่อนจึงจะออกใบเสร็จรับเงินได้',
  },
];

export function WholesaleDetail({
  order,
  canDo,
  caps,
  customers = [],
  stock = [],
  orders = [],
  payAccounts = [],
  shopInfo = {},
  wsStatuses = DEFAULT_WS_STATUS,
  shops = [],
  salesPeople = [],
  staffNames,
  isNew = false,
  onSaveOrder,
  onApprovePrice,
  onRejectPrice,
  onMarkBadDebt,
  onDeleteOrder,
  onRecordDelivery,
  onSaveDelivery,
  onDeleteDelivery,
  onConfirmPayment,
  onConfirmReturn,
  onBouncePayment,
  onApproveAdjustment,
  onRejectAdjustment,
  onSaveCustomer,
  onSaveSalesPerson,
  onBack,
  onSaved,
  attachmentUrlAction,
}: {
  order: WsOrder;
  /**
   * Capability check. Pass a function directly (as the prototype and the unit
   * test do) or a serializable `caps` map from a Server Component — the page
   * cannot hand a closure across the server/client boundary. When both are
   * absent every capability is denied.
   */
  canDo?: (capabilityKey: string) => boolean;
  caps?: Record<string, boolean>;
  customers?: WsCustomer[];
  stock?: WsStockItem[];
  orders?: WsOrder[];
  paymentMethods?: string[];
  /** แหล่งเงินของทุกสาขาที่ผู้ใช้เข้าถึงได้ — the บัญชีรับชำระ picker (0062). */
  payAccounts?: PayAccount[];
  shopInfo?: Record<string, WsShopInfo>;
  wsStatuses?: WsStatusMap;
  shops?: Shop[];
  /** ชื่อพนักงานตาม auth id — ใช้แปลง `price_decided_by` ให้อ่านออก. */
  staffNames?: Record<string, string>;
  /** พนักงานขายของทุกสาขาที่ผู้ใช้เข้าถึงได้ — filtered to `o.shop` in the picker. */
  salesPeople?: SalesPerson[];
  /**
   * ขอลิงก์เปิดไฟล์ที่แนบไว้ — bucket เป็นแบบส่วนตัว จึงเปิดตรง ๆ ไม่ได้ (0086).
   *
   * ไม่ส่งมา (เช่นในเทสต์) ชื่อไฟล์จะยังแสดงอยู่ แต่กดไม่ได้ ดีกว่าปุ่มที่กดแล้ว
   * ไม่เกิดอะไรขึ้น
   */
  attachmentUrlAction?: (path: string) => Promise<{ url?: string; error?: string }>;
  isNew?: boolean;
  onBack?: () => void;
  /**
   * บันทึก PO สำเร็จแล้ว — หน้าเพจจัดการเรื่องเส้นทางต่อ.
   *
   * ใบใหม่: เปลี่ยน URL ไปที่เลขที่จริง · ใบเดิม: โหลดข้อมูลฝั่งเซิร์ฟเวอร์ใหม่
   * เพื่อให้แถวที่เพิ่งบันทึกกลายเป็นแถวที่อนุมัติได้
   *
   * อยู่เป็น prop เพราะคอมโพเนนต์นี้ถูกเรนเดอร์เปล่า ๆ ในเทสต์ จึงเรียก
   * `useRouter` เองไม่ได้ เหมือนเหตุผลเดียวกับ `onBack`
   */
  onSaved?: (id: string, isNew: boolean) => void;
  /**
   * บันทึก PO. คืน id กลับมา เพื่อให้ใบใหม่เปลี่ยน URL เป็นเลขที่จริงได้
   * — ไม่คืนอะไรมาก็ยังบันทึกได้ตามปกติ แค่ข้อความยืนยันจะไม่มีเลขที่ต่อท้าย
   */
  onSaveOrder?: (
    order: WsOrder,
    isNew: boolean,
  ) => Promise<{ ok?: boolean; id?: string } | void> | void;
  onApprovePrice?: (orderId: string) => Promise<void> | void;
  onRejectPrice?: (orderId: string) => Promise<void> | void;
  onMarkBadDebt?: (orderId: string) => Promise<void> | void;
  /** ลบ PO — gated by `wholesale.delete`. Absent in the bare unit test. */
  onDeleteOrder?: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  /**
   * บันทึกการจัดส่ง — called when ใบส่งของ is issued for the first time.
   *
   * Separate from `onSaveOrder` because it is not an edit the user typed: it
   * is the consequence of issuing the document, and it must land even if the
   * PO has no other unsaved changes.
   *
   * ข้อมูลการจัดส่งและหลักฐานเป็นของบังคับ (migration 0055): this transition is
   * also the one that takes the stock off the shelf and starts the revenue
   * clock, and a bare date settles nothing when a customer says the goods
   * never came. `attachments` are storage paths, already uploaded.
   */
  onRecordDelivery?: (
    orderId: string,
    deliveredAt: string,
    deliveryNote: string,
    attachments: string[],
  ) => Promise<{ ok: boolean; error?: string }>;
  /**
   * บันทึกรอบส่งของ พร้อมจำนวนที่ส่งจริงของแต่ละรายการ (migration 0077).
   *
   * ใช้แทน `onRecordDelivery` เมื่อมี — PO ใบเดียวส่งหลายรอบได้ และแต่ละรอบมี
   * วันที่ หลักฐาน และจำนวนของตัวเอง. `onRecordDelivery` ยังอยู่สำหรับผู้เรียก
   * ที่ยังส่งครั้งเดียวจบ (และชุดทดสอบเดิม)
   */
  onSaveDelivery?: (input: {
    orderId: string;
    uid: string;
    date: string;
    note: string;
    attachments: string[];
    items: { uid: string; name: string; qty: number }[];
  }) => Promise<{ ok: boolean; error?: string }>;
  /** ลบรอบส่งของที่บันทึกผิด — gated by `wholesale.updateStatus` (0077). */
  onDeleteDelivery?: (deliveryId: number) => Promise<{ ok: boolean; error?: string }>;
  /**
   * ยืนยันว่าเงินเข้าจริง — gated by `wholesale.confirmPayment` (migration 0048).
   *
   * Not part of `onSaveOrder`: a sale may edit and save this PO all day, and
   * none of those saves may turn a cheque in the drawer into money. The
   * database refuses it too — the save function copies the confirmed state
   * forward and ignores whatever the browser claims about it.
   */
  onConfirmPayment?: (
    orderId: string,
    uid: string,
    clearedOn: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  /**
   * ยืนยันว่าได้รับสินค้าคืนแล้ว — และคืนของเข้าชั้น (migration 0054).
   *
   * Recording that a customer WILL return something and having it back on the
   * rack are two different facts, days apart, and only the second may move the
   * count. Gated by `wholesale.updateStatus` in the database.
   */
  onConfirmReturn?: (
    orderId: string,
    uid: string,
    receivedOn: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  /** บันทึกเช็คเด้ง — same capability; the debt returns on its own. */
  onBouncePayment?: (
    orderId: string,
    uid: string,
    bouncedOn: string,
    note: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  /**
   * อนุมัติ/ปฏิเสธการปรับราคา — gated by `wholesale.priceApproval` (0050).
   *
   * The same key that approves a below-standard price, because it is the same
   * decision about the same money. Not part of `onSaveOrder`: saving the PO
   * records the request, and the database refuses to let a save carry an
   * approval with it.
   */
  onApproveAdjustment?: (
    orderId: string,
    uid: string,
    approvedOn: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRejectAdjustment?: (
    orderId: string,
    uid: string,
    note: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveCustomer?: (input: {
    id?: number;
    name: string;
    phone: string;
    address: string;
  }) => Promise<number> | number;
  /**
   * เพิ่ม/แก้ไขพนักงานขาย — gated by `options.manage` (migration 0053).
   *
   * On the PO form rather than a settings page: the moment somebody notices
   * the phone is missing is the moment they are filling in a PO, and sending
   * them elsewhere to fix it means the PO gets saved without it.
   */
  onSaveSalesPerson?: (input: {
    id?: number;
    shop: string;
    name: string;
    phone: string;
    userId?: string | null;
  }) => Promise<{ ok: boolean; error?: string; name?: string }>;
  /**
   * Persists วิธีชำระเงิน. Without it the picker only edits React state, so a
   * method added here was gone on the next load.
   */
  updateOptionListAction?: (
    listKey: string,
    values: string[],
  ) => Promise<{ ok: boolean; error?: string }>;
}) {
  const can = canDo ?? ((k: string) => !!caps?.[k]);
  const [o, setO] = useState<WsOrder>(order);
  const mounted = useIsMounted();
  /*
    เอกสารขายส่ง สี่ใบ.

    ขายส่งไม่ออกใบกำกับภาษี — ใบแจ้งหนี้ ใบส่งของ ใบรับคืนสินค้า ใบเสร็จรับเงิน
    เท่านั้น. Two of them are also the accounting events: issuing a ใบส่งของ IS
    the delivery, which is when a wholesale sale is earned, and a ใบรับคืนสินค้า
    IS the return.
  */
  const [printMode, setPrintMode] = useState<WsPrintMode>(null);
  /*
    บันทึกการจัดส่งเสร็จแล้ว รอกดพิมพ์ใบส่งของ (ร้านแจ้ง 15 ธ.ค. 2569).

    การบันทึกรอบจัดส่งต้อง `await` เซิร์ฟเวอร์ก่อน และ Safari บน iPhone ทิ้ง
    คำสั่งพิมพ์ที่ตามหลัง await ไปเงียบ ๆ (เหตุผลเต็ม: lib/print/userGesture.ts)
    จึงเปลี่ยนเป็นบอกให้กด "ใบส่งของ" อีกครั้ง — และธงนี้ทำให้การกดครั้งนั้น
    พิมพ์เลย ไม่ใช่เปิดกล่องบันทึกการจัดส่งซ้ำ ซึ่งเป็นสิ่งที่จะเกิดเมื่อยัง
    ส่งไม่ครบ
  */
  const [deliveryIssued, setDeliveryIssued] = useState(false);

  const isDirty = JSON.stringify(o) !== JSON.stringify(order);
  useUnsavedChangesGuard(isDirty, 'มีข้อมูลใน PO นี้ที่ยังไม่ได้บันทึก');

  /*
    วาดใบที่จะพิมพ์ด้วย `flushSync` แล้วสั่งพิมพ์ในจังหวะเดียวกับนิ้วที่แตะ
    ไม่ใช่ `setTimeout` — บน iPhone คำสั่งที่หลุดจังหวะจะถูกทิ้งเงียบ ๆ
    (เหตุผลเต็ม: lib/print/userGesture.ts)
  */
  function doPrint(mode: Exclude<WsPrintMode, null>) {
    flushSync(() => setPrintMode(mode));
    window.print();
  }

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** "บันทึกแล้ว" — ตั้งเมื่อบันทึกสำเร็จ แล้วข้อความลบตัวเองทิ้ง */
  const [saved, setSaved] = useState<string | null>(null);

  /**
   * ลบ PO — into ถังขยะ, not gone. The PO keeps its number so it cannot be
   * handed out twice, and the goods it took go back on the shelf.
   *
   * The unsaved-changes guard is cleared first: leaving the page would
   * otherwise ask whether to discard edits to a PO that no longer exists.
   */
  async function deleteOrder() {
    if (!onDeleteOrder) return;
    const paid = orderPaid(o);
    if (
      !window.confirm(
        `ลบ ${o.id}?` +
          '\n\nPO จะถูกย้ายไปถังขยะ ไม่แสดงในรายการและไม่ถูกนับในยอดขายอีก ' +
          'สินค้าที่ตัดสต็อกไปแล้วจะถูกคืนเข้าสต็อก แอดมินกู้คืนได้ภายหลัง' +
          (paid > 0 ? `\n\nPO นี้มีการรับเงินแล้ว ${fmt(paid)} บาท` : ''),
      )
    ) {
      return;
    }
    setDeleteError(null);
    try {
      const res = await onDeleteOrder(o.id);
      if (!res?.ok) {
        setDeleteError(res?.error || 'ลบ PO ไม่สำเร็จ');
        return;
      }
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'ลบ PO ไม่สำเร็จ');
      return;
    }
    // Router-free, like goBack: this component is unit tested rendered bare.
    window.__hasUnsavedFormChanges = false;
    if (onBack) onBack();
    else if (typeof window !== 'undefined') window.location.assign('/wholesale');
  }

  async function save() {
    /*
      เซลล์เจ้าของยอดขาย (migration 0057).

      In a branch with a sales team a PO must be credited to someone — an
      unassigned sale drops out of every rep's total and the documents print
      nobody to call. The database refuses it; saying so here keeps the person
      on the form with their PO intact instead of on an error page. A PO saved
      before the rule, still unassigned, may be edited as it is.
    */
    const wasAssigned = !!(order.salesBy ?? '').trim();
    if (branchSales.length > 0 && !(o.salesBy ?? '').trim() && (isNew || wasAssigned)) {
      setSaveError(
        'เลือกพนักงานขายเจ้าของยอดขายก่อนบันทึก PO — ถ้าเปิดแทนคนอื่น ให้เลือกชื่อเซลล์เจ้าของลูกค้า',
      );
      return;
    }
    /*
      เหตุผลของการปรับราคา เป็นของบังคับ (ร้านขอ 8 ธ.ค. 2569).

      ตั้งแต่ช่องกรอกเปลี่ยนเป็น "ยอดใหม่ที่จะเรียกเก็บ" ตัวเลขส่วนต่างก็ไม่ได้
      ผ่านมือใครอีก ระบบคิดให้เอง สิ่งเดียวที่เหลือให้คนอธิบายคือ "ทำไม" — และ
      มันคือสิ่งที่ผู้บริหารใช้ตัดสินใจอนุมัติ กับสิ่งที่คนเปิดใบย้อนหลังต้องอ่าน

      แถวที่ยอดไม่ขยับ ไม่บังคับ — มันคือแถวเปล่าที่ยังไม่ได้กรอก ไม่ใช่การ
      ปรับราคาที่ไม่มีเหตุผล
    */
    if (o.adjustments.some((a) => Number(a.amount) !== 0 && !(a.reason ?? '').trim())) {
      setSaveError(
        'ใส่เหตุผลของการปรับราคาให้ครบทุกรายการก่อนบันทึก — เป็นหลักฐานว่าทำไมเก็บไม่เท่ายอดเดิม',
      );
      return;
    }
    setSaveError(null);
    if (!onSaveOrder) return;
    const res = await onSaveOrder(o, isNew);
    /*
      บันทึกแล้วอยู่หน้าเดิม (ร้านขอ 8 ธ.ค. 2569).

      เดิม `saveOrder` จบด้วย redirect กลับหน้ารายการ จะทำงานกับ PO ใบเดิมต่อ
      ก็ต้องไปหามันใหม่ทุกครั้งที่บันทึก ตอนนี้หน้าอยู่ที่เดิม และข้อความบอกว่า
      บันทึกแล้ว พร้อมเลขที่ใบ จะได้รู้ว่าบันทึกใบไหนไป

      PO ใบใหม่เป็นกรณีเดียวที่ยังต้องเปลี่ยน URL — มันถูกเปิดที่ /wholesale/new
      และเพิ่งได้เลขที่จริง ถ้าไม่เปลี่ยน กดบันทึกอีกทีจะได้ใบที่สอง
      `onSavedNew` มาจากหน้าเพจ เพราะคอมโพเนนต์นี้เรนเดอร์เปล่า ๆ ในเทสต์
      จึงเรียก `useRouter` เองไม่ได้
    */
    const savedId = (res && 'id' in res ? res.id : '') || (isNew ? '' : o.id);
    window.__hasUnsavedFormChanges = false;
    setSaved(`บันทึก PO แล้ว${savedId ? ` · ${savedId}` : ''}`);
    if (savedId) onSaved?.(savedId, isNew);
  }

  // Discard edits and return to the list. Router-free (this component is unit
  // tested rendered bare, so it must not call `useRouter`); the page supplies
  // `onBack` for a soft navigation, otherwise fall back to a hard nav.
  function goBack() {
    // Confirm before throwing away edits, as the prototype does (:2743). The port
    // had only the beforeunload guard here, so the in-app back button silently
    // discarded a half-edited PO.
    if (
      !confirmDiscardIfDirty(
        isDirty,
        'มีข้อมูลใน PO นี้ที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้โดยไม่บันทึกหรือไม่?',
      )
    ) {
      return;
    }
    if (onBack) onBack();
    else if (typeof window !== 'undefined') window.location.assign('/wholesale');
  }

  function field<K extends keyof WsOrder>(k: K, v: WsOrder[K]) {
    setO({ ...o, [k]: v });
  }

  /**
   * Moving a new PO to another branch also moves which shelf it sells from.
   *
   * A product the new branch does not carry cannot be deducted from its stock
   * — the save would go through and the goods would never leave any shelf — so
   * those lines give up their product and keep their quantity, ready to be
   * pointed at the new branch’s equivalent. Lines the new branch does carry
   * are repriced to ITS price, because that is the price being sold at.
   */
  function changeShop(shopId: string) {
    const items = o.items.map((it) => {
      const match = stock.find((sk) => sk.shop === shopId && sk.name === it.name);
      if (!it.name) return it;
      if (!match) return { ...it, name: '', listPrice: 0, requestedPrice: 0 };
      return { ...it, listPrice: match.sellPrice, requestedPrice: match.sellPrice };
    });
    // Another branch's account cannot go on this branch's invoice (0062), nor
    // take this branch's money (0064): a payment on an account the new branch
    // does not have moves to its default instead of being carried across.
    const names = new Set(payableAccounts(payAccounts, shopId).map((a) => a.name));
    const fallback = defaultPayMethod(payAccounts, shopId);
    const payments = o.payments.map((p) => (names.has(p.method) ? p : { ...p, method: fallback }));
    setO({ ...o, shop: shopId, items, payments, payToAccountId: null });
  }
  function addItem() {
    setO({
      ...o,
      items: [
        ...o.items,
        // uid ตั้งแต่ตอนเพิ่ม ไม่ใช่ตอนบันทึก — รอบส่งของชี้มาที่คีย์นี้ (0077)
        { name: '', qty: 1, listPrice: 0, requestedPrice: 0, reason: '', uid: newPaymentUid() },
      ],
    });
  }
  /*
    ส่งไปแล้วเท่าไหร่ ต่อรายการ (0077).

    The rule lives in `lib/domain/deliveries.ts` because the database enforces
    the same one — this side only decides what to offer and what to show.
  */
  const progress = deliveryProgress(o.items, o.deliveries ?? []);
  const progressOf = (idx: number) => progress[idx];
  const stillOwed = progress.some((p) => p.remaining > 0);

  function updateItem(idx: number, k: keyof WsOrder['items'][number], v: string | number) {
    const items = [...o.items];
    items[idx] = { ...items[idx], [k]: v };
    setO({ ...o, items });
  }
  /*
    สินค้าที่สาขานี้ขายได้ ในรูปแบบที่ค้นหาได้.

    Same `ProductPicker` the ใบงาน form uses, for the same reason: a shop
    carrying 135+ products whose names share long prefixes cannot be scrolled
    through, and staff know the short name ("3M CRM 35") rather than the full
    one. Typing beats scrolling, and the picker still opens as a list when
    nothing is typed — so the old way of working is untouched.
  */
  const productOptions: ProductOption[] = stock
    .filter((st) => st.shop === o.shop)
    .map((st) => ({
      id: st.id,
      name: st.name,
      shortName: st.shortName,
      note: `คงเหลือ ${st.qty}`,
    }));

  function selectProduct(idx: number, name: string) {
    const match = stock.find((s) => s.shop === o.shop && s.name === name);
    const items = [...o.items];
    items[idx] = {
      ...items[idx],
      name,
      listPrice: match ? match.sellPrice : items[idx].listPrice,
      requestedPrice: match ? match.sellPrice : items[idx].requestedPrice,
    };
    setO({ ...o, items });
  }
  /*
    ชื่อย่อของสินค้าที่รับคืน.

    The return row is five fields wide, so its product box shows perhaps
    twenty characters of a name like "(ม้วน) ฟิล์มกรองแสง FINNIX Ceramic 40%
    (500)" — every option in the list reads identically and the person picking
    one is choosing blind. The short name is what tells them apart, so it goes
    first, exactly as it does in the item picker above.
  */
  const shortNameOf = (name: string) =>
    stock.find((st) => st.shop === o.shop && st.name === name)?.shortName ??
    stock.find((st) => st.name === name)?.shortName ??
    '';
  const returnLabel = (name: string) => {
    const short = shortNameOf(name);
    return short ? `${short} · ${name}` : name;
  };
  /*
    ม้วนละกี่ตารางฟุต ของสินค้าที่กำลังคืน (migration 0088).

    ร้านตั้งค่านี้ที่ตัวสินค้าในสต็อกครั้งเดียว แล้วแถวที่คืนก็ถามเป็นตารางฟุต
    ตรง ๆ ได้ — ซึ่งคือหน่วยที่ของจริงถูกวัดมาตอนรับคืน ส่วนที่ระบบเก็บยังเป็น
    หน่วยที่ขาย (ม้วน) เหมือนเดิม เงินกับสต็อกจึงไม่ต้องรู้จักตารางฟุตเลย

    หาจากสาขาของ PO ก่อน แล้วค่อยข้ามสาขา ตามแบบเดียวกับ `shortNameOf`: สินค้า
    ชื่อเดียวกันคือสินค้าตัวเดียวกัน และขนาดม้วนของมันไม่เปลี่ยนตามสาขา
  */
  const returnUnitOf = (name: string) => {
    const match =
      stock.find((st) => st.shop === o.shop && st.name === name) ??
      stock.find((st) => st.name === name);
    return { size: unitSizeOf(match), label: unitLabelOf(match) };
  };
  /*
    ยังมีแถวที่ต้องหารเองไหม.

    คำอธิบายวิธีหารควรโผล่เฉพาะตอนที่มันจำเป็น ถ้าสินค้าทุกแถวตั้งขนาดต่อหน่วย
    ไว้แล้ว ช่องกรอกถามเป็นตารางฟุตให้เองอยู่ และประโยคสอนหารก็กลายเป็นตัวหนังสือ
    ที่ขัดกับสิ่งที่อยู่ตรงหน้า
  */
  const someReturnsLackUnit = o.returns.some((r) => returnUnitOf(r.item).size === 0);

  const purchasedProducts = [
    ...new Set([
      ...o.items.map((it) => it.name).filter(Boolean),
      ...customerPurchasedProducts(o.customerId, orders),
    ]),
  ];

  /*
    ของที่คืน เลือกจาก "บรรทัด" ของใบนี้ก่อน (0080).

    ราคาที่คืนให้ต้องเป็นราคาที่ขายไปจริง และ PO ใบเดียวมีสินค้าชื่อเดียวกันสอง
    บรรทัดคนละราคาได้ — ขายล็อตเก่า 900 ล็อตใหม่ 700 การเลือกด้วยชื่ออย่างเดียว
    จึงคืนเงินผิดราคาเสมอ ราคาจะโผล่ในตัวเลือกเฉพาะตอนที่ชื่อซ้ำ เพราะนั่นคือ
    ตอนเดียวที่คนกรอกต้องตัดสินใจ

    ชื่อที่ลูกค้าเคยซื้อจาก PO ใบอื่นยังเลือกได้เหมือนเดิม — ของพวกนั้นไม่มี
    บรรทัดในใบนี้ให้ชี้ถึง และยอดของใบนี้ก็ไม่ได้ลดตามอยู่แล้ว
  */
  const nameCount = new Map<string, number>();
  for (const it of o.items) nameCount.set(it.name, (nameCount.get(it.name) ?? 0) + 1);

  const returnOptions = [
    ...o.items
      .filter((it) => it.name)
      .map((it, i) => ({
        value: `u:${it.uid || `idx${i}`}`,
        uid: it.uid ?? '',
        name: it.name,
        label:
          (nameCount.get(it.name) ?? 0) > 1
            ? `${returnLabel(it.name)} · ${fmt(it.requestedPrice)}`
            : returnLabel(it.name),
      })),
    ...purchasedProducts
      .filter((name) => !o.items.some((it) => it.name === name))
      .map((name) => ({ value: `n:${name}`, uid: '', name, label: returnLabel(name) })),
  ];

  /** ค่าที่ select ควรแสดง สำหรับรายการคืนที่มีอยู่แล้ว. */
  const returnValue = (r: WsOrder['returns'][number]) =>
    (r.itemUid && returnOptions.find((op) => op.uid === r.itemUid)?.value) || `n:${r.item}`;
  function addReturn() {
    setO({
      ...o,
      returns: [
        ...o.returns,
        // Dated today by default. A return typed with no date at all used to
        // be stamped with whenever the PO was next saved, which could be weeks
        // later and in the wrong month.
        {
          item: returnOptions[0]?.name || '',
          itemUid: returnOptions[0]?.uid || '',
          qty: 1,
          reason: '',
          date: dateInputValue(new Date()),
          uid: newPaymentUid(),
        },
      ],
    });
  }
  function updateReturn(idx: number, k: keyof WsOrder['returns'][number], v: string | number) {
    const returns = [...o.returns];
    returns[idx] = { ...returns[idx], [k]: v };
    setO({ ...o, returns });
  }
  /** ชื่อสินค้ากับบรรทัดที่มันมาจาก ต้องเปลี่ยนพร้อมกันเสมอ (0080). */
  function updateReturnFields(idx: number, fields: Partial<WsOrder['returns'][number]>) {
    const returns = [...o.returns];
    returns[idx] = { ...returns[idx], ...fields };
    setO({ ...o, returns });
  }
  /*
    ลบรายการสินค้า และลบรายการคืน.

    No confirmation, deliberately: this whole form is a draft until บันทึก PO,
    so a mis-click is undone by leaving without saving — and the unsaved-changes
    guard already stops that being silent. A confirm on every row would tax the
    common case (a line typed by mistake, deleted immediately) to protect one
    that is already protected.

    Stock follows on save: `saveOrder` compares the stored quantities with the
    saved ones, so removing a line that was already sold puts those rolls back
    on the shelf. Nothing extra is needed here.
  */
  function removeItem(idx: number) {
    setO({ ...o, items: o.items.filter((_, i) => i !== idx) });
  }
  function removeReturn(idx: number) {
    setO({ ...o, returns: o.returns.filter((_, i) => i !== idx) });
  }
  function addAdjustment() {
    setO({
      ...o,
      adjustments: [
        ...o.adjustments,
        {
          amount: 0,
          reason: '',
          date: dateInputValue(new Date()),
          uid: newPaymentUid(),
          status: ADJUSTMENT_PENDING,
        },
      ],
    });
  }
  function updateAdjustment(
    idx: number,
    k: keyof WsOrder['adjustments'][number],
    v: string | number,
  ) {
    const adjustments = [...o.adjustments];
    adjustments[idx] = { ...adjustments[idx], [k]: v };
    setO({ ...o, adjustments });
  }
  function removeAdjustment(idx: number) {
    setO({ ...o, adjustments: o.adjustments.filter((_, i) => i !== idx) });
  }
  /*
    ตารางงวดชำระ (0078).

    ตกลงกันตอนรับออร์เดอร์ เหมือนกำหนดชำระทั้งใบที่มันมาแทน — ยอดของแต่ละงวด
    ปล่อยให้ร้านกรอกเอง ไม่บังคับให้รวมเท่ายอด PO เพราะการปรับราคาหลังส่งของ
    (0051) ทำให้ยอดขยับได้เสมอ และกติกาที่บังคับให้เท่าจะกลายเป็นด่านที่ขวาง
    การบันทึกงานจริง — ขึ้นเป็นคำเตือนแทน
  */
  const schedule = scheduleStatus(o.installments ?? [], o.payments);
  const scheduleSum = scheduleTotal(o.installments ?? []);

  function addInstallment() {
    const last = (o.installments ?? [])[(o.installments ?? []).length - 1];
    setO({
      ...o,
      installments: [
        ...(o.installments ?? []),
        {
          uid: newPaymentUid(),
          seq: (o.installments ?? []).length + 1,
          // งวดถัดไปตั้งต้นที่ยอดที่ยังไม่ได้ลงงวด ไม่ใช่ศูนย์
          dueAt: last?.dueAt || o.dueAt || todayValue(),
          amount: Math.max(0, total - scheduleSum),
          note: '',
        },
      ],
    });
  }
  function updateInstallment(idx: number, k: keyof WsInstallment, v: string | number) {
    const installments = [...(o.installments ?? [])];
    installments[idx] = { ...installments[idx], [k]: v };
    setO({ ...o, installments });
  }
  function removeInstallment(idx: number) {
    const gone = (o.installments ?? [])[idx];
    setO({
      ...o,
      installments: (o.installments ?? []).filter((_, i) => i !== idx),
      // การรับเงินที่จิ้มงวดนี้ไว้ ต้องไม่ชี้ไปที่งวดที่ไม่มีแล้ว
      payments: o.payments.map((p) =>
        p.installmentUid && p.installmentUid === gone?.uid ? { ...p, installmentUid: '' } : p,
      ),
    });
  }

  function addPayment() {
    setO({
      ...o,
      payments: [
        ...o.payments,
        {
          amount: 0,
          method: defaultPayMethod(payAccounts, o.shop),
          date: dateInputValue(new Date()),
          uid: newPaymentUid(),
          status: PAYMENT_REPORTED,
          attachments: [],
        },
      ],
    });
  }
  function updatePayment(
    idx: number,
    k: keyof WsOrder['payments'][number],
    v: string | number | boolean | string[],
  ) {
    const payments = [...o.payments];
    payments[idx] = { ...payments[idx], [k]: v };
    setO({ ...o, payments });
  }

  // Approve/reject/bad-debt: optimistic local status change (prototype
  // behaviour) plus the server transition when wired. The server action is the
  // real authorization boundary (C2); the buttons are only visible because of
  // the `canDo` gate below.
  /*
    อนุมัติราคา — หนึ่งในสองการตัดสินใจที่ยังเป็นของคน (0081).

    ที่เหลือระบบคำนวณเองจากกิจกรรม: ส่งของแล้วเป็นอะไร เก็บเงินครบแล้วเป็นอะไร
  */
  async function approvePrice() {
    field('status', 'รอจัดส่ง');
    if (onApprovePrice) await onApprovePrice(o.id);
  }
  async function rejectPrice() {
    field('status', 'รออนุมัติราคา');
    if (onRejectPrice) await onRejectPrice(o.id);
  }
  async function markBadDebt() {
    /*
      ไปที่สถานะของตัวเอง ไม่ใช่ "ค้างชำระ" เหมือนเดิม (0081).

      ตั้งแต่สถานะเปลี่ยนเองตามกิจกรรม "ค้างชำระ" คือสิ่งที่ระบบตั้งให้อยู่แล้ว
      เมื่อส่งของแล้วเก็บเงินไม่ครบ ปุ่มที่ตั้งค่าเดียวกันจึงกลายเป็นปุ่มที่กด
      แล้วไม่เกิดอะไร ส่วนหนี้ที่ตัดทิ้งแล้วเป็นการตัดสินใจของคน ซึ่งกิจกรรม
      ถัดไปต้องไม่เขียนทับ
    */
    field('status', 'ตัดหนี้สูญ');
    if (onMarkBadDebt) await onMarkBadDebt(o.id);
  }

  /*
    การยืนยันเงินเข้า.

    `savedPaymentUids` comes from the PROP, not from the draft: a payment
    typed a moment ago exists only in this browser, and asking the server to
    confirm a row it has never seen fails with an error the user cannot act
    on. Saving first is the honest instruction, so that is what the row says.
  */
  const savedPaymentUids = new Set(
    order.payments.map((p) => p.uid).filter((u): u is string => !!u),
  );
  const canConfirmPayments = can('wholesale.confirmPayment');
  const [payPanel, setPayPanel] = useState<{
    idx: number;
    mode: 'confirm' | 'bounce';
    on: string;
    note: string;
  } | null>(null);
  const [payError, setPayError] = useState('');

  function openPayPanel(idx: number, mode: 'confirm' | 'bounce') {
    setPayError('');
    setPayPanel({ idx, mode, on: dateInputValue(new Date()), note: '' });
  }

  async function submitPayPanel() {
    if (!payPanel) return;
    const p = o.payments[payPanel.idx];
    const uid = p?.uid ?? '';
    const res =
      payPanel.mode === 'confirm'
        ? await onConfirmPayment?.(o.id, uid, payPanel.on)
        : await onBouncePayment?.(o.id, uid, payPanel.on, payPanel.note);
    if (res && !res.ok) {
      setPayError(res.error ?? 'บันทึกไม่สำเร็จ');
      return;
    }
    // Mirrored locally so the badge and the balance move at once; the server
    // holds the authoritative row either way.
    const payments = [...o.payments];
    payments[payPanel.idx] =
      payPanel.mode === 'confirm'
        ? { ...p, status: PAYMENT_RECEIVED, clearedAt: payPanel.on, bouncedAt: '' }
        : {
            ...p,
            status: PAYMENT_BOUNCED,
            bouncedAt: payPanel.on,
            bounceNote: payPanel.note,
            clearedAt: '',
          };
    setO({ ...o, payments });
    setPayPanel(null);
  }

  /*
    การอนุมัติปรับราคา.

    Same shape as confirming a payment, and for the same reasons: keyed on the
    uid so it survives a save, refused for a row the server has never seen, and
    checked again in the database because the button is not the gate.
  */
  /*
    ยืนยันรับของคืน.

    Only for a return the server has already seen — the confirmation is keyed
    on the uid, and a row typed a moment ago exists only in this browser.
  */
  const savedReturnUids = new Set(order.returns.map((r) => r.uid).filter((u): u is string => !!u));
  const [returnError, setReturnError] = useState('');

  async function confirmReturn(idx: number) {
    setReturnError('');
    const r = o.returns[idx];
    const on = dateInputValue(new Date());
    const res = await onConfirmReturn?.(o.id, r?.uid ?? '', on);
    if (res && !res.ok) {
      setReturnError(res.error ?? 'บันทึกไม่สำเร็จ');
      return;
    }
    const returns = [...o.returns];
    returns[idx] = { ...r, receivedAt: on };
    setO({ ...o, returns });
    // A non-blocking warning can still come back with ok: true — the goods
    // are confirmed but the shelf did not move, and the shop has to be told.
    if (res?.error) setReturnError(res.error);
  }

  const savedAdjustmentUids = new Set(
    order.adjustments.map((a) => a.uid).filter((u): u is string => !!u),
  );
  const canApprovePrice = can('wholesale.priceApproval');
  const [adjError, setAdjError] = useState('');

  async function decideAdjustment(idx: number, decision: 'approve' | 'reject') {
    setAdjError('');
    const a = o.adjustments[idx];
    const uid = a?.uid ?? '';
    const res =
      decision === 'approve'
        ? await onApproveAdjustment?.(o.id, uid, dateInputValue(new Date()))
        : await onRejectAdjustment?.(o.id, uid, '');
    if (res && !res.ok) {
      setAdjError(res.error ?? 'บันทึกไม่สำเร็จ');
      return;
    }
    const adjustments = [...o.adjustments];
    adjustments[idx] = {
      ...a,
      status: decision === 'approve' ? ADJUSTMENT_APPROVED : ADJUSTMENT_REJECTED,
    };
    setO({ ...o, adjustments });
  }

  const total = orderTotal(o);
  const paid = orderPaid(o);
  /** ยอดปรับราคาที่ยังรออนุมัติ — beside the bill, never inside it. */
  const pendingAdjustments = orderPendingAdjustments(o);
  /** แจ้งแล้วแต่ยังไม่ยืนยัน — sits beside the balance, never inside it. */
  const reported = orderReported(o);
  /*
    ยอดบนใบเสร็จ.

    A receipt acknowledges what the customer HANDED OVER, which for wholesale
    is usually a post-dated cheque — so it is not `paid`, which counts only
    money that has arrived. A bounced payment is excluded: it was handed over
    and then failed, and printing it on a fresh receipt would acknowledge
    receiving something the shop no longer has.
  */
  const receiptPayments = o.payments.filter(
    (p) => p.status !== PAYMENT_BOUNCED && Number(p.amount || 0) > 0,
  );
  const receiptTotal = receiptPayments.reduce((n, p) => n + Number(p.amount || 0), 0);
  const itemsTotal = o.items.reduce((s, i) => s + i.qty * i.requestedPrice, 0);
  const returnsTotal = o.returns.reduce((s, r) => {
    const it = o.items.find((i) => i.name === r.item);
    return s + (it ? r.qty * it.requestedPrice : 0);
  }, 0);
  /*
    เฉพาะที่อนุมัติแล้ว — เหมือน `orderTotal`.

    This line sits directly above ยอดสุทธิ and is read as its arithmetic. Let it
    count an adjustment the boss has not approved and the block stops adding up:
    5,400 − 200 printed above a ยอดสุทธิ of 5,400. The pending amount has its own
    line below, outside the sum, which is where it belongs.
  */
  const adjustmentsTotal = o.adjustments.reduce(
    (s, a) => s + (isApprovedAdjustment(a) ? Number(a.amount || 0) : 0),
    0,
  );
  const approvedAdjustmentCount = o.adjustments.filter(isApprovedAdjustment).length;
  const hasBreakdown = o.returns.length > 0 || approvedAdjustmentCount > 0;
  /*
    ปรับราคา — คนกรอก "ยอดใหม่ที่จะเรียกเก็บ" ไม่ใช่ส่วนต่าง (ร้านขอ 8 ธ.ค. 2569).

    เก็บในฐานข้อมูลเป็น "ส่วนต่าง" เหมือนเดิม เพราะทั้งการอนุมัติ รายงานรายได้
    และรายงานรายเดือน อ่านตัวเลขนี้เป็นยอดที่หักออกมาตั้งแต่ 0050 — เปลี่ยน
    ความหมายของสิ่งที่เก็บไว้ จะทำให้ของเก่าทุกใบอ่านผิดย้อนหลัง การแปลงจึง
    อยู่ตรงช่องกรอกที่เดียว

    ยอดฐานของแถวหนึ่ง = ยอดสินค้า − ของคืน − ส่วนต่างของ "แถวอื่น" ที่อนุมัติแล้ว
    แต่ละแถวจึงตอบคำถามเดียวกันเสมอ: ถ้ารายการนี้มีผล จะเก็บเงินได้เท่าไหร่
  */
  const adjustmentBase = (idx: number) =>
    itemsTotal -
    returnsTotal -
    o.adjustments.reduce(
      (s, a, i) => s + (i !== idx && isApprovedAdjustment(a) ? Number(a.amount || 0) : 0),
      0,
    );
  // ปัดสองตำแหน่ง — ลบเลขทศนิยมของ floating point ออกก่อนเก็บลงฐานข้อมูล
  const round2 = (n: number) => Math.round(n * 100) / 100;
  /*
    สิ่งที่พิมพ์อยู่ในช่อง เก็บแยกจากตัวเลขที่คำนวณได้.

    ถ้าผูกช่องกับยอดที่คำนวณตรง ๆ พอคนลบตัวเลขทิ้งเพื่อพิมพ์ใหม่ ช่องจะเด้งกลับ
    มาเป็นยอดเดิมทันที จนพิมพ์ไม่ได้ — ตัวที่พิมพ์ค้างไว้จึงต้องมีที่อยู่ของมันเอง
  */
  const [newTotalDraft, setNewTotalDraft] = useState<Record<string, string>>({});
  function updateAdjustmentNewTotal(idx: number, key: string, raw: string) {
    setNewTotalDraft((d) => ({ ...d, [key]: raw }));
    const typed = Number(raw);
    updateAdjustment(
      idx,
      'amount',
      raw.trim() === '' || !Number.isFinite(typed) ? 0 : round2(adjustmentBase(idx) - typed),
    );
  }
  /*
    พนักงานขายของ PO ใบนี้.

    Their phone heads the document and their name signs it, so the document
    identifies a person the customer can ring — which is the whole point of
    recording it.

    `branchSales` คือเซลล์ที่ "ขึ้นทะเบียนไว้ที่สาขานี้" ซึ่งเป็นสิ่งเดียวกับที่
    ด่านในฐานข้อมูลใช้ตัดสินว่า PO ใบนี้ต้องระบุเซลล์ไหม (0057) — ไม่ใช่สิ่ง
    เดียวกับ "เลือกใครได้บ้าง"
  */
  const branchSales = salesPeople.filter((p) => p.shop === o.shop);
  /*
    เซลล์คนเดียวกัน ขายได้ทุกสาขา (ร้านยืนยัน 7 พ.ย. 2569).

    โหน่ง กับ เคน ขึ้นทะเบียนไว้ใต้ Finnix North สาขาอื่นจึงไม่มีใครให้เลือกเลย
    ทั้งที่เป็นคนเดียวกันที่วิ่งขายทุกสาขา แอดมินที่เปิด PO ให้พะเยาจึงต้องเลือก
    "ยังไม่ระบุ" หรือสร้างชื่อซ้ำขึ้นมาใหม่ ซึ่งจะแตกยอดของคนคนเดียวออกเป็นสองชื่อ

    รวมตามชื่อ เพราะ `orders.sales_by` เก็บชื่อ ไม่ใช่ id — ชื่อเดียวกันคือคน
    เดียวกันตามที่ร้านใช้งานจริง แถวของสาขานี้มาก่อน เบอร์โทรจึงเป็นของแถวที่
    ใกล้ตัวที่สุดเมื่อมีหลายแถวชื่อเดียวกัน
  */
  const sellerOptions = [...branchSales, ...salesPeople.filter((p) => p.shop !== o.shop)].filter(
    (p, i, all) => all.findIndex((x) => x.name === p.name) === i,
  );
  // บัญชีรับชำระ: this branch's accounts only — the database refuses another
  // branch's (0062), and a PO that switches branch drops a choice that no
  // longer belongs to it rather than printing the wrong bank.
  const shopPayAccounts = payableAccounts(payAccounts, o.shop);
  const payToAccount = shopPayAccounts.find((a) => a.id === o.payToAccountId) ?? null;
  /*
    The NAME comes from the PO, not from the staff list.

    `orders.sales_by` is what this PO was sold under, and it has to keep
    naming that person even when no `sales_people` row matches — the row may
    never have been created, or the person may have left. Looking the name up
    first meant a document quietly printed no seller at all, which is exactly
    what the shop hit: the reps existed on the POs but not in the table.
  */
  const sellerName = (o.salesBy ?? '').trim();
  // The staff row is only the phone book — หาในรายชื่อชุดเดียวกับที่เลือกได้
  // ไม่งั้นเซลล์ที่มาจากสาขาอื่นจะถูกเลือกได้แต่เอกสารไม่ขึ้นเบอร์
  const seller = sellerOptions.find((p) => p.name === sellerName) ?? null;
  /*
    ใครเปิด PO — shown beside, never instead of, whose sale it is. The id is
    resolved through the staff list; a PO older than the column says so rather
    than naming whoever happens to be looking at it.
  */
  // Logins a rep can be linked to — the staff list the page already loads.
  const staffAccounts = Object.entries(staffNames ?? {})
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const openerName = o.createdBy
    ? (staffNames?.[o.createdBy] ?? 'ผู้ใช้ที่ไม่อยู่ในระบบแล้ว')
    : 'ไม่มีข้อมูล (PO ก่อนระบบบันทึกคนเปิด)';

  const canInvoice = !isNew;
  /*
    ใบเสร็จออกตอนรับเช็ค ไม่ใช่ตอนเช็คผ่าน — that is what the shop does, so the
    gate is "money was handed over", not "money has cleared". The receipt
    prints the cheque’s own number, bank and date and says it has not cleared;
    a receipt reading only "รับเงินแล้ว 50,000" against a cheque dated next
    month misleads both sides.
  */
  const canReceipt = o.payments.some((p) => Number(p.amount || 0) > 0);

  /*
    ใบส่งของ records the delivery date, which is when a wholesale sale is
    earned — the shop delivers first and is paid weeks later, so the payment
    date would put the revenue in the wrong month entirely.

    Re-issuing it does NOT move the date. A second copy is a reprint (the
    customer lost theirs); silently re-dating the sale because somebody printed
    it again would move revenue between months without anyone deciding to.
  */
  const canDeliver = !isNew && o.items.some((it) => Number(it.qty) > 0);
  const canReturn = !isNew && o.returns.length > 0;

  const docAllowed: Record<(typeof DOCS)[number]['key'], boolean> = {
    invoice: canInvoice,
    delivery: canDeliver,
    ret: canReturn,
    receipt: canReceipt,
  };

  /*
    What the sheet being printed actually IS.

    All four documents share one layout — same letterhead, same buyer block,
    same table — and differ in four things: the number prefix, the title, which
    rows it lists, and who signs it. Keeping that as data rather than four
    copies of the JSX is what stops the ใบส่งของ drifting away from the
    ใบแจ้งหนี้ the next time the shop’s address changes.
  */
  const sheetFor = (mode: Exclude<WsPrintMode, null>) => {
    const itemRows = o.items.map((it) => ({
      name: it.name,
      qty: Number(it.qty) || 0,
      unit: Number(it.requestedPrice) || 0,
    }));
    /*
      ใบส่งของ พิมพ์ของรอบล่าสุด ไม่ใช่ทั้ง PO (0077).

      ส่ง 80 จาก 200 แล้วพิมพ์ใบที่บอกว่า 200 คือเอกสารที่ลูกค้าเซ็นรับของที่
      ยังไม่ได้รับ — PO ที่ส่งรอบเดียวจบยังพิมพ์เหมือนเดิมทุกประการ เพราะรอบนั้น
      มีของครบทั้งใบอยู่แล้ว
    */
    const lastRound = (o.deliveries ?? [])[(o.deliveries ?? []).length - 1];
    const deliveryRows = lastRound
      ? lastRound.items.map((li) => ({
          name: li.name || o.items.find((it) => it.uid === li.itemUid)?.name || '',
          qty: Number(li.qty) || 0,
          unit:
            Number(
              (
                o.items.find((it) => it.uid && it.uid === li.itemUid) ??
                o.items.find((it) => it.name === li.name)
              )?.requestedPrice,
            ) || 0,
        }))
      : itemRows;
    // A returned line is priced at what it was SOLD for, not at list price:
    // the credit has to undo the sale, and the sale may have been discounted.
    const returnRows = o.returns.map((r) => ({
      name: r.item,
      qty: Number(r.qty) || 0,
      unit: returnUnitPrice(o, r),
    }));

    switch (mode) {
      case 'delivery':
        return {
          prefix: 'DO',
          title: 'ใบส่งของ',
          rows: deliveryRows,
          // Same sheet as the ใบแจ้งหนี้, money included: the customer checks
          // the goods against the amount they are being billed, and a delivery
          // note without values makes them fetch the invoice to do it.
          showTotals: true,
          signatures: ['ผู้ส่งของ', 'ผู้รับของ'],
          dateText: fmtThaiDayString(
            lastRound?.date || o.deliveredAt || dateInputValue(new Date()),
          ),
          /*
            อ้างอิงใบแจ้งหนี้.

            The two dates on a wholesale sale are days or weeks apart — the PO
            is agreed, the goods follow — and the delivery note is the only
            place they meet. Printing the invoice number and the day the PO was
            opened lets the customer match this delivery to the bill they
            already have, without a phone call.
          */
          reference: `INV-${o.id.replace('WS-', '')}`,
          referenceDate: o.createdAt ?? null,
        };
      case 'ret':
        return {
          prefix: 'RTN',
          title: 'ใบรับคืนสินค้า',
          rows: returnRows,
          showTotals: false,
          signatures: ['ผู้คืนสินค้า', 'ผู้รับคืน'],
          dateText: fmtThaiDayString(
            o.returns
              .map((r) => r.date)
              .filter(Boolean)
              .sort()
              .at(-1) || dateInputValue(new Date()),
          ),
          reference: null,
          referenceDate: null,
        };
      case 'receipt':
        return {
          prefix: 'RCT',
          title: 'ใบเสร็จรับเงิน',
          rows: itemRows,
          showTotals: true,
          signatures: ['ผู้รับเงิน'],
          dateText: fmtThaiDateLong(new Date()),
          reference: null,
          referenceDate: null,
        };
      default:
        return {
          prefix: 'INV',
          title: 'ใบแจ้งหนี้',
          rows: itemRows,
          showTotals: true,
          signatures: ['ผู้ออกเอกสาร'],
          dateText: fmtThaiDateLong(new Date()),
          reference: null,
          referenceDate: null,
        };
    }
  };
  const sheet = sheetFor(printMode ?? 'invoice');

  async function issueDocument(mode: Exclude<WsPrintMode, null>) {
    /*
      ใบส่งของใบแรก ไม่ใช่แค่การพิมพ์.

      Issuing it moves the PO to จัดส่งแล้ว, which takes the goods off the
      shelf and counts the sale — so the evidence is collected first and the
      document prints only once the server has accepted it. Re-printing a
      delivery note for a PO already sent asks for nothing.
    */
    if (mode === 'delivery' && deliveryIssued) {
      setDeliveryIssued(false);
      doPrint('delivery');
      return;
    }
    if (mode === 'delivery' && stillOwed && (onSaveDelivery || onRecordDelivery)) {
      setDeliveryError('');
      setDeliveryPanel({
        date: dateInputValue(new Date()),
        note: '',
        files: [],
        // ตั้งต้นที่ "ของที่ยังค้างทั้งหมด" — ส่งครั้งเดียวจบยังเป็นการกดยืนยัน
        // ครั้งเดียวเหมือนเดิม ส่วนการแบ่งส่งคือการแก้ตัวเลขลง
        qty: Object.fromEntries(progress.map((p) => [p.uid, p.remaining])),
      });
      return;
    }
    doPrint(mode);
  }

  /*
    หลักฐานการจัดส่ง (migration 0055).

    The files go to storage straight from the browser — a Server Action body
    is capped well below a phone photo — and only their paths travel on. If
    the server then refuses the transition, those objects are swept up again
    rather than left behind as litter nothing points at.
  */
  const [deliveryPanel, setDeliveryPanel] = useState<{
    date: string;
    note: string;
    files: File[];
    /** จำนวนที่ส่งรอบนี้ ต่อ uid ของรายการ. */
    qty: Record<string, number>;
  } | null>(null);
  const [deliveryError, setDeliveryError] = useState('');
  const [deliveryBusy, setDeliveryBusy] = useState(false);

  async function submitDelivery() {
    if (!deliveryPanel || !(onSaveDelivery || onRecordDelivery)) return;
    const note = deliveryPanel.note.trim();
    if (!note) {
      setDeliveryError('ต้องกรอกข้อมูลการจัดส่ง — ขนส่งเจ้าไหน เลขพัสดุ หรือใครเป็นคนรับ');
      return;
    }
    if (deliveryPanel.files.length === 0) {
      setDeliveryError('ต้องแนบหลักฐานการจัดส่งอย่างน้อยหนึ่งไฟล์ เช่น รูปใบส่งของที่เซ็นแล้ว');
      return;
    }
    const sending = progress
      .map((p) => ({ uid: p.uid, name: p.name, qty: Number(deliveryPanel.qty[p.uid] ?? 0) }))
      .filter((l) => l.qty > 0);
    if (onSaveDelivery && sending.length === 0) {
      setDeliveryError('ต้องระบุจำนวนที่ส่งรอบนี้อย่างน้อยหนึ่งรายการ');
      return;
    }
    const over = progress.find((p) => Number(deliveryPanel.qty[p.uid] ?? 0) > p.remaining);
    if (over) {
      setDeliveryError(`${over.name}: เหลือให้ส่งอีก ${over.remaining} — ส่งมากกว่านั้นไม่ได้`);
      return;
    }
    setDeliveryBusy(true);
    setDeliveryError('');
    let paths: string[] = [];
    try {
      const stored = await uploadAttachments(
        'wholesale-attachments',
        `${o.shop}/${o.id}`,
        deliveryPanel.files,
      );
      paths = stored.map((sf) => sf.path);
      const uid = newPaymentUid();
      const res = onSaveDelivery
        ? await onSaveDelivery({
            orderId: o.id,
            uid,
            date: deliveryPanel.date,
            note,
            attachments: paths,
            items: sending,
          })
        : await onRecordDelivery!(o.id, deliveryPanel.date, note, paths);
      if (!res.ok) {
        await discardAttachments('wholesale-attachments', paths);
        setDeliveryError(res.error ?? 'บันทึกการจัดส่งไม่สำเร็จ');
        return;
      }
      /*
        รอบที่เพิ่งบันทึก ต้องอยู่บนหน้าจอทันที.

        Not cosmetic: the delivery note prints the LAST round, and the next
        round's quantities start from what is still owed. A screen that waits
        for a reload would print the wrong sheet and offer the wrong numbers.
      */
      const round = {
        uid,
        date: deliveryPanel.date,
        note,
        attachments: paths,
        items: sending.map((l) => ({ itemUid: l.uid, name: l.name, qty: l.qty })),
      };
      const deliveries = [...(o.deliveries ?? []), round];
      setO({
        ...o,
        deliveredAt: o.deliveredAt || deliveryPanel.date,
        deliveryNote: note,
        deliveryAttachments: paths,
        deliveries,
        status: fullyDelivered(o.items, deliveries) ? 'จัดส่งแล้ว' : o.status,
      });
      setDeliveryPanel(null);
      setDeliveryIssued(true);
      setSaved('บันทึกการจัดส่งแล้ว — กด "ใบส่งของ" อีกครั้งเพื่อพิมพ์');
    } catch (err) {
      await discardAttachments('wholesale-attachments', paths);
      setDeliveryError(err instanceof Error ? err.message : 'อัปโหลดไฟล์ไม่สำเร็จ');
    } finally {
      setDeliveryBusy(false);
    }
  }

  /** ลบรอบส่งของที่บันทึกผิด — ของกลับขึ้นชั้น และ PO ที่ปิดไปแล้วเปิดกลับ. */
  async function removeDelivery(round: WsDelivery) {
    if (!onDeleteDelivery || !round.id) return;
    if (!window.confirm(`ลบรอบส่งของวันที่ ${round.date} ใช่ไหม ของจะกลับเข้าสต็อก`)) return;
    const res = await onDeleteDelivery(round.id);
    if (!res.ok) {
      setDeliveryError(res.error ?? 'ลบรอบส่งของไม่สำเร็จ');
      return;
    }
    const deliveries = (o.deliveries ?? []).filter((d) => d.id !== round.id);
    setO({
      ...o,
      deliveries,
      status:
        o.status === 'จัดส่งแล้ว' && !fullyDelivered(o.items, deliveries) ? 'รอจัดส่ง' : o.status,
    });
    if (res.error) setDeliveryError(res.error);
  }
  /*
    ข้อมูลบนจ่าหน้ากล่อง.

    Read off the customer record rather than the document letterhead: a label
    is addressed to a place, and the place is what the ทะเบียนลูกค้า holds.
  */
  const shippingCustomer = customers.find((c) => c.id === o.customerId) ?? null;
  const customerAddress = shippingCustomer?.address ?? '';
  const customerPhone = shippingCustomer?.phone ?? '';
  const senderShopName = shopInfo?.[o.shop]?.companyName || shopName(o.shop, shops);

  /*
    ชื่อคนที่ตัดสินใจเรื่องราคา.

    `price_decided_by` is an auth user id, which is meaningless on screen. The
    PO screen is not given the staff list, so it resolves what it can and falls
    back to showing the date alone — a date with no name still says more than
    the status did.
  */
  const priceDecidedByName = staffNames?.[o.priceDecidedBy ?? ''] ?? '';

  const hasDiscount = o.items.some((i) => i.requestedPrice < i.listPrice);
  const st = wsStatuses[o.status] || {};

  return (
    <OptionManageProvider canManage={can('options.manage')}>
      <div className="max-w-2xl xl:max-w-[1360px] fade-page">
        <button
          onClick={goBack}
          className="text-sm mb-4 flex items-center gap-2 font-medium"
          style={{ color: 'var(--ink-soft)' }}
        >
          <i className="fa-solid fa-arrow-left"></i>กลับไปรายการขายส่ง
        </button>
        <div className="card p-5 sm:p-7">
          {/*
            จอกว้าง = ฟอร์มแบ่งสองคอลัมน์ (ร้านขอ 13 ต.ค. 2569).

            ฟอร์มถูกหนีบไว้ที่ 672px ตั้งแต่ต้นแบบ หน้า PO หนึ่งใบจึงยาว 2,400px
            และต้องเลื่อนตลอดเวลาที่กรอก ทั้งที่จอร้านกว้างพอจะวางสองคอลัมน์

            แบ่งตามเรื่อง ไม่ใช่ตามความสูง: ซ้ายคือ "ของ" (ลูกค้า วันที่เปิด
            รายการสินค้า หมายเหตุ) ขวาคือ "เงินกับเอกสาร" (วันส่ง กำหนดชำระ งวด
            บัญชีรับ คืนของ ปรับราคา ยอดรวม การรับชำระ ออกเอกสาร) คนกรอกใบใหม่
            ทำงานฝั่งซ้ายจนจบก่อน แล้วค่อยข้ามไปขวา

            สามกล่องเรียงต่อกันตามลำดับเดิม ไม่ได้สลับที่กันใน DOM — บนมือถือ
            ที่กริดไม่ทำงาน ลำดับจึงเหมือนเดิมทุกบรรทัด
          */}
          <div className="xl:grid xl:grid-cols-2 xl:gap-x-6 xl:items-start">
            <div className="min-w-0">
              <div className="flex items-start justify-between mb-3">
                {/*
              Which branch the PO belongs to — a choice while it is new, a fact
              once it is saved. Somebody who can see several branches opens POs
              for all of them; before this it silently landed on whichever
              branch sorted first. An existing PO keeps its branch: the number,
              the stock it draws and the customer's paperwork all name it.
            */}
                {isNew && shops.length > 1 ? (
                  // Buttons, like every other branch choice (ร้านแจ้ง 21 ก.ย. 2569).
                  <ShopButtons
                    label="สาขาที่เปิด PO"
                    shops={shops}
                    value={o.shop}
                    onChange={changeShop}
                  />
                ) : (
                  <p
                    className="text-xs font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--primary)' }}
                  >
                    <i className="fa-solid fa-store"></i>
                    {shopName(o.shop, shops)}
                  </p>
                )}
                {/*
              สถานะเป็นผลของกิจกรรม ไม่ใช่ช่องให้กรอก (0081).

              ฐานข้อมูลคำนวณใหม่ทุกครั้งที่มีอะไรเกิดขึ้นกับ PO ใบนี้ — เพิ่ม
              รายการสินค้า บันทึกรอบส่งของ ยืนยันเงินเข้า เช็คเด้ง — ค่าที่คน
              เลือกทับไว้จึงอยู่ได้แค่ถึงกิจกรรมถัดไป ซึ่งแย่กว่าไม่ให้เลือก
              เพราะมันดูเหมือนใช้ได้

              สองการตัดสินใจที่ยังเป็นของคน — อนุมัติราคา และ ตัดหนี้สูญ — มีปุ่ม
              ของตัวเองอยู่ในหน้านี้
            */}
                <span
                  aria-label="สถานะของ PO"
                  className="text-xs font-semibold px-2.5 py-1 rounded-full inline-block"
                  style={{ background: st.bg || '#F1EDE7', color: st.text || '#6B5F55' }}
                >
                  {o.status}
                </span>
              </div>
              <div className="mb-5">
                <label
                  className="text-xs font-medium block mb-1"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  ลูกค้า/ร้าน
                </label>
                <CustomerPicker
                  customerId={o.customerId}
                  customers={customers}
                  onSelect={(id) => field('customerId', id)}
                  onSaveCustomer={onSaveCustomer}
                />
                {/* Only where the branch has a sales team. Most branches sell
                wholesale through whoever is on the counter, and an empty picker
                asking for a name nobody has is a field that gets ignored. */}
                {/* Also shown to a manager when the branch has NO reps yet —
                otherwise a new wholesale branch could never get its first one,
                which is how Finnix North ended up with two names and no
                phone numbers that anyone could reach. */}
                {(branchSales.length > 0 || can('options.manage')) && (
                  <SalesPersonPicker
                    value={o.salesBy ?? ''}
                    shop={o.shop}
                    people={sellerOptions}
                    canManage={can('options.manage')}
                    onSelect={(name) => field('salesBy', name)}
                    onSavePerson={onSaveSalesPerson}
                    required={branchSales.length > 0}
                    accounts={staffAccounts}
                  />
                )}
                {/*
              เปิดแทนได้ ยอดยังเป็นของเซลล์.

              The rep is often not the one at the keyboard. Saying plainly that the
              sale follows the name picked here — not the login — is what stops
              the office from crediting itself by accident.
            */}
                {branchSales.length > 0 && (
                  <p className="text-xs mt-1.5" style={{ color: 'var(--ink-soft)' }}>
                    <i className="fa-solid fa-circle-info mr-1"></i>
                    ยอดขายของ PO นี้นับเป็นของพนักงานขายที่เลือก ไม่ใช่คนที่เปิด PO —
                    ถ้าเปิดแทนเซลล์ ให้เลือกชื่อเซลล์เจ้าของลูกค้า
                  </p>
                )}
                {!isNew && (
                  <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                    <i className="fa-solid fa-user-pen mr-1"></i>
                    เปิด PO โดย {openerName}
                    {o.createdAt ? ` · ${fmtThaiDateLong(new Date(o.createdAt))}` : ''}
                  </p>
                )}
              </div>
              {/*
            วันที่เปิด PO — today unless somebody says otherwise (ร้านขอ 21 ก.ย.
            2569). A PO agreed on the phone on Friday and typed in on Monday is
            a Friday PO; it used to become a Monday one with no way to correct
            it. The list's period filter and the invoice's reference date both
            read this day.
          */}
              <div className="mb-5">
                <label className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-calendar-day mr-1.5"></i>วันที่เปิด PO
                </label>
                <ThaiDateInput
                  value={
                    o.openedOn ?? (o.createdAt ? shopDayKey(new Date(o.createdAt)) : todayValue())
                  }
                  onChange={(v) => field('openedOn', v)}
                  ariaLabel="วันที่เปิด PO"
                  className="field text-sm px-3 py-2 w-full"
                />
              </div>
              <div className="mb-5 rounded-2xl p-3.5" style={panelStyle(PANEL.items)}>
                <p className="text-xs font-semibold mb-3" style={{ color: PANEL.items.spine }}>
                  <i className="fa-solid fa-boxes-stacked mr-1.5"></i>รายการสินค้า
                </p>
                {o.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl p-3.5 mb-2.5"
                    style={{
                      border:
                        it.requestedPrice < it.listPrice
                          ? '1px solid #C24B57'
                          : '1px solid var(--line)',
                    }}
                  >
                    <div className="mb-2 flex gap-2 items-start">
                      <div className="flex-1 min-w-0">
                        <ProductPicker
                          value={it.name}
                          label="สินค้าในรายการ"
                          placeholder="เลือกสินค้า... หรือพิมพ์ชื่อ/ชื่อย่อเพื่อค้นหา"
                          options={
                            // A product the branch no longer stocks still has to show
                            // on the PO that sold it, or editing an old PO would
                            // silently blank the line.
                            it.name && !productOptions.some((p) => p.name === it.name)
                              ? [
                                  ...productOptions,
                                  { id: `kept-${idx}`, name: it.name, muted: true },
                                ]
                              : productOptions
                          }
                          className="field text-sm px-3 py-2 w-full font-medium"
                          onChange={(name) => selectProduct(idx, name)}
                        />
                      </div>
                      <button
                        onClick={() => removeItem(idx)}
                        aria-label={`ลบรายการสินค้าที่ ${idx + 1}`}
                        title="ลบรายการนี้"
                        className="text-sm px-2 py-2 rounded-lg flex-shrink-0"
                        style={{ color: '#B23A48' }}
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                          จำนวน
                        </label>
                        <input
                          type="number"
                          value={it.qty}
                          onChange={(e) => updateItem(idx, 'qty', e.target.value)}
                          className="field text-sm px-2.5 py-1.5 w-full"
                        />
                      </div>
                      <div>
                        <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                          ราคาขายมาตรฐาน
                        </label>
                        <input
                          type="number"
                          value={it.listPrice}
                          onChange={(e) => updateItem(idx, 'listPrice', e.target.value)}
                          className="field text-sm px-2.5 py-1.5 w-full"
                        />
                      </div>
                      <div>
                        <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                          ราคาขายที่เสนอ
                        </label>
                        <input
                          type="number"
                          value={it.requestedPrice}
                          onChange={(e) => updateItem(idx, 'requestedPrice', e.target.value)}
                          className="field text-sm px-2.5 py-1.5 w-full"
                        />
                      </div>
                    </div>
                    {it.requestedPrice < it.listPrice && (
                      <input
                        placeholder="เหตุผลที่ให้ส่วนลด"
                        value={it.reason}
                        onChange={(e) => updateItem(idx, 'reason', e.target.value)}
                        className="field text-xs px-2.5 py-1.5 w-full mt-2"
                        style={{ color: '#B23A48' }}
                      />
                    )}
                    {/*
                  ส่งไปแล้วเท่าไหร่ ของบรรทัดนี้ (0077).

                  ขึ้นเฉพาะเมื่อมีของออกไปแล้ว — PO ที่ยังไม่ได้ส่งไม่ต้องมี
                  ตัวเลข 0/200 มากวนสายตาในขั้นที่ยังคุยราคากันอยู่
                */}
                    {(progressOf(idx)?.sent ?? 0) > 0 && (
                      <p
                        className="text-xs mt-2"
                        style={{
                          color: progressOf(idx).remaining > 0 ? '#8A5A12' : '#4C7A3E',
                        }}
                      >
                        <i className="fa-solid fa-truck-fast mr-1"></i>
                        ส่งแล้ว {progressOf(idx).sent}/{progressOf(idx).ordered}
                        {progressOf(idx).remaining > 0
                          ? ` · ค้างอีก ${progressOf(idx).remaining}`
                          : ' · ครบแล้ว'}
                      </p>
                    )}
                  </div>
                ))}
                <button
                  onClick={addItem}
                  className="btn-outline w-full text-sm rounded-2xl py-2.5 flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fa-solid fa-plus"></i>เพิ่มรายการสินค้า
                </button>
                {/*
              รอบส่งของ (0077).

              อยู่ใต้รายการสินค้า เพราะมันคือคำตอบของคำถามที่รายการสินค้าเพิ่ง
              ตั้งไว้ — ของพวกนี้ออกไปแล้วเท่าไหร่ เมื่อไหร่ และใครรับ
            */}
                {(o.deliveries ?? []).length > 0 && (
                  <div className="mt-4">
                    <p className="text-sm font-semibold mb-2">
                      <i className="fa-solid fa-truck-fast mr-1.5"></i>รอบส่งของ (
                      {(o.deliveries ?? []).length})
                    </p>
                    {(o.deliveries ?? []).map((round, rIdx) => (
                      <div
                        key={round.id ?? round.uid ?? rIdx}
                        className="rounded-2xl p-3 mb-2"
                        style={{ border: '1px solid var(--line)', background: 'var(--surface-2)' }}
                      >
                        <div className="flex items-start gap-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium">
                              รอบที่ {rIdx + 1} · {fmtThaiDayString(round.date)}
                            </p>
                            <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                              {round.note || 'ไม่ได้บันทึกข้อมูลการจัดส่ง'}
                            </p>
                            <ul className="text-xs mt-1.5" style={{ color: 'var(--ink-soft)' }}>
                              {round.items.map((li, liIdx) => (
                                <li key={li.itemUid || liIdx}>
                                  · {li.name || '(ไม่ทราบสินค้า)'} × {li.qty}
                                </li>
                              ))}
                            </ul>
                            {/*
                              หลักฐานของรอบนี้ — กดแล้วเปิดดูได้ ไม่ใช่ชื่อไฟล์เฉย ๆ.

                              ระบบบังคับให้แนบก่อนจึงจะบันทึกรอบส่งของได้ (0055)
                              แล้วพิมพ์ชื่อไฟล์ออกมาทิ้งไว้ — bucket เป็นแบบ
                              ส่วนตัว คนที่กลับมาตรวจย้อนหลังจึงเปิดดูไม่ได้เลย
                              สักทาง (ร้านเจอ 26 ต.ค. 2569)
                            */}
                            <div className="mt-1">
                              <AttachmentLinks
                                paths={round.attachments}
                                urlAction={attachmentUrlAction}
                              />
                            </div>
                          </div>
                          {onDeleteDelivery && round.id && can('wholesale.updateStatus') && (
                            <button
                              onClick={() => removeDelivery(round)}
                              aria-label={`ลบรอบส่งของรอบที่ ${rIdx + 1}`}
                              title="ลบรอบนี้ ของจะกลับเข้าสต็อก"
                              className="text-sm px-2 py-1.5 rounded-lg flex-shrink-0"
                              style={{ color: '#B23A48' }}
                            >
                              <i className="fa-solid fa-trash"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {/*
                      ปุ่มบันทึกรอบถัดไป อยู่ตรงนี้ ไม่ใช่แค่ในกล่องออกเอกสาร
                      (ร้านแจ้ง 7 พ.ย. 2569).

                      ทางเดิมมีอยู่แล้ว — กด "ใบส่งของ" แล้วกล่องกรอกรอบถัดไปจะ
                      เปิดขึ้น — แต่ไม่มีใครหาเจอ เพราะคนที่เห็น "ส่งแล้ว 8/10 ·
                      ค้างอีก 2" กำลังมองหาที่กรอกรอบถัดไป ไม่ได้กำลังมองหาปุ่ม
                      พิมพ์เอกสาร ปุ่มนี้จึงเปิดกล่องเดียวกัน ไม่ได้เพิ่มทางที่สอง
                      ให้บันทึกต่างกันได้
                    */}
                    {stillOwed && !deliveryPanel && (onSaveDelivery || onRecordDelivery) && (
                      <button
                        onClick={() => void issueDocument('delivery')}
                        className="btn-outline w-full text-sm rounded-2xl py-2.5 flex items-center justify-center gap-2 font-medium"
                      >
                        <i className="fa-solid fa-truck-fast"></i>
                        บันทึกการจัดส่งรอบถัดไป · ยังค้างส่ง{' '}
                        {progress.reduce((n, p) => n + p.remaining, 0)} ชิ้น
                      </button>
                    )}
                  </div>
                )}
              </div>
              {hasDiscount && o.status === 'รออนุมัติราคา' && can('wholesale.priceApproval') && (
                <div className="rounded-2xl p-4 mb-5" style={{ background: '#FBEAEC' }}>
                  <p className="text-sm font-semibold mb-3" style={{ color: '#B23A48' }}>
                    <i className="fa-solid fa-triangle-exclamation mr-1.5"></i>มีส่วนลดรออนุมัติ
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={approvePrice}
                      className="btn-primary flex-1 rounded-xl py-2 text-sm font-semibold"
                    >
                      อนุมัติราคานี้
                    </button>
                    <button
                      onClick={rejectPrice}
                      className="btn-outline flex-1 rounded-xl py-2 text-sm font-medium"
                    >
                      ปฏิเสธ
                    </button>
                  </div>
                </div>
              )}
              {/*
            ใครตัดสินใจเรื่องราคา และเมื่อไหร่ (migration 0051).

            Before this the only evidence a discount had been agreed was a
            status, which anybody could have set — so "ส่วนลดผ่านไปแล้ว สาวกลับ
            ไม่ได้ว่าใครอนุมัติ" was literally true. Shown whether it was
            approved or rejected: a rejection somebody has to explain later is
            worth just as much as an approval.
          */}
              {o.priceDecision && (
                <p
                  className="text-xs mb-4"
                  style={{ color: o.priceDecision === 'อนุมัติ' ? '#3F6B33' : '#B23A48' }}
                >
                  <i
                    className={`fa-solid ${
                      o.priceDecision === 'อนุมัติ' ? 'fa-circle-check' : 'fa-circle-xmark'
                    } mr-1.5`}
                  ></i>
                  ราคานี้{o.priceDecision}แล้ว
                  {o.priceDecidedAt ? ` เมื่อ ${fmtThaiDayString(o.priceDecidedAt)}` : ''}
                  {priceDecidedByName ? ` โดย ${priceDecidedByName}` : ''}
                </p>
              )}
              {hasDiscount && o.status === 'รออนุมัติราคา' && !can('wholesale.priceApproval') && (
                <div className="rounded-2xl p-4 mb-5" style={{ background: '#FBF1DA' }}>
                  <p className="text-sm font-medium" style={{ color: '#8A5A12' }}>
                    <i className="fa-solid fa-clock mr-1.5"></i>มีส่วนลดรออนุมัติจากผู้บริหาร/แอดมิน
                  </p>
                </div>
              )}
              {/*
            กำหนดชำระเงิน.

            Wholesale ships first and collects later, so every PO carries a
            credit term — and the system held no record of it, which left the
            invoice saying what was owed and nothing about when. Sits beside the
            goods because it is agreed when the order is taken, not when the
            money is chased.
          */}
              {/*
            หมายเหตุ 2 แบบ (ร้านขอ 22 ก.ย. 2569). One note used to do both jobs
            and never printed, so nothing meant for the customer could reach
            their paperwork, and anything written for the shop was one "print
            it" decision away from reaching it. Now they are two fields that
            say out loud who reads them. The old note keeps its meaning — the
            shop's — so nothing already written starts appearing on invoices.
          */}
              <div className="mb-5">
                <label className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-comment mr-1.5"></i>หมายเหตุสำหรับลูกค้า
                </label>
                <textarea
                  aria-label="หมายเหตุสำหรับลูกค้า"
                  rows={2}
                  value={o.customerNote ?? ''}
                  onChange={(e) => field('customerNote', e.target.value)}
                  placeholder="เช่น ส่งของภายใน 3 วันทำการ สินค้ารับประกัน 1 ปี"
                  className="field text-sm px-3 py-2 w-full"
                />
                <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                  พิมพ์ลงในใบแจ้งหนี้ ใบส่งของ ใบเสร็จ และใบรับคืนสินค้า
                </p>
              </div>
              <div className="mb-5">
                <label className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-note-sticky mr-1.5"></i>หมายเหตุสำหรับร้าน
                </label>
                <textarea
                  aria-label="หมายเหตุสำหรับร้าน"
                  rows={2}
                  value={o.note ?? ''}
                  onChange={(e) => field('note', e.target.value)}
                  placeholder="เช่น ส่งของช่วงบ่าย ติดต่อหน้าร้านก่อน"
                  className="field text-sm px-3 py-2 w-full"
                />
                <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                  เห็นเฉพาะในระบบ ไม่พิมพ์ลงเอกสารใด ๆ ที่ให้ลูกค้า
                </p>
              </div>
            </div>

            {/* คอลัมน์ขวา — เงินกับเอกสาร */}
            <div className="min-w-0">
              {/*
            วันที่ส่งของ (ร้านขอ 24 ก.ย. 2569).

            Wholesale earns the sale on DELIVERY, so this one date decides
            whether the PO is in ค้างรับ on the dashboard and which month it
            lands in on รายงานรายได้. It used to be written only by ออกใบส่งของ,
            and a PO dragged straight to ค้างชำระ never got one — so the money
            was owed on screen, counted in ลูกหนี้, and missing from both the
            ค้างรับ card and the revenue report.

            Typing it here does NOT move stock: taking goods off the shelf is
            claimed by ออกใบส่งของ (0054), which is the step that knows what
            physically left.
          */}
              <div className="mb-5">
                <label className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-truck-fast mr-1.5"></i>วันที่ส่งของ
                </label>
                <ThaiDateInput
                  value={o.deliveredAt || ''}
                  onChange={(v) => field('deliveredAt', v)}
                  ariaLabel="วันที่ส่งของ"
                  className="field text-sm px-3 py-2 w-full"
                />
                <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                  {o.deliveredAt
                    ? 'ของออกแล้วตามวันนี้ — PO ใบนี้เข้ายอดค้างรับบนแดชบอร์ด และเข้ารายงานรายได้ของเดือนนี้'
                    : 'เว้นว่าง = ยังไม่ได้ส่งของ PO ใบนี้จะยังไม่เข้ายอดค้างรับและยังไม่เข้ารายงานรายได้'}
                </p>
              </div>
              <div className="mb-5">
                <label className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-calendar-check mr-1.5"></i>กำหนดชำระเงิน
                </label>
                <ThaiDateInput
                  value={o.dueAt || ''}
                  onChange={(v) => field('dueAt', v)}
                  ariaLabel="กำหนดชำระเงิน"
                  className="field text-sm px-3 py-2 w-full"
                />
                <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                  {(o.installments ?? []).length > 0
                    ? 'ตั้งเป็นงวดไว้แล้ว — ช่องนี้คือวันสุดท้ายที่ทั้งใบต้องจบ ระบบเติมให้เองจากงวดสุดท้าย'
                    : 'พิมพ์ลงในใบแจ้งหนี้และใบส่งของ เว้นว่างได้ถ้ายังไม่ได้ตกลงวันกัน'}
                </p>
              </div>
              {/*
            งวดชำระ (0078).

            อยู่ใต้กำหนดชำระทั้งใบ เพราะมันคือสิ่งเดียวกันในรูปละเอียดขึ้น —
            มัดจำ 30% วันเปิด PO ที่เหลืออีก 30 วัน คือสองงวดที่มีชะตากรรมคนละ
            อย่าง และกำหนดชำระวันเดียวพูดแทนไม่ได้
          */}
              <div className="mb-5">
                <p className="text-xs font-medium mb-2" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-list-ol mr-1.5"></i>แบ่งชำระเป็นงวด
                </p>
                {schedule.length === 0 && (
                  <p className="text-xs mb-2" style={{ color: 'var(--ink-faint)' }}>
                    ไม่ได้แบ่งงวด — ใช้กำหนดชำระทั้งใบด้านบน
                  </p>
                )}
                {(o.installments ?? []).map((inst, idx) => {
                  const st = schedule.find((x) => x.uid === inst.uid);
                  return (
                    <div
                      key={inst.uid || idx}
                      className="rounded-xl p-2.5 mb-2"
                      style={{ border: '1px solid var(--line)' }}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xs font-medium" style={{ minWidth: '3.5rem' }}>
                          งวดที่ {idx + 1}
                        </span>
                        <input
                          type="number"
                          aria-label={`จำนวนเงินงวดที่ ${idx + 1}`}
                          value={inst.amount}
                          onChange={(e) => updateInstallment(idx, 'amount', e.target.value)}
                          className="field text-xs px-2.5 py-1.5 w-28"
                        />
                        <div className="flex-1">
                          <ThaiDateInput
                            ariaLabel={`กำหนดชำระงวดที่ ${idx + 1}`}
                            value={inst.dueAt || ''}
                            onChange={(v) => updateInstallment(idx, 'dueAt', v)}
                            className="field text-xs px-2.5 py-1.5 w-full"
                          />
                        </div>
                        <button
                          onClick={() => removeInstallment(idx)}
                          aria-label={`ลบงวดที่ ${idx + 1}`}
                          className="text-sm px-2 py-1.5 rounded-lg flex-shrink-0"
                          style={{ color: '#B23A48' }}
                        >
                          <i className="fa-solid fa-trash"></i>
                        </button>
                      </div>
                      <input
                        placeholder="หมายเหตุของงวดนี้ เช่น มัดจำ"
                        aria-label={`หมายเหตุงวดที่ ${idx + 1}`}
                        value={inst.note ?? ''}
                        onChange={(e) => updateInstallment(idx, 'note', e.target.value)}
                        className="field text-xs px-2.5 py-1.5 w-full"
                      />
                      {st && (
                        <p
                          className="text-xs mt-1.5"
                          style={{ color: st.outstanding > 0 ? '#8A5A12' : '#4C7A3E' }}
                        >
                          {st.outstanding > 0
                            ? `รับแล้ว ${fmt(st.paid)} · ค้าง ${fmt(st.outstanding)}`
                            : `รับครบแล้ว ${fmt(st.paid)}`}
                        </p>
                      )}
                    </div>
                  );
                })}
                <button
                  onClick={addInstallment}
                  className="btn-outline w-full text-sm rounded-2xl py-2 flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fa-solid fa-plus"></i>เพิ่มงวดชำระ
                </button>
                {/*
              ไม่ใช่ด่าน เป็นคำเตือน. การปรับราคาหลังส่งของ (0051) ทำให้ยอด PO
              ขยับได้เสมอ กติกาที่บังคับให้เท่ากันจะกลายเป็นสิ่งที่ขวางการบันทึก
              งานจริง มากกว่าจะช่วยให้ตัวเลขถูก
            */}
                {schedule.length > 0 && Math.abs(scheduleSum - total) > 0.005 && (
                  <p className="text-xs mt-2" style={{ color: '#8A5A12' }}>
                    <i className="fa-solid fa-triangle-exclamation mr-1"></i>
                    รวมทุกงวด {fmt(scheduleSum)} ไม่เท่ายอดสุทธิ {fmt(total)} — ต่างกัน{' '}
                    {fmt(Math.abs(scheduleSum - total))}
                  </p>
                )}
              </div>
              {/*
            บัญชีรับชำระ (ร้านขอ 21 ก.ย. 2569) — which of this branch's แหล่งเงิน
            the ใบแจ้งหนี้ tells the customer to pay into. Beside the credit term
            because both are agreed when the order is taken. Left on the first
            option, the invoice prints the branch's ช่องทางการชำระเงิน as before.
          */}
              <div className="mb-5">
                <label className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-building-columns mr-1.5"></i>บัญชีรับชำระ
                </label>
                <select
                  aria-label="บัญชีรับชำระ"
                  value={o.payToAccountId ?? ''}
                  onChange={(e) =>
                    setO({ ...o, payToAccountId: e.target.value ? Number(e.target.value) : null })
                  }
                  className="field text-sm px-3 py-2 w-full"
                >
                  <option value="">ใช้ช่องทางการชำระเงินของสาขา</option>
                  {shopPayAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {payAccountLine(a)}
                    </option>
                  ))}
                </select>
                <p className="text-xs mt-1" style={{ color: 'var(--ink-faint)' }}>
                  พิมพ์ลงในใบแจ้งหนี้ ให้ลูกค้ารู้ว่าต้องโอนเงินเข้าบัญชีไหน —
                  ตั้งชื่อและเลขบัญชีได้ที่ การจัดการเงิน/บัญชี
                </p>
              </div>
              <div className="mb-5 rounded-2xl p-3.5" style={panelStyle(PANEL.returns)}>
                <p className="text-xs font-semibold mb-1" style={{ color: PANEL.returns.spine }}>
                  <i className="fa-solid fa-rotate-left mr-1.5"></i>การคืนสินค้า
                </p>
                {/*
                  บอกวิธีคืนไม่เต็มหน่วย ตรงที่คนกำลังจะกรอก (ร้านถาม 7 พ.ย. 2569).

                  ฟิล์มขายเป็นม้วน แต่ของที่คืนกลับมาวัดเป็นตารางฟุต และม้วนละ
                  ไม่เท่ากัน สินค้าที่ตั้ง "ปริมาณต่อหน่วย" ไว้แล้ว ช่องกรอกจะ
                  ถามเป็นตารางฟุตและหารให้เอง (0088) ประโยคนี้จึงเหลือไว้สำหรับ
                  สินค้าที่ยังไม่ได้ตั้ง — และบอกด้วยว่าตั้งได้ที่ไหน ไม่ใช่
                  ปล่อยให้หารมือไปตลอด
                */}
                {someReturnsLackUnit && (
                  <p className="text-xs mb-3" style={{ color: 'var(--ink-faint)' }}>
                    สินค้าที่ยังไม่ได้ตั้ง “ปริมาณต่อหน่วย” ต้องใส่เป็นสัดส่วนเอง — เช่น ฟิล์มม้วนละ
                    500 ตร.ฟ. คืนมา 300 ตร.ฟ. ให้ใส่ 0.6 (300 ÷ 500) · ตั้งขนาดต่อหน่วยได้ที่
                    สต็อกสินค้า แล้วช่องนี้จะให้กรอกเป็น ตร.ฟ. และหารให้เอง
                  </p>
                )}
                {o.returns.map((r, idx) => {
                  const unit = returnUnitOf(r.item);
                  /*
                    ตัวเลขที่โชว์ในช่องกรอก เมื่อสินค้ามีขนาดต่อหน่วย.

                    แปลงกลับจาก `qty` ทุกครั้ง ไม่ได้เก็บเลขตารางฟุตไว้เป็น
                    ข้อมูลอีกชุด — ถ้าเก็บสองที่ วันหนึ่งมันจะขัดกันเอง และตอนนั้น
                    จะไม่มีใครรู้ว่าของที่คืนจริงคือเท่าไหร่
                  */
                  const subUnitValue =
                    `${r.qty}` === '' ? '' : toSubUnits(Number(r.qty) || 0, unit.size);
                  return (
                    // flex-wrap เพราะแถวนี้มีห้าช่องแล้ว. On a narrow card the date and
                    // the bin drop to a second line instead of the bin being pushed off
                    // the right edge of the panel, where it was unreachable.
                    <div key={idx} className="flex flex-wrap gap-2 mb-2 items-start">
                      <select
                        value={returnValue(r)}
                        aria-label="สินค้าที่รับคืน"
                        onChange={(e) => {
                          const picked = returnOptions.find((op) => op.value === e.target.value);
                          updateReturnFields(idx, {
                            item: picked?.name ?? '',
                            itemUid: picked?.uid ?? '',
                          });
                        }}
                        className="field text-xs px-2.5 py-1.5 flex-1 min-w-0"
                      >
                        <option value="" disabled>
                          เลือกสินค้าที่เคยซื้อ...
                        </option>
                        {returnOptions.map((op) => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                      {/*
                      ถามด้วยหน่วยที่ของถูกวัดมาจริง (migration 0088).

                      ฟิล์มขายเป็นม้วน แต่ของที่คืนกลับมาวัดเป็นตารางฟุต ม้วนละ
                      500 บ้าง 250 บ้าง คืนมา 300 ตร.ฟ. จึงเป็น 0.6 ม้วน หรือ
                      1.2 ม้วน — ตัวเลขเดียวกัน ต่างกันสองเท่า การหารนั้นเคยเป็น
                      งานในหัวของคนรับของคืน ซึ่งผิดได้ และผิดทีเดียวคือคืนเงิน
                      ผิดกับสต็อกผิดพร้อมกัน

                      ร้านตั้งขนาดต่อหน่วยไว้ที่สินค้าครั้งเดียว ช่องนี้จึงถาม
                      เป็นตารางฟุตแล้วหารให้ ส่วนสินค้าที่ยังไม่ได้ตั้ง ยังถาม
                      เป็นสัดส่วนของหน่วยที่ขายเหมือนเดิม — `step="any"` ทั้งคู่
                      เพราะช่องที่ไม่บอก step เบราว์เซอร์ถือว่าเดินทีละ 1 และตี
                      ว่าทศนิยมคือค่าที่ผิด
                    */}
                      {unit.size > 0 ? (
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            aria-label={`จำนวนที่คืนรายการที่ ${idx + 1} (${unit.label})`}
                            value={subUnitValue}
                            onChange={(e) =>
                              updateReturn(
                                idx,
                                'qty',
                                e.target.value === ''
                                  ? ''
                                  : toSellingUnits(Number(e.target.value), unit.size),
                              )
                            }
                            className="field text-xs px-2.5 py-1.5 w-20"
                          />
                          <span className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                            {unit.label}
                          </span>
                        </div>
                      ) : (
                        <input
                          type="number"
                          step="any"
                          min="0"
                          aria-label={`จำนวนที่คืนรายการที่ ${idx + 1}`}
                          value={r.qty}
                          onChange={(e) => updateReturn(idx, 'qty', e.target.value)}
                          className="field text-xs px-2.5 py-1.5 w-20"
                        />
                      )}
                      <input
                        placeholder="เหตุผล"
                        value={r.reason}
                        onChange={(e) => updateReturn(idx, 'reason', e.target.value)}
                        className="field text-xs px-2.5 py-1.5 flex-1 min-w-0"
                      />
                      {/* The date the return reduces revenue on — see migration 0045. */}
                      <ThaiDateInput
                        value={r.date || ''}
                        onChange={(v) => updateReturn(idx, 'date', v)}
                        ariaLabel={`วันที่รับคืนรายการที่ ${idx + 1}`}
                        className="field text-xs px-2.5 py-1.5"
                      />
                      <button
                        onClick={() => removeReturn(idx)}
                        aria-label={`ลบรายการคืนสินค้าที่ ${idx + 1}`}
                        title="ลบรายการนี้"
                        className="text-xs px-2 rounded-lg flex-shrink-0"
                        style={{ color: '#B23A48' }}
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                      {/*
                  ของกลับเข้าชั้นเมื่อยืนยันแล้วเท่านั้น (migration 0054).

                  Writing down that a customer will return something and having
                  it back on the rack are days apart. Until somebody ticks this,
                  the goods are on a lorry and the count must not say otherwise.
                */}
                      {/*
                      คิดเงินคืนเท่าไหร่ — ให้เห็นตรงแถว ไม่ใช่เห็นแต่ยอดรวม.

                      การคืนไม่เต็มม้วนคือการหารที่คนกรอกทำในหัว (คืน 300 จาก
                      500 ตร.ฟ. = 0.6) บรรทัดนี้คือที่ที่เขาตรวจคำตอบของตัวเอง
                      ได้ทันที ก่อนที่ตัวเลขจะไปโผล่เป็นยอดรวมก้อนเดียวข้างล่าง
                      ที่แยกไม่ออกว่ามาจากแถวไหน
                    */}
                      {Number(r.qty) > 0 && returnUnitPrice(o, r) > 0 && (
                        <p className="text-xs w-full" style={{ color: 'var(--ink-soft)' }}>
                          {/*
                          การหารที่ระบบทำแทน ต้องเห็นว่าได้เท่าไหร่.

                          ช่องกรอกรับเป็นตารางฟุต แต่เงินกับสต็อกเดินด้วยจำนวน
                          หน่วยที่ขาย บรรทัดนี้คือที่เดียวที่ทั้งสองตัวเลขอยู่
                          ด้วยกัน — คนกรอกจึงจับได้ทันทีว่าตั้งขนาดม้วนผิด
                          (300 ตร.ฟ. ไม่ควรกลายเป็น 1.2 ม้วน ถ้าม้วนละ 500)
                        */}
                          {unit.size > 0 && (
                            <>
                              คืนมา {fmtQty(toSubUnits(Number(r.qty), unit.size))} {unit.label} ={' '}
                              {fmtQty(Number(r.qty))} หน่วย ·{' '}
                            </>
                          )}
                          คืนเงิน {fmt(Number(r.qty))} × {fmt(returnUnitPrice(o, r))} ={' '}
                          <b>{fmt(Number(r.qty) * returnUnitPrice(o, r))}</b>
                        </p>
                      )}
                      <div className="w-full">
                        {r.receivedAt ? (
                          <span className="text-xs" style={{ color: '#3F6B33' }}>
                            <i className="fa-solid fa-circle-check mr-1"></i>
                            รับของคืนแล้ว {fmtThaiDayString(r.receivedAt)} · คืนสต็อกแล้ว
                          </span>
                        ) : !savedReturnUids.has(r.uid ?? '') ? (
                          <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                            บันทึก PO ก่อน จึงจะยืนยันรับของคืนได้
                          </span>
                        ) : can('wholesale.updateStatus') ? (
                          <button
                            onClick={() => confirmReturn(idx)}
                            aria-label={`ยืนยันรับคืนรายการที่ ${idx + 1}`}
                            className="btn-outline text-xs rounded-xl px-3 py-1.5 font-medium"
                            style={{ color: '#3F6B33' }}
                          >
                            <i className="fa-solid fa-box-open mr-1.5"></i>ยืนยันว่าได้รับของคืนแล้ว
                          </button>
                        ) : (
                          <span className="text-xs" style={{ color: '#8A5A12' }}>
                            <i className="fa-regular fa-clock mr-1"></i>รอยืนยันว่าได้รับของคืน —
                            ยังไม่คืนสต็อก
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {returnError && (
                  <p className="text-xs mb-2" style={{ color: '#B23A48' }} role="alert">
                    {returnError}
                  </p>
                )}
                <button
                  onClick={addReturn}
                  className="btn-outline w-full text-sm rounded-2xl py-2 flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fa-solid fa-plus"></i>บันทึกการคืนสินค้า
                </button>
              </div>
              <div className="mb-5">
                <p className="text-xs font-medium mb-2" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-money-bill-transfer mr-1.5"></i>ปรับราคา
                  (กรณีเก็บเงินไม่ตรงยอดเรียกเก็บ แม้ส่งของแล้ว)
                </p>
                {/*
                  คำอธิบายอยู่ "เหนือแถว" ไม่ใช่ใต้ปุ่มเพิ่มรายการ (ร้านถาม 8 ธ.ค. 2569).

                  ร้านเปิดใบเดิมแล้วจำไม่ได้ว่าช่องนี้คือราคาหลังปรับ หรือจำนวนที่จะปรับ
                  — ซึ่งไม่ใช่ความผิดคนอ่าน คำอธิบายเดิมอยู่ใต้ปุ่มท้ายบล็อก ต้องเลื่อน
                  ผ่านทุกแถวไปจนสุดถึงจะเจอ และ placeholder ในช่องก็หายทันทีที่มีตัวเลข
                  คำตอบจึงต้องอยู่ "ก่อน" ช่องที่ต้องกรอก และอยู่ตลอดเวลา
                */}
                <div
                  className="rounded-xl p-2.5 mb-2 text-xs"
                  style={{ background: 'var(--paper)', color: 'var(--ink-soft)' }}
                >
                  <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                    ใส่ยอดใหม่ที่จะเรียกเก็บ — ระบบคิดส่วนต่างให้เอง
                  </p>
                  <p className="mt-1">
                    เช่น ยอดเดิม 10,000 ลูกค้าขอจ่าย 9,500 → ใส่{' '}
                    <b style={{ color: 'var(--ink)' }}>9,500</b> ไม่ต้องคิดเองว่าต่างกันเท่าไหร่
                  </p>
                  <p className="mt-1">
                    <b style={{ color: 'var(--ink)' }}>ต้องใส่เหตุผลทุกรายการ</b> —
                    เป็นหลักฐานว่าทำไมเก็บไม่เท่ายอดเดิม และเป็นสิ่งที่ผู้บริหารใช้ตัดสินใจอนุมัติ
                  </p>
                </div>
                {o.adjustments.map((a, idx) => {
                  const st = a.status || ADJUSTMENT_APPROVED;
                  const approved = st === ADJUSTMENT_APPROVED;
                  const rejected = st === ADJUSTMENT_REJECTED;
                  const savedAdj = savedAdjustmentUids.has(a.uid ?? '');
                  // uid มาตั้งแต่ตอนกดเพิ่มแถว ใช้เป็นกุญแจของตัวที่พิมพ์ค้างไว้ได้
                  // แถวจากไคลเอนต์รุ่นเก่าที่ไม่มี uid ถอยไปใช้ลำดับแทน
                  const rowKey = a.uid || `idx-${idx}`;
                  const adjAmount = Number(a.amount) || 0;
                  const adjBase = adjustmentBase(idx);
                  const reasonMissing = adjAmount !== 0 && !(a.reason ?? '').trim();
                  return (
                    <div
                      key={idx}
                      className="rounded-xl p-2.5 mb-2"
                      style={{
                        border: '1px solid var(--line)',
                        background: approved ? 'transparent' : 'var(--paper)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                        <span
                          className="text-xs font-medium px-2 py-0.5 rounded-full"
                          style={{
                            background: approved ? '#E7F0E3' : rejected ? '#F7E2E4' : '#FBF0D9',
                            color: approved ? '#4C7A3E' : rejected ? '#B23A48' : '#8A6A1F',
                          }}
                        >
                          <i
                            className={`fa-solid ${
                              approved
                                ? 'fa-circle-check'
                                : rejected
                                  ? 'fa-circle-xmark'
                                  : 'fa-clock'
                            } mr-1`}
                          ></i>
                          {st}
                        </span>
                        {rejected && a.rejectNote && (
                          <span className="text-xs" style={{ color: '#B23A48' }}>
                            {a.rejectNote}
                          </span>
                        )}
                      </div>
                      {/*
                        ป้ายกำกับอยู่เหนือช่อง ไม่ใช่ใน placeholder (ร้านขอ 8 ธ.ค. 2569).

                        placeholder หายทันทีที่มีตัวเลข ซึ่งก็คือตลอดเวลา เพราะช่องนี้
                        เกิดมาพร้อมยอดปัจจุบันอยู่แล้ว คนที่เปิดใบเก่าจึงเห็นแค่ตัวเลข
                        เปล่า ๆ แล้วต้องเดาว่ามันคือราคาใหม่ หรือจำนวนที่ปรับ
                      */}
                      <div className="flex gap-2 flex-wrap items-end">
                        <div className="w-40">
                          <p className="text-xs font-semibold mb-1" style={{ color: 'var(--ink)' }}>
                            ราคาใหม่ที่จะเรียกเก็บ
                          </p>
                          <input
                            type="number"
                            placeholder="ราคาใหม่"
                            aria-label={`ยอดใหม่ที่จะเรียกเก็บ รายการที่ ${idx + 1}`}
                            value={newTotalDraft[rowKey] ?? String(round2(adjBase - adjAmount))}
                            onChange={(e) => updateAdjustmentNewTotal(idx, rowKey, e.target.value)}
                            className="field text-xs px-2.5 py-1.5 w-full"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p
                            className="text-xs font-semibold mb-1"
                            style={{ color: reasonMissing ? '#B23A48' : 'var(--ink)' }}
                          >
                            เหตุผลที่ปรับ <span style={{ color: '#B23A48' }}>*</span>
                          </p>
                          <input
                            placeholder="เหตุผล เช่น ลูกค้าต่อรองราคาหลังส่งของ"
                            aria-label={`เหตุผลที่ปรับราคา รายการที่ ${idx + 1}`}
                            value={a.reason}
                            onChange={(e) => updateAdjustment(idx, 'reason', e.target.value)}
                            className="field text-xs px-2.5 py-1.5 w-full"
                            style={reasonMissing ? { borderColor: '#B23A48' } : undefined}
                          />
                        </div>
                        <button
                          onClick={() => removeAdjustment(idx)}
                          aria-label={`ลบรายการปรับราคาที่ ${idx + 1}`}
                          title="ลบรายการนี้"
                          className="text-xs px-2 rounded-lg flex-shrink-0"
                          style={{ color: '#B23A48' }}
                        >
                          <i className="fa-solid fa-trash"></i>
                        </button>
                      </div>
                      {/*
                        พิมพ์แล้วบอกเลยว่าเลขนั้นทำอะไร — เป็นคำ ไม่ใช่เครื่องหมาย.

                        เครื่องหมายลบหน้าตัวเลขอ่านพลาดได้ง่ายในช่องแคบ ๆ ส่วนประโยค
                        อ่านพลาดไม่ได้ สีตรงกับบรรทัด "ปรับราคา" ในกล่องสรุปยอดข้างล่าง
                        (แดง = ยอดลด, เขียว = ยอดเพิ่ม) สองที่จะได้ไม่พูดคนละภาษา
                      */}
                      {adjAmount !== 0 && (
                        <p
                          className="text-xs mt-1.5 font-medium"
                          style={{ color: adjAmount > 0 ? '#B23A48' : '#4C7A3E' }}
                        >
                          <i
                            className={`fa-solid ${adjAmount > 0 ? 'fa-arrow-down' : 'fa-arrow-up'} mr-1`}
                          ></i>
                          จากยอดเดิม {fmt(adjBase)} —{' '}
                          {adjAmount > 0 ? 'เก็บน้อยลง' : 'เก็บเพิ่มขึ้น'}{' '}
                          {fmt(Math.abs(adjAmount))} บาท
                          {!approved && ' (เมื่ออนุมัติแล้ว)'}
                        </p>
                      )}
                      {reasonMissing && (
                        <p className="text-xs mt-1" style={{ color: '#B23A48' }}>
                          <i className="fa-solid fa-circle-exclamation mr-1"></i>
                          ใส่เหตุผลด้วย — บันทึก PO ไม่ได้จนกว่าจะมีเหตุผล
                        </p>
                      )}
                      {/* The decision, for whoever holds the same key that approves a
                      below-standard price. A row the server has not seen yet can
                      only be saved first — the alternative is an error nobody
                      could act on. */}
                      {canApprovePrice && !approved && (
                        <div className="flex gap-2 mt-2 items-center flex-wrap">
                          {!savedAdj ? (
                            <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                              บันทึก PO ก่อน จึงจะอนุมัติได้
                            </span>
                          ) : (
                            <>
                              <button
                                onClick={() => decideAdjustment(idx, 'approve')}
                                aria-label={`อนุมัติการปรับราคารายการที่ ${idx + 1}`}
                                className="btn-outline text-xs rounded-xl px-3 py-1.5 font-medium"
                                style={{ color: '#4C7A3E' }}
                              >
                                <i className="fa-solid fa-circle-check mr-1.5"></i>
                                อนุมัติการปรับราคา
                              </button>
                              {!rejected && (
                                <button
                                  onClick={() => decideAdjustment(idx, 'reject')}
                                  aria-label={`ปฏิเสธการปรับราคารายการที่ ${idx + 1}`}
                                  className="btn-outline text-xs rounded-xl px-3 py-1.5 font-medium"
                                  style={{ color: '#B23A48' }}
                                >
                                  ปฏิเสธ
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {!canApprovePrice && st === ADJUSTMENT_PENDING && (
                        <p className="text-xs mt-2" style={{ color: '#8A5A12' }}>
                          <i className="fa-regular fa-clock mr-1.5"></i>รอผู้บริหาร/แอดมินอนุมัติ
                          ยังไม่ลดยอดเรียกเก็บ
                        </p>
                      )}
                    </div>
                  );
                })}
                {adjError && (
                  <p className="text-xs mb-2" style={{ color: '#B23A48' }} role="alert">
                    {adjError}
                  </p>
                )}
                <button
                  onClick={addAdjustment}
                  className="btn-outline w-full text-sm rounded-2xl py-2 flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fa-solid fa-plus"></i>เพิ่มรายการปรับราคา
                </button>
              </div>
              <div className="rounded-2xl p-4 mb-5" style={{ background: 'var(--paper)' }}>
                {hasBreakdown && (
                  <div className="flex justify-between text-sm mb-1">
                    <span style={{ color: 'var(--ink-soft)' }}>ยอดสินค้ารวม</span>
                    <span className="font-medium">{fmt(itemsTotal)}</span>
                  </div>
                )}
                {o.returns.length > 0 && (
                  <div className="flex justify-between text-sm mb-1">
                    <span style={{ color: 'var(--ink-soft)' }}>
                      การคืนสินค้า ({o.returns.length} รายการ)
                    </span>
                    <span className="font-medium" style={{ color: '#B23A48' }}>
                      -{fmt(returnsTotal)}
                    </span>
                  </div>
                )}
                {approvedAdjustmentCount > 0 && (
                  <div className="flex justify-between text-sm mb-1">
                    <span style={{ color: 'var(--ink-soft)' }}>
                      ปรับราคา ({approvedAdjustmentCount} รายการ)
                    </span>
                    <span
                      className="font-medium"
                      style={{ color: adjustmentsTotal >= 0 ? '#B23A48' : '#4C7A3E' }}
                    >
                      {adjustmentsTotal >= 0 ? '-' : '+'}
                      {fmt(Math.abs(adjustmentsTotal))}
                    </span>
                  </div>
                )}
                <div
                  className="flex justify-between text-sm mb-1"
                  style={hasBreakdown ? { borderTop: '1px solid var(--line)', paddingTop: 6 } : {}}
                >
                  <span style={{ color: 'var(--ink-soft)' }}>ยอดสุทธิ</span>
                  <span className="font-semibold">{fmt(total)}</span>
                </div>
                <div className="flex justify-between text-sm mb-1">
                  <span style={{ color: 'var(--ink-soft)' }}>ชำระแล้ว</span>
                  <span className="font-semibold">{fmt(paid)}</span>
                </div>
                {/* A customer who has handed over a cheque is in a different
                position from one who has sent nothing — but neither has paid,
                so this figure sits outside the arithmetic. */}
                {/* A reduction the customer has been promised but nobody has approved
                is not off the bill yet. Saying so here is the difference between
                a figure that looks wrong and one that explains itself. */}
                {pendingAdjustments > 0 && (
                  <div className="flex justify-between text-sm mb-1">
                    <span style={{ color: 'var(--ink-soft)' }}>
                      <i className="fa-regular fa-clock mr-1"></i>ปรับราคารออนุมัติ
                    </span>
                    <span className="font-semibold" style={{ color: '#B8860B' }}>
                      {fmt(pendingAdjustments)}
                    </span>
                  </div>
                )}
                {reported > 0 && (
                  <div className="flex justify-between text-sm mb-1">
                    <span style={{ color: 'var(--ink-soft)' }}>
                      <i className="fa-regular fa-clock mr-1"></i>แจ้งแล้ว รอยืนยัน
                    </span>
                    <span className="font-semibold" style={{ color: '#B8860B' }}>
                      {fmt(reported)}
                    </span>
                  </div>
                )}
                <div
                  className="flex justify-between text-sm pt-1"
                  style={{ borderTop: '1px solid var(--line)' }}
                >
                  <span style={{ color: 'var(--ink-soft)' }}>คงเหลือ</span>
                  <span
                    className="font-semibold"
                    style={{ color: total - paid <= 0 ? '#4C7A3E' : '#B23A48' }}
                  >
                    {total - paid <= 0 ? 'ชำระครบแล้ว' : fmt(total - paid)}
                  </span>
                </div>
              </div>
              <div className="mb-5">
                <p className="text-xs font-medium mb-3" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-money-bill-wave mr-1.5"></i>การรับชำระ
                </p>
                {o.payments.map((p, idx) => (
                  <PaymentRow
                    key={idx}
                    p={p}
                    idx={idx}
                    installments={o.installments ?? []}
                    methods={payableAccounts(payAccounts, o.shop).map((a) => a.name)}
                    onChange={updatePayment}
                    saved={savedPaymentUids.has(p.uid ?? '')}
                    canConfirm={canConfirmPayments}
                    panel={payPanel?.idx === idx ? payPanel : null}
                    onOpenPanel={openPayPanel}
                    onPanelChange={(patch) => setPayPanel(payPanel && { ...payPanel, ...patch })}
                    onSubmitPanel={submitPayPanel}
                    onCancelPanel={() => setPayPanel(null)}
                    error={payPanel?.idx === idx ? payError : ''}
                    folder={`${o.shop}/${o.id}`}
                    attachmentUrlAction={attachmentUrlAction}
                  />
                ))}
                <button
                  onClick={addPayment}
                  className="btn-outline w-full text-sm rounded-2xl py-2 flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fa-solid fa-plus"></i>เพิ่มรายการรับเงิน
                </button>
              </div>
              <div className="rounded-2xl p-4 mb-5" style={{ border: '1px solid var(--line)' }}>
                <p className="text-xs font-medium mb-3" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-file-invoice mr-1.5"></i>ออกเอกสาร
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {DOCS.map((d) => {
                    const allowed = docAllowed[d.key];
                    return (
                      <button
                        key={d.key}
                        onClick={() => allowed && issueDocument(d.key)}
                        disabled={!allowed}
                        className="rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2"
                        style={{
                          background: allowed ? 'var(--primary)' : 'var(--line)',
                          color: allowed ? '#fff' : 'var(--ink-faint)',
                          cursor: allowed ? 'pointer' : 'not-allowed',
                        }}
                      >
                        <i className={`fa-solid ${d.icon}`}></i>
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                {/*
              แผงกรอกข้อมูลการจัดส่ง.

              Inline under the document buttons rather than a dialog: it is not
              an interruption, it is the second half of pressing ใบส่งของ, and
              the person filling it in wants the PO still in front of them.
            */}
                {deliveryPanel && (
                  <div
                    className="rounded-xl p-3 mt-2"
                    style={{ border: '1px solid var(--line)', background: 'var(--surface-2)' }}
                  >
                    <p className="text-xs font-semibold mb-2">
                      <i className="fa-solid fa-truck-fast mr-1.5"></i>ข้อมูลการจัดส่ง
                    </p>
                    <p className="text-xs mb-3" style={{ color: 'var(--ink-faint)' }}>
                      ตัดสต็อกและนับเป็นยอดขายตามวันที่ของรอบนี้ จึงต้องมีหลักฐานติดไว้ด้วย —
                      ส่งครบทุกรายการเมื่อไหร่ PO จะเป็น “จัดส่งแล้ว” เอง
                    </p>
                    {/*
                  จำนวนที่ส่งรอบนี้ (0077).

                  ตั้งต้นที่ของที่ยังค้างทั้งหมด การส่งครั้งเดียวจบจึงยังเป็นการ
                  กดยืนยันครั้งเดียวเหมือนเดิม ส่วนการแบ่งส่งคือการแก้ตัวเลขลง
                */}
                    <p className="text-xs font-medium mb-1">จำนวนที่ส่งรอบนี้</p>
                    <div className="mb-3 space-y-1.5">
                      {progress.map((p) => (
                        <div key={p.uid || p.name} className="flex items-center gap-2">
                          <span className="text-xs flex-1 truncate" title={p.name}>
                            {p.name || '(ยังไม่ได้เลือกสินค้า)'}
                          </span>
                          <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                            ค้าง {p.remaining}/{p.ordered}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={p.remaining}
                            aria-label={`จำนวนที่ส่ง ${p.name}`}
                            value={deliveryPanel.qty[p.uid] ?? 0}
                            onChange={(e) =>
                              setDeliveryPanel({
                                ...deliveryPanel,
                                qty: { ...deliveryPanel.qty, [p.uid]: Number(e.target.value) },
                              })
                            }
                            className="field text-sm px-2 py-1 w-20 text-right"
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-xs font-medium">วันที่จัดส่ง</p>
                    <ThaiDateInput
                      ariaLabel="วันที่จัดส่ง"
                      value={deliveryPanel.date}
                      onChange={(v) => setDeliveryPanel({ ...deliveryPanel, date: v })}
                      className="field text-sm px-3 py-2 w-full mb-3"
                    />
                    <label className="text-xs font-medium" htmlFor="ws-delivery-note">
                      ขนส่ง / เลขพัสดุ / ผู้รับ <span style={{ color: '#B23A48' }}>*</span>
                    </label>
                    <textarea
                      id="ws-delivery-note"
                      rows={2}
                      value={deliveryPanel.note}
                      onChange={(e) => setDeliveryPanel({ ...deliveryPanel, note: e.target.value })}
                      placeholder="เช่น นิ่มซี่เส็ง เลขพัสดุ NMS123456 · คุณสมชายรับของ"
                      className="field text-sm px-3 py-2 w-full mb-3"
                    />
                    <label className="text-xs font-medium" htmlFor="ws-delivery-files">
                      แนบหลักฐาน (รูปใบส่งของที่เซ็นแล้ว / ใบรับของขนส่ง)
                      <span style={{ color: '#B23A48' }}> *</span>
                    </label>
                    <input
                      id="ws-delivery-files"
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      onChange={(e) =>
                        setDeliveryPanel({
                          ...deliveryPanel,
                          files: Array.from(e.target.files ?? []),
                        })
                      }
                      className="field text-sm px-3 py-2 w-full"
                    />
                    {deliveryPanel.files.length > 0 && (
                      <p className="text-xs mt-1.5" style={{ color: 'var(--ink-soft)' }}>
                        <i className="fa-solid fa-paperclip mr-1"></i>
                        {deliveryPanel.files.map((file) => file.name).join(', ')}
                      </p>
                    )}
                    {deliveryError && (
                      <p className="text-xs mt-2" style={{ color: '#B23A48' }} role="alert">
                        {deliveryError}
                      </p>
                    )}
                    <div className="flex gap-2 mt-3">
                      <button
                        onClick={submitDelivery}
                        disabled={deliveryBusy}
                        className="flex-1 rounded-xl py-2 text-sm font-semibold"
                        style={{
                          background: 'var(--primary)',
                          color: '#fff',
                          opacity: deliveryBusy ? 0.6 : 1,
                        }}
                      >
                        {deliveryBusy ? 'กำลังบันทึก…' : 'บันทึกการจัดส่ง แล้วพิมพ์ใบส่งของ'}
                      </button>
                      <button
                        onClick={() => setDeliveryPanel(null)}
                        disabled={deliveryBusy}
                        className="btn-outline rounded-xl py-2 px-4 text-sm"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </div>
                )}
                {/*
              จ่าหน้ากล่องส่งของ.

              Outside the grid on purpose: the shop issues exactly four
              documents and this is not one of them — it is a label for the
              outside of a box, with no amounts on it. Grouping it with the
              invoice would suggest it is paperwork the customer keeps.
            */}
                <button
                  onClick={() => doPrint('label')}
                  disabled={!o.customerId}
                  className="w-full mt-2 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 btn-outline"
                  style={{ cursor: o.customerId ? 'pointer' : 'not-allowed' }}
                >
                  <i className="fa-solid fa-box"></i>พิมพ์จ่าหน้ากล่อง (A5 แนวนอน)
                </button>
                {!o.customerId && (
                  <p className="text-xs mt-1.5" style={{ color: 'var(--ink-faint)' }}>
                    ต้องเลือกลูกค้าก่อน จึงจะพิมพ์จ่าหน้ากล่องได้
                  </p>
                )}
                {DOCS.filter((d) => !docAllowed[d.key]).map((d) => (
                  <p key={d.key} className="text-xs mt-1.5" style={{ color: 'var(--ink-faint)' }}>
                    {d.blocked}
                  </p>
                ))}
                {/* The one document that changes the books as well as printing. */}
                {o.deliveredAt && (
                  <p className="text-xs mt-2 font-medium" style={{ color: '#3F6B33' }}>
                    <i className="fa-solid fa-truck-fast mr-1.5"></i>
                    ส่งของแล้วเมื่อ {fmtThaiDayString(o.deliveredAt)} — นับเป็นยอดขายของวันนี้
                  </p>
                )}
                {/* หลักฐานที่บันทึกไว้ — the reason it was demanded is that somebody
                would one day need to look at it. */}
                {o.deliveryNote && (
                  <p className="text-xs mt-1" style={{ color: 'var(--ink-soft)' }}>
                    <i className="fa-solid fa-circle-info mr-1.5"></i>
                    {o.deliveryNote}
                  </p>
                )}
                <div className="mt-1">
                  <AttachmentLinks
                    paths={o.deliveryAttachments ?? []}
                    urlAction={attachmentUrlAction}
                  />
                </div>
              </div>
            </div>

            {/*
            ปุ่มที่ตัดสินชะตาของทั้งใบ อยู่เต็มความกว้างใต้สองคอลัมน์.

            ตัดหนี้สูญ ลบ PO และ บันทึก ไม่ได้เป็นของคอลัมน์ไหน และการวางไว้
            ท้ายคอลัมน์ใดคอลัมน์หนึ่งจะทำให้มันลอยอยู่กลางหน้า ข้าง ๆ ช่องที่
            ยังกรอกไม่เสร็จ
          */}
            <div className="min-w-0 xl:col-span-2">
              {total - paid > 0 && can('wholesale.badDebt') && (
                <button
                  onClick={markBadDebt}
                  className="w-full mb-3 text-xs py-2 rounded-xl font-medium"
                  style={{ color: '#B23A48', border: '1px solid #C24B57' }}
                >
                  <i className="fa-solid fa-triangle-exclamation mr-1.5"></i>แจ้งตัดเป็นหนี้สูญ
                  (ต้องผู้บริหารอนุมัติ)
                </button>
              )}
              {/*
            ลบ PO. Only on a saved PO — there is nothing to delete while it is
            still a draft, and ยกเลิก below already throws a draft away. Sits
            apart from ยกเลิก/บันทึก so the two cannot be confused at a glance.
          */}
              {!isNew && can('wholesale.delete') && onDeleteOrder && (
                <button
                  onClick={deleteOrder}
                  className="w-full mb-3 text-xs py-2 rounded-xl font-medium"
                  style={{ color: '#B23A48', border: '1px solid #C24B57' }}
                >
                  <i className="fa-solid fa-trash-can mr-1.5"></i>ลบ PO นี้
                </button>
              )}
              {deleteError && (
                <p className="text-xs mb-3 text-center" style={{ color: '#B23A48' }}>
                  {deleteError}
                </p>
              )}
              {saveError && (
                <p className="text-xs mb-3 text-center" style={{ color: '#B23A48' }} role="alert">
                  {saveError}
                </p>
              )}
              <div className="flex gap-3">
                <button
                  onClick={goBack}
                  className="btn-outline flex-1 rounded-2xl py-3 text-sm font-medium"
                >
                  ยกเลิก
                </button>
                <button
                  onClick={save}
                  className="btn-primary flex-1 rounded-2xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <i className="fa-solid fa-floppy-disk"></i>บันทึก PO
                </button>
              </div>
            </div>
          </div>
        </div>
        {mounted &&
          printMode === 'label' &&
          createPortal(
            /*
              จ่าหน้ากล่อง — ผู้รับตัวใหญ่กลางกระดาษ ผู้ส่งตัวเล็กมุมซ้ายบน.

              Sized for reading at arm’s length off a carton on a trolley, not
              for reading on a desk: the recipient is the only thing that has
              to be legible from a distance, so it gets the middle of the sheet
              and everything else stays out of its way.
            */
            <div
              className="print-area ship-label"
              style={{ display: 'flex', flexDirection: 'column', minHeight: '120mm' }}
            >
              {/*
                ขนาดตัวอักษรเพิ่มเป็นสองเท่าทั้งหมด ตามที่ร้านขอ (14 ก.ย. 2569): the
                label is read off a carton on a shelf or in a courier's van, not at
                arm's length. The recipient still dominates — it doubled too.
              */}
              <div style={{ fontSize: 22, lineHeight: 1.5 }}>
                <span style={{ fontWeight: 700 }}>ผู้ส่ง</span> {senderShopName}
                {sellerName && (
                  <>
                    <br />
                    {sellerName}
                    {seller?.phone ? ` โทร ${seller.phone}` : ''}
                  </>
                )}
                {!sellerName && shopInfo?.[o.shop]?.phone && (
                  <>
                    <br />
                    โทร {shopInfo[o.shop].phone}
                  </>
                )}
              </div>
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  textAlign: 'center',
                  padding: '0 6mm',
                }}
              >
                <p style={{ fontSize: 26, margin: '0 0 4mm', letterSpacing: 2 }}>ผู้รับ</p>
                <p style={{ fontSize: 60, fontWeight: 700, margin: 0, lineHeight: 1.2 }}>
                  {customerName(o.customerId, customers)}
                </p>
                {customerAddress && (
                  <p style={{ fontSize: 36, margin: '4mm 0 0', lineHeight: 1.4 }}>
                    {customerAddress}
                  </p>
                )}
                {customerPhone && (
                  <p style={{ fontSize: 36, margin: '3mm 0 0' }}>โทร {customerPhone}</p>
                )}
              </div>
              {/* Small, at the foot: which PO this box belongs to, for the
                  person matching cartons against paperwork at either end. */}
              <p style={{ fontSize: 20, textAlign: 'right', margin: 0 }}>{o.id}</p>
            </div>,
            document.body,
          )}
        {mounted &&
          printMode &&
          printMode !== 'label' &&
          createPortal(
            <div className="print-area">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  marginBottom: 16,
                }}
              >
                <div>
                  <h2 style={{ margin: 0 }}>
                    {shopInfo?.[o.shop]?.companyName || shopName(o.shop, shops)}
                  </h2>
                  {shopInfo?.[o.shop]?.companyName && (
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: '#333' }}>
                      {shopName(o.shop, shops)}
                    </p>
                  )}
                  {/*
                    ชื่อร้าน และชื่อพนักงานขาย เท่านั้น — ไม่มีที่อยู่.

                    เอกสารขายส่งทั้งสี่ใบใช้หัวเดียวกัน. A wholesale buyer rings
                    the person who sold to them; the address on a wholesale
                    document is noise that buries the one line they want, and
                    for a wholesale-only branch it is not even a place anyone
                    visits. The phone is appended when the rep has one on
                    record — the NAME prints either way.
                  */}
                  {sellerName ? (
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: '#333' }}>
                      {sellerName}
                      {seller?.phone ? ` โทร ${seller.phone}` : ''}
                    </p>
                  ) : (
                    shopInfo?.[o.shop]?.phone && (
                      <p style={{ margin: '4px 0 0', fontSize: 12, color: '#333' }}>
                        โทร {shopInfo[o.shop].phone}
                      </p>
                    )
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p style={{ margin: 0, fontSize: 12 }}>
                    เลขที่เอกสาร {sheet.prefix}-{o.id.replace('WS-', '')}
                  </p>
                  <h3 style={{ margin: '4px 0 0' }}>{sheet.title}</h3>
                  {/* The document's OWN date. A ใบส่งของ reprinted next month still
                      says the day the goods went out, because that is the day the
                      sale was earned. */}
                  <p style={{ fontSize: 12, margin: '2px 0 0' }}>วันที่ {sheet.dateText}</p>
                  {sheet.reference && (
                    <p style={{ fontSize: 11, margin: '2px 0 0', color: '#555' }}>
                      อ้างอิง {sheet.reference}
                      {sheet.referenceDate
                        ? ` · เปิด PO ${fmtThaiDayString(sheet.referenceDate.slice(0, 10))}`
                        : ''}
                    </p>
                  )}
                  {/*
                    กำหนดชำระเงิน — on the two documents that ask for money.

                    Not on the ใบรับคืน (nothing is being asked for) and not on
                    the ใบเสร็จ (it has already been paid). Printed in the
                    document’s own corner, next to its date, because "ลงวันที่
                    วันนี้ ครบกำหนดวันนั้น" is one thought.
                  */}
                  {o.dueAt && (printMode === 'invoice' || printMode === 'delivery') && (
                    <p
                      style={{
                        fontSize: 12,
                        margin: '4px 0 0',
                        fontWeight: 'bold',
                      }}
                    >
                      {schedule.length > 0 ? 'ชำระครบภายใน ' : 'กำหนดชำระเงิน '}
                      {fmtThaiDayString(o.dueAt)}
                    </p>
                  )}
                </div>
              </div>
              <table style={{ marginBottom: 12 }}>
                <tbody>
                  <tr>
                    <th style={{ width: '1%', whiteSpace: 'nowrap' }}>ลูกค้า</th>
                    <td>{customerName(o.customerId, customers)}</td>
                  </tr>
                  {customers.find((c) => c.id === o.customerId)?.address && (
                    <tr>
                      <th style={{ width: '1%', whiteSpace: 'nowrap' }}>ที่อยู่</th>
                      <td>{customers.find((c) => c.id === o.customerId)?.address}</td>
                    </tr>
                  )}
                  <tr>
                    <th style={{ width: '1%', whiteSpace: 'nowrap' }}>เลขที่ PO</th>
                    <td>{o.id}</td>
                  </tr>
                </tbody>
              </table>
              {/*
                ตารางงวดชำระ บนใบแจ้งหนี้ (0078).

                ใบแจ้งหนี้ที่บอกยอดแต่ไม่บอกว่าจ่ายเมื่อไหร่ ทำให้ลูกค้าไม่มี
                อะไรให้ยึด และร้านต้องไล่ทวงด้วยความจำ — ซึ่งเป็นเหตุผลเดียวกับ
                ที่ 0050 ใส่กำหนดชำระลงไปตั้งแต่แรก
              */}
              {printMode === 'invoice' && schedule.length > 0 && (
                <table style={{ marginBottom: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 70 }}>งวดที่</th>
                      <th>กำหนดชำระ</th>
                      <th style={{ width: 110, textAlign: 'right' }}>จำนวนเงิน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedule.map((inst, idx) => (
                      <tr key={inst.uid || idx}>
                        <td>{idx + 1}</td>
                        <td>
                          {fmtThaiDayString(inst.dueAt)}
                          {inst.note ? ` · ${inst.note}` : ''}
                        </td>
                        <td style={{ textAlign: 'right' }}>{fmt(inst.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <table style={{ marginBottom: 12 }}>
                <thead>
                  <tr>
                    <th>รายการ</th>
                    <th style={{ width: 60, textAlign: 'right' }}>จำนวน</th>
                    <th style={{ width: 90, textAlign: 'right' }}>ราคา/หน่วย</th>
                    <th style={{ width: 110, textAlign: 'right' }}>จำนวนเงิน</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.map((r, idx) => (
                    <tr key={idx}>
                      <td>{r.name}</td>
                      <td style={{ textAlign: 'right' }}>{r.qty}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(r.unit)}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(r.qty * r.unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sheet.showTotals && o.returns.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: '#B23A48',
                    marginBottom: 4,
                  }}
                >
                  <span>หัก การคืนสินค้า</span>
                  <span>-{fmt(returnsTotal)}</span>
                </div>
              )}
              {sheet.showTotals && approvedAdjustmentCount > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: adjustmentsTotal >= 0 ? '#B23A48' : '#4C7A3E',
                    marginBottom: 8,
                  }}
                >
                  <span>ปรับราคา</span>
                  <span>
                    {adjustmentsTotal >= 0 ? '-' : '+'}
                    {fmt(Math.abs(adjustmentsTotal))}
                  </span>
                </div>
              )}
              <table style={{ marginBottom: 12 }}>
                <tbody>
                  <tr>
                    <th style={{ fontWeight: 'bold' }}>ยอดรวมสุทธิ</th>
                    <td style={{ width: 110, fontWeight: 'bold', textAlign: 'right' }}>
                      {fmt(total)}
                    </td>
                  </tr>
                  {printMode === 'invoice' && paid > 0 && (
                    <>
                      <tr>
                        <th>ชำระแล้ว</th>
                        <td style={{ width: 110, textAlign: 'right' }}>-{fmt(paid)}</td>
                      </tr>
                      <tr>
                        <th style={{ fontWeight: 'bold' }}>คงเหลือที่ต้องชำระ</th>
                        <td style={{ width: 110, fontWeight: 'bold', textAlign: 'right' }}>
                          {fmt(total - paid)}
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
              <p
                style={{
                  textAlign: 'right',
                  fontStyle: 'italic',
                  margin: '0 0 16px',
                  fontSize: 12,
                }}
              >
                ({' '}
                {printMode === 'invoice'
                  ? thaiBahtText(paid > 0 ? total - paid : total)
                  : thaiBahtText(receiptTotal)}{' '}
                )
              </p>
              {printMode === 'receipt' && (
                <div style={{ marginBottom: 16 }}>
                  <p style={{ fontSize: 11, color: '#666', marginBottom: 4 }}>
                    รายละเอียดการรับชำระเงิน
                  </p>
                  <table style={{ fontSize: 11 }}>
                    <tbody>
                      {receiptPayments.map((p, idx) => (
                        <tr key={idx}>
                          <td style={{ padding: '3px 6px' }}>
                            {/*
                              วันที่อย่างเดียว ไม่มีแหล่งรับเงิน (ร้านขอ 27 ต.ค.
                              2569) — บัญชีที่เงินไปลงเป็นเรื่องของฝั่งร้าน ไม่ใช่
                              สิ่งที่ใบเสร็จรับรองให้ลูกค้า
                            */}
                            {p.date ? fmtThaiDayString(p.date) : '-'}
                            {/* เลขที่เช็ค ธนาคาร และวันที่หน้าเช็ค — อยู่ต่อ.

                                นี่ไม่ใช่แหล่งรับเงิน แต่เป็นตัวเช็คที่ลูกค้า
                                ยื่นมาเอง และใบเสร็จคือที่เดียวที่บันทึกไว้
                                A receipt that says only "รับเงินแล้ว 50,000"
                                against a cheque dated next month is read by
                                each side as meaning something different. These
                                three facts are what make it one document. */}
                            {p.chequeNo || p.chequeBank || p.chequeDate ? (
                              <span style={{ color: '#666' }}>
                                {' '}
                                (เช็ค {p.chequeNo || '-'}
                                {p.chequeBank ? ` ${p.chequeBank}` : ''}
                                {p.chequeDate ? ` ลงวันที่ ${fmtThaiDayString(p.chequeDate)}` : ''})
                              </span>
                            ) : null}
                            {p.status === PAYMENT_REPORTED && (
                              <span style={{ color: '#666' }}> — ยังไม่ได้ขึ้นเงิน</span>
                            )}
                          </td>
                          <td style={{ width: 110, textAlign: 'right', padding: '3px 6px' }}>
                            {fmt(p.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <th style={{ padding: '3px 6px' }}>รวมรับชำระ</th>
                        <td
                          style={{
                            width: 110,
                            fontWeight: 'bold',
                            textAlign: 'right',
                            padding: '3px 6px',
                          }}
                        >
                          {fmt(receiptTotal)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {receiptPayments.some((p) => p.status === PAYMENT_REPORTED) && (
                    <p style={{ fontSize: 11, color: '#666', margin: '6px 0 0' }}>
                      * ใบเสร็จนี้ออกตามเอกสารการชำระที่ได้รับ
                      หนี้จะถูกตัดเมื่อเช็คขึ้นเงินเรียบร้อยแล้ว
                    </p>
                  )}
                </div>
              )}
              {/* บัญชีรับชำระ that this PO names (0062) — the one place the
                  customer is told where the money goes. */}
              {printMode === 'invoice' && payToAccount && (
                <div style={{ marginBottom: 16 }}>
                  <p style={{ fontSize: 11, color: '#666', marginBottom: 4 }}>ชำระเงินเข้าบัญชี</p>
                  <p style={{ fontSize: 12, fontWeight: 'bold', margin: 0 }}>
                    {payAccountLine(payToAccount)}
                  </p>
                </div>
              )}
              {printMode === 'invoice' &&
                !payToAccount &&
                (shopInfo?.[o.shop]?.paymentChannels || []).filter(Boolean).length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <p style={{ fontSize: 11, color: '#666', marginBottom: 4 }}>
                      ช่องทางการชำระเงิน
                    </p>
                    <ul style={{ fontSize: 11, margin: 0, paddingLeft: 16 }}>
                      {shopInfo[o.shop].paymentChannels!.filter(Boolean).map((pc, idx) => (
                        <li key={idx}>{pc}</li>
                      ))}
                    </ul>
                  </div>
                )}
              {/* หมายเหตุสำหรับลูกค้า (0063) — the shop's own note never prints. */}
              {(o.customerNote ?? '').trim() && (
                <div
                  style={{
                    marginBottom: 12,
                    border: '1px solid #999',
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontSize: 11,
                  }}
                >
                  <span style={{ fontWeight: 'bold' }}>หมายเหตุ: </span>
                  <span style={{ whiteSpace: 'pre-wrap' }}>{o.customerNote}</span>
                </div>
              )}
              <div
                style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 44, fontSize: 12 }}
              >
                <span>
                  {/* ใบส่งของ and ใบรับคืนสินค้า need BOTH hands on them: one
                      side says the goods left, the other says they arrived, and
                      a delivery note with only the sender's name settles no
                      argument about a short delivery. */}
                  {sheet.signatures.map((who, i) => (
                    <span key={who} style={{ marginLeft: 28 }}>
                      {/* The issuer’s line is filled in: the PO already records
                          who sold it, and making them write their own name on
                          every copy is asking for a fact the system has. The
                          customer’s side stays blank — that signature is the
                          point of the document. */}
                      {i === 0 && sellerName && who !== 'ผู้รับของ' && who !== 'ผู้คืนสินค้า' ? (
                        <>
                          ลงชื่อ {sellerName} {who}
                        </>
                      ) : (
                        <>ลงชื่อ..................... {who}</>
                      )}
                    </span>
                  ))}
                </span>
              </div>
            </div>,
            document.body,
          )}
        <SavedToast message={saved} onDone={() => setSaved(null)} />
      </div>
    </OptionManageProvider>
  );
}

/**
  รายการรับชำระหนึ่งรายการ.

  Its own component because a payment stopped being one number on one date:
  it now carries a cheque, a status, and two more dates that arrive weeks
  apart. Inlined in the map it buried the rest of the panel.

  The confirm and bounce controls appear only for someone holding
  `wholesale.confirmPayment`, and only once the row has been saved — the
  server cannot confirm a row it has never seen, and "บันทึก PO ก่อน" is a
  more useful thing to read than the error that would otherwise come back.
  Hiding them is a convenience, not the gate: `confirm_order_payment` checks
  the capability itself.
 */
function PaymentRow({
  p,
  idx,
  installments,
  methods,
  onChange,
  saved,
  canConfirm,
  panel,
  onOpenPanel,
  onPanelChange,
  onSubmitPanel,
  onCancelPanel,
  error,
  folder,
  attachmentUrlAction,
}: {
  p: WsPayment;
  idx: number;
  /** ตารางงวดของ PO ใบนี้ — ว่างเมื่อไม่ได้แบ่งงวด (0078). */
  installments: WsInstallment[];
  /** The branch's แหล่งเงิน by name (0064). */
  methods: string[];
  onChange: (idx: number, k: keyof WsPayment, v: string | number | boolean | string[]) => void;
  saved: boolean;
  canConfirm: boolean;
  panel: { mode: 'confirm' | 'bounce'; on: string; note: string } | null;
  onOpenPanel: (idx: number, mode: 'confirm' | 'bounce') => void;
  onPanelChange: (patch: { on?: string; note?: string }) => void;
  onSubmitPanel: () => void;
  onCancelPanel: () => void;
  error: string;
  /** โฟลเดอร์ใน bucket — สาขา/เลข PO ให้ไฟล์เรียงตามใบที่มันเป็นหลักฐานให้ */
  folder: string;
  attachmentUrlAction?: (path: string) => Promise<{ url?: string; error?: string }>;
}) {
  const st = p.status || PAYMENT_RECEIVED;
  const received = st === PAYMENT_RECEIVED;
  const bounced = st === PAYMENT_BOUNCED;
  /*
    เช็คหรือไม่ — its own tick box (migration 0064).

    It used to be read off the method's wording ("เช็คธนาคารกสิกร"). The method
    is now the แหล่งเงิน the money will land in, which says nothing about how
    it was paid, so the cheque is its own answer. A row saved before, with the
    word in its method, still counts as one.
  */
  const isCheque = p.isCheque ?? (p.method || '').includes('เช็ค');

  return (
    <div
      className="rounded-xl p-2.5 mb-2.5"
      style={{
        border: '1px solid var(--line)',
        background: received ? 'transparent' : 'var(--paper)',
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <span
          className="text-xs font-medium px-2 py-0.5 rounded-full"
          style={{
            background: received ? '#E7F0E3' : bounced ? '#F7E2E4' : '#FBF0D9',
            color: received ? '#4C7A3E' : bounced ? '#B23A48' : '#8A6A1F',
          }}
        >
          <i
            className={`fa-solid ${
              received ? 'fa-circle-check' : bounced ? 'fa-circle-xmark' : 'fa-clock'
            } mr-1`}
          ></i>
          {st}
        </span>
        {received && p.clearedAt && (
          <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
            เงินเข้า {fmtThaiDayString(p.clearedAt)}
          </span>
        )}
        {bounced && (
          <span className="text-xs" style={{ color: '#B23A48' }}>
            เด้ง {p.bouncedAt ? fmtThaiDayString(p.bouncedAt) : ''}
            {p.bounceNote ? ` — ${p.bounceNote}` : ''}
          </span>
        )}
      </div>
      <div className="flex gap-2 mb-2">
        <input
          type="number"
          placeholder="จำนวนเงิน"
          aria-label="จำนวนเงินที่รับ"
          value={p.amount}
          onChange={(e) => onChange(idx, 'amount', e.target.value)}
          className="field text-xs px-2.5 py-1.5 w-28"
        />
        <div className="flex-1">
          <select
            aria-label="เงินเข้าแหล่งเงิน"
            value={p.method}
            onChange={(e) => onChange(idx, 'method', e.target.value)}
            className="field text-xs px-2.5 py-1.5 w-full"
          >
            <option value="" disabled>
              เลือกแหล่งเงินที่เงินเข้า...
            </option>
            {/* A method saved before 0064, or on an account since closed,
                stays selectable so an old PO still reads correctly. */}
            {(p.method && !methods.includes(p.method) ? [p.method, ...methods] : methods).map(
              (m) => (
                <option key={m} value={m}>
                  {methods.includes(m) ? m : m + LEGACY_METHOD_SUFFIX}
                </option>
              ),
            )}
          </select>
          {methods.length === 0 && (
            <p className="text-xs mt-1" style={{ color: '#B23A48' }}>
              สาขานี้ยังไม่มีแหล่งเงินให้เลือก — เพิ่มได้ที่ การจัดการเงิน/บัญชี
            </p>
          )}
        </div>
      </div>
      <label
        className="text-xs mb-2 flex items-center gap-1.5"
        style={{ color: 'var(--ink-soft)' }}
      >
        <input
          type="checkbox"
          checked={isCheque}
          onChange={(e) => onChange(idx, 'isCheque', e.target.checked)}
        />
        ชำระด้วยเช็ค
      </label>
      {/*
        เงินก้อนนี้เข้างวดไหน (0078).

        ขึ้นเฉพาะเมื่อ PO ใบนี้แบ่งงวดไว้ — ไม่แบ่งก็ไม่มีคำถามนี้. เว้นว่างได้
        และเป็นค่าตั้งต้นด้วย: เงินที่ไม่ได้ระบุงวดจะถูกไล่ลงงวดที่เก่าที่สุดที่
        ยังค้างให้เอง ระบบจึงไม่ทวงงวดที่เก็บเงินมาแล้วเพราะคนกรอกลืมจิ้ม
      */}
      {installments.length > 0 && (
        <div className="mb-2">
          <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
            ตัดเข้างวด
          </label>
          <select
            aria-label={`ตัดเข้างวด รายการรับเงินที่ ${idx + 1}`}
            value={p.installmentUid ?? ''}
            onChange={(e) => onChange(idx, 'installmentUid', e.target.value)}
            className="field text-xs px-2.5 py-1.5 w-full"
          >
            <option value="">ไม่ระบุ — ลงงวดที่ค้างเก่าสุดให้เอง</option>
            {installments.map((inst, i) => (
              <option key={inst.uid} value={inst.uid}>
                งวดที่ {i + 1}
                {inst.note ? ` · ${inst.note}` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="mb-2">
        <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
          วันที่รับชำระ
        </label>
        <ThaiDateInput
          ariaLabel="วันที่รับชำระ"
          value={p.date || ''}
          onChange={(v) => onChange(idx, 'date', v)}
          className="field text-xs px-2.5 py-1.5 w-full"
        />
      </div>
      {/* เลขที่เช็ค ธนาคาร และวันที่หน้าเช็ค — printed on the receipt, and what
          makes "เดือนหน้าจะมีเงินเข้าเท่าไหร่" answerable at all. */}
      {isCheque && (
        <div className="flex flex-col gap-2 mb-2">
          <div className="flex gap-2">
            <input
              placeholder="เลขที่เช็ค"
              aria-label="เลขที่เช็ค"
              value={p.chequeNo ?? ''}
              onChange={(e) => onChange(idx, 'chequeNo', e.target.value)}
              className="field text-xs px-2.5 py-1.5 flex-1"
            />
            {/*
              ธนาคารเลือกจากรายการ ไม่ใช่พิมพ์เอง (ร้านขอ 6 พ.ย. 2569).

              ช่องพิมพ์เปล่าทำให้ธนาคารเดียวกันถูกบันทึกได้หลายแบบ — "กสิกรไทย",
              "KBANK", "ธ.กสิกร" — แล้วเช็คของธนาคารเดียวกันก็ไม่รวมกันในรายการ
              เช็คค้างรับ ส่วนชื่อที่พิมพ์ไว้ก่อนหน้านี้ยังอยู่ในรายการให้เลือก
              การเปิดใบเก่ามาแก้เรื่องอื่นจึงไม่ล้างธนาคารทิ้ง
            */}
            <select
              aria-label="ธนาคารของเช็ค"
              value={p.chequeBank ?? ''}
              onChange={(e) => onChange(idx, 'chequeBank', e.target.value)}
              className="field text-xs px-2.5 py-1.5 flex-1"
            >
              <option value="">เลือกธนาคาร...</option>
              {bankOptions(p.chequeBank).map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              วันที่หน้าเช็ค
            </label>
            <ThaiDateInput
              ariaLabel="วันที่หน้าเช็ค"
              value={p.chequeDate ?? ''}
              onChange={(v) => onChange(idx, 'chequeDate', v)}
              className="field text-xs px-2.5 py-1.5 w-full"
            />
          </div>
        </div>
      )}
      {/*
        หลักฐานการชำระเงิน — ไฟล์จริง ไม่ใช่ชื่อไฟล์ (0086).

        ของเดิมเป็นช่องแนบปลอม: มันเก็บ `file.name` ลง state แล้วทิ้งตัวไฟล์
        ไป และ `order_payments` ก็ไม่มีคอลัมน์ให้เก็บด้วยซ้ำ ชิปเขียวจึงขึ้น
        ครบทุกครั้ง แล้วหายไปตอนรีเฟรช — คนกรอกเชื่อว่าแนบแล้ว ทั้งที่ไม่เคยมี
        ไฟล์ไหนขึ้นไปเลย ตัวเดียวกับที่ใบงานใช้แนบสลิป ต่างแค่ bucket
      */}
      <AttachmentField
        label="แนบหลักฐานการชำระเงิน (เลือกได้หลายไฟล์)..."
        paths={p.attachments || []}
        onChange={(next) => onChange(idx, 'attachments', next)}
        folder={folder}
        bucket="wholesale-attachments"
        urlAction={attachmentUrlAction}
      />
      {canConfirm && !panel && (
        <div className="flex gap-2 mt-2.5">
          {!saved ? (
            <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
              บันทึก PO ก่อน จึงจะยืนยันเงินเข้าได้
            </span>
          ) : (
            <>
              {!received && (
                <button
                  onClick={() => onOpenPanel(idx, 'confirm')}
                  className="btn-outline text-xs rounded-xl px-3 py-1.5 font-medium"
                  style={{ color: '#4C7A3E' }}
                >
                  <i className="fa-solid fa-circle-check mr-1.5"></i>ยืนยันเงินเข้า
                </button>
              )}
              {!bounced && (
                <button
                  onClick={() => onOpenPanel(idx, 'bounce')}
                  className="btn-outline text-xs rounded-xl px-3 py-1.5 font-medium"
                  style={{ color: '#B23A48' }}
                >
                  <i className="fa-solid fa-circle-xmark mr-1.5"></i>เช็คเด้ง
                </button>
              )}
            </>
          )}
        </div>
      )}
      {panel && (
        <div
          className="rounded-xl p-2.5 mt-2.5 flex flex-col gap-2"
          style={{ border: '1px solid var(--line)', background: 'var(--surface)' }}
        >
          <div>
            <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              {panel.mode === 'confirm' ? 'วันที่เงินเข้าจริง' : 'วันที่เช็คเด้ง'}
            </label>
            <ThaiDateInput
              ariaLabel={panel.mode === 'confirm' ? 'วันที่เงินเข้าจริง' : 'วันที่เช็คเด้ง'}
              value={panel.on}
              onChange={(v) => onPanelChange({ on: v })}
              className="field text-xs px-2.5 py-1.5 w-full"
            />
          </div>
          {panel.mode === 'bounce' && (
            <input
              placeholder="เหตุผล เช่น เงินในบัญชีไม่พอ"
              aria-label="เหตุผลที่เช็คเด้ง"
              value={panel.note}
              onChange={(e) => onPanelChange({ note: e.target.value })}
              className="field text-xs px-2.5 py-1.5 w-full"
            />
          )}
          {error && (
            <p className="text-xs" style={{ color: '#B23A48' }} role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              onClick={onSubmitPanel}
              className="btn-primary text-xs rounded-xl px-3 py-1.5 font-medium flex-1"
            >
              {panel.mode === 'confirm' ? 'ยืนยันว่าเงินเข้าแล้ว' : 'บันทึกว่าเช็คเด้ง'}
            </button>
            <button
              onClick={onCancelPanel}
              className="btn-outline text-xs rounded-xl px-3 py-1.5 font-medium"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
