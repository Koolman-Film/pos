import { dateInputValue } from '@/lib/domain/now';
import { newPaymentUid } from '@/lib/domain/paymentUid';

import { branchShare, finnixShare, itemTotal, type ItemShare } from '@/lib/domain/finnixShare';
import { qtyProducts } from '@/lib/domain/techQty';

import type { Ticket, TicketSavePayload } from './types';

/**
 * `YYYY-MM-DD` for a `date` column, read off the LOCAL calendar.
 *
 * This used to be `new Date(d + 'T00:00:00').toISOString().slice(0, 10)`, which
 * parses local midnight and then reports it in UTC — in Asia/Bangkok that is
 * 17:00 the PREVIOUS day, so every save walked each payment date one day
 * backwards. Same defect the accounting dates had.
 */
const toISODate = (d: string) => (d ? dateInputValue(new Date(d + 'T00:00:00')) : '');

/**
 * จำนวนต่อสินค้า เฉพาะสินค้าที่ยังอยู่บนบรรทัดนี้ (ร้านแจ้งจากระบบจริง 7 ธ.ค. 2569).
 *
 * THE BUG. `actualQtyMap` คีย์ด้วยชื่อสินค้า และไม่มีใครลบคีย์เก่าทิ้งตอน
 * เปลี่ยนสินค้าบนบรรทัด ฟอร์มวาดช่องกรอกจากสินค้าปัจจุบันเท่านั้น คีย์เก่าจึง
 * มองไม่เห็นบนจอ แต่ยังถูกส่งขึ้นไปทุกครั้งที่บันทึก
 *
 * ผลคือใบงานที่ตัดสต็อกไปแล้ว พอแก้เป็นสินค้าตัวอื่น `syncTicketStock` เทียบ
 * ของเดิมที่เก็บไว้กับของที่ส่งมา แล้วเห็นว่าตัวเก่า "เท่าเดิม" จึงไม่คืนอะไร
 * ส่วนตัวใหม่ถูกตัดตามปกติ — ของหายจากระบบทั้งที่ยังอยู่บนชั้น และตัวใหม่ติดลบ
 *
 * WHY HERE. จุดนี้คือที่ที่ร่างกลายเป็น payload ทางเดียวที่ของจะหลุดจากบรรทัด
 * มีหลายทาง (เปลี่ยนสินค้า ถอดตำแหน่ง เปลี่ยนเป็นงานบริการ) การตัดที่ปลายทาง
 * ที่เดียวจึงครอบได้ทุกทาง และใช้ `qtyProducts` ตัวเดียวกับที่ฟอร์มใช้วาดช่อง
 * — แถวที่ส่งไป กับแถวที่คนกรอก จึงเป็นแถวเดียวกันโดยโครงสร้าง
 *
 * SELF-HEALING. ใบที่คีย์ค้างอยู่แล้วในฐานข้อมูล จะคืนของให้เองตอนบันทึกครั้ง
 * ต่อไป เพราะของเดิมยังมีคีย์นั้น แต่ของที่ส่งไปไม่มีแล้ว — ผลต่างจึงเป็นบวก
 */
function qtyForProductsOnLine(
  map: Record<string, number | string> | undefined,
  item: { category?: string; sold?: string; positions?: { product?: string }[] },
): Record<string, number> {
  const onLine = new Set(
    qtyProducts({
      category: item.category ?? '',
      sold: item.sold ?? '',
      positions: item.positions,
    }),
  );
  return Object.fromEntries(
    Object.entries(map ?? {})
      .map(([name, qty]) => [name, Number(qty)] as const)
      .filter(([name, qty]) => onLine.has(name) && Number.isFinite(qty) && qty !== 0),
  );
}

/**
 * Flatten the client ticket into the plain-JSON payload the create/update
 * server actions accept.
 *
 * Schema gap (flagged for review): the `tickets` table has no columns for
 * `notes`, `created_by`, `qc_photos`, `install_confirmed(_at)` or
 * `status_history` (status history is its own table). Since a Wave 4 module task
 * must not alter migration `0004`, these fields are carried inside the free-form
 * `extras` jsonb under a reserved `__meta` key and reconstructed on load.
 */
/**
 * รายได้ / รับแทน ของทั้งใบงาน, from its lines (0068).
 *
 * A job with nothing priced yet is the branch's — what a blank ticket has
 * always been — unless the form says otherwise, which is the default its lines
 * will inherit. A MIXED job is not รับแทน: it did earn the shop something, and
 * calling the whole thing held would lose that. The per-line flags carry the
 * real split.
 */
export function ticketRevenueKind(items: ItemShare[], formAnswer?: string): 'รายได้' | 'รับแทน' {
  const priced = items.filter((i) => Number(i.soldPrice || 0) > 0);
  if (priced.length === 0) return formAnswer === 'รับแทน' ? 'รับแทน' : 'รายได้';
  /*
    อ่านจากจำนวนเงิน ไม่ใช่จากธงของแต่ละบรรทัด (0084).

    ตั้งแต่ 0084 ธงของบรรทัดถูกคำนวณจากตัวเลขในฐานข้อมูล ร่างบนหน้าจอจึงถือแต่
    ตัวเลข — ถามธงตรงนี้จะได้คำตอบของเมื่อวานเสมอ

    "ทั้งใบเป็นของ Finnix" คือทุกบรรทัดที่มีราคาไม่เหลือส่วนของสาขาเลย บรรทัด
    ที่แบ่งกันทำให้ทั้งใบไม่ใช่ รับแทน ซึ่งถูก: ใบนี้หาเงินให้สาขาได้จริง
  */
  return priced.every((i) => branchShare(i) <= 0.005) ? 'รับแทน' : 'รายได้';
}

/**
 * ครึ่งของ `extras` ที่หน้าจอไม่เคยเห็น — หมายเหตุ ผู้บันทึก ของแถม รูป QC.
 *
 * ตัวโหลด (app/(app)/tickets/data.ts) แกะ `__meta` ออกจาก `extras` แล้วกระจาย
 * เป็นฟิลด์ของ `Ticket` ดังนั้น `t.extras` บนหน้าจอ**ไม่มี `__meta` อยู่เลย`
 * ใครก็ตามที่เขียน `extras` กลับลงฐานข้อมูล ต้องประกอบ `__meta` กลับเข้าไปเอง
 * ไม่งั้นข้อมูลครึ่งนั้นหายทั้งก้อน (ร้านแจ้ง 22 ธ.ค. 2569 — ใบ JT-CM-00233
 * หมายเหตุหายไปเองโดยไม่มีใครลบ)
 *
 * แยกออกมาเป็นฟังก์ชันเพื่อให้มีที่เดียว: ทางบันทึกแบบแคบ (ข้อมูลเพิ่มเติม,
 * วันนัด) เรียกตัวนี้ได้โดยไม่ต้อง serialize ทั้งใบ
 */
export function ticketMeta(t: Ticket): Record<string, unknown> {
  return {
    notes: t.notes ?? '',
    // Blank entries are dropped rather than stored as '': a category the user
    // typed in and then cleared should leave nothing behind.
    notesByCategory: Object.fromEntries(
      Object.entries(t.notesByCategory ?? {}).filter(([cat, note]) => cat && note.trim()),
    ),
    wrapOptions: t.wrapOptions ?? [],
    createdBy: t.createdBy ?? '',
    qcBy: (t.qcBy ?? '').trim(),
    qcPhotos: t.qcPhotos ?? [],
    qcAlbumUrl: (t.qcAlbumUrl ?? '').trim(),
    installConfirmed: !!t.installConfirmed,
    installConfirmedAt: t.installConfirmedAt ?? '',
  };
}

/** `extras` ที่พร้อมเขียนลงฐานข้อมูล — ของบนหน้าจอ บวก `__meta` ที่ซ่อนอยู่. */
export function extrasForSave(t: Ticket, extras?: Ticket['extras']): Record<string, unknown> {
  return { ...(extras ?? t.extras ?? {}), __meta: ticketMeta(t) };
}

export function serializeTicket(t: Ticket, isNew: boolean): TicketSavePayload {
  const extras = extrasForSave(t);

  return {
    id: t.id,
    isNew,
    shop: t.shop,
    customer: t.customer,
    phone: t.phone,
    plate: t.plate,
    carType: t.carType,
    brand: t.brand,
    model: t.model,
    color: t.color,
    serviceType: t.serviceType,
    status: t.status,
    bookingChannel: t.bookingChannel,
    revenueKind: ticketRevenueKind(t.items, t.revenueKind),
    techByCategory: t.techByCategory || {},
    dropOffDate:
      t.dropOffDateObj instanceof Date
        ? t.dropOffDateObj.toISOString()
        : new Date(t.dropOffDateObj).toISOString(),
    pickupDate:
      t.pickupDateObj instanceof Date
        ? t.pickupDateObj.toISOString()
        : new Date(t.pickupDateObj).toISOString(),
    extras,
    items: t.items.map((i) => ({
      category: i.category,
      booked: i.booked || '',
      bookedPrice: Number(i.bookedPrice || 0),
      sold: i.sold || '',
      soldPrice: Number(i.soldPrice || 0),
      // The cheer-up baseline. Dropped here until migration 0015, which is why
      // สินค้าที่สนใจ came back empty every time a ticket was reopened.
      interested: i.interested || '',
      interestedPrice: Number(i.interestedPrice || 0),
      discountType: i.discountType ?? null,
      discountValue:
        i.discountValue != null && i.discountValue !== '' ? Number(i.discountValue) : null,
      positions: (i.positions || []).map((p) => ({
        position: p.position,
        product: p.product || '',
        price: Number(p.price || 0),
      })),
      // Recorded actual usage. This was previously dropped here, which meant the
      // technician's numbers never reached the server and no stock ever moved.
      // Blank/non-numeric entries are discarded rather than sent as NaN.
      // รายได้สาขา / รับแทน ของรายการนี้ (0068). Anything but the held word
      // is the branch's, so a draft from before the field existed reads right.
      // ฐานข้อมูลคำนวณธงจากตัวเลขนี้เองและหนีบเพดานให้ (0084) — ที่ส่งไปด้วย
      // เป็นเพียงคำตอบเดียวกันที่คิดจากตัวเลขเดียวกัน จะได้ไม่มี payload ที่
      // ขัดกับตัวเองไปถึงฐานข้อมูล
      // บรรทัดที่ยังไม่มีราคาไม่มีเงินให้แบ่ง ธงที่ร่างถืออยู่จึงเป็นคำตอบเดียวที่มี
      revenueKind:
        itemTotal(i) <= 0.005
          ? i.revenueKind === 'รับแทน'
            ? 'รับแทน'
            : 'รายได้'
          : branchShare(i) <= 0.005
            ? 'รับแทน'
            : 'รายได้',
      finnixAmount: finnixShare(i),
      finnixDocNo: (i.finnixDocNo ?? '').trim(),
      /*
        วันของบรรทัดนี้ — ว่างคือ "ใช้วันของใบงาน" (0089).

        ผ่าน `toISODate` เหมือนวันที่รับเงิน ด้วยเหตุผลเดียวกัน: `toISOString`
        ตรง ๆ บนเที่ยงคืนตามเวลาไทย จะรายงานเป็น 17:00 ของเมื่อวาน แล้ววันก็
        เดินถอยหลังหนึ่งวันทุกครั้งที่บันทึก
      */
      receivedAt: toISODate(i.receivedAt || ''),
      deliveredAt: toISODate(i.deliveredAt || ''),
      actualQty: qtyForProductsOnLine(i.actualQtyMap, i),
      reworkQty: qtyForProductsOnLine(i.reworkQtyMap, i),
    })),
    payments: t.payments.map((p) => ({
      type: p.type,
      method: p.method,
      amount: Number(p.amount || 0),
      // วันที่รับเงินจริง. The blank fallback is the last resort only: the form
      // fills a new row in with today, and a row loaded from the database
      // carries its own date, so it reaches the server set either way. If it
      // ever does arrive empty, migration 0060 keeps the stored date by `uid`
      // rather than moving the money to today.
      paidAt: toISODate(p.date || '') || dateInputValue(new Date()),
      uid: p.uid || newPaymentUid(),
      // Storage paths for the transfer slips (migration 0018). These were
      // dropped here entirely — `ticket_payments` had no column for them — so a
      // slip attached to a payment never survived the save.
      attachments: (p.attachments ?? []).filter(Boolean),
    })),
  };
}
