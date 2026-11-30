import { shopDayKey } from './format';
import { FILM_SUB_UNIT, toSubUnits, unitLabelOf, unitSizeOf } from './unitSize';

/**
 * รายงานสต็อก: ยกมา · รับเข้า · ใช้ไป · คงเหลือ (ร้านขอ 30 พ.ย. 2569).
 *
 * ━━ ทำไมอ่านจากสมุดบัญชี ไม่ใช่จากยอดคงเหลือวันนี้ ━━
 *
 * `stock.qty` บอกได้อย่างเดียวว่าตอนนี้เหลือเท่าไหร่ ส่วนคำถามของรายงานคือ
 * "เดือนที่แล้วเริ่มต้นเท่าไหร่ รับเข้าเท่าไหร่ ใช้ไปเท่าไหร่" ซึ่งตอบได้จาก
 * สมุดบัญชีเท่านั้น (migration 0026) และทุกแถวในสมุดเก็บจำนวนก่อน/หลังไว้ด้วย
 * ยอดยกมาจึงเป็น "จำนวนก่อน" ของการเคลื่อนไหวแรกในช่วง ไม่ใช่ตัวเลขที่ต้อง
 * ไล่บวกย้อนหลังเอาเอง — ซึ่งถ้าไล่บวกเองแล้วมีแถวไหนหาย ยอดจะเพี้ยนเงียบ ๆ
 *
 * ━━ ใช้ปกติ กับ งานแก้ไข ━━
 *
 * สมุดบัญชีไม่รู้ว่าฟิล์มที่ตัดไปเป็นของงานแรกหรืองานแก้ — มันรู้แค่ว่าตัด
 * ให้ใบงานไหน ตัวเลขงานแก้จึงมาจากช่องที่ช่างกรอกไว้ในใบงาน (migration 0091)
 * ไม่ใช่การเดาจากธง "แก้งาน" ของทั้งใบ
 *
 * ของที่กรอกไว้มากกว่าที่ตัดจริงในช่วงนี้ ถูกตัดลงมาเท่าที่ตัดจริง — ไม่งั้น
 * "ใช้ปกติ" จะติดลบ ซึ่งเป็นตัวเลขที่ไม่มีความหมายและทำให้คนเลิกเชื่อทั้งใบ
 */

/** หนึ่งสินค้า เท่าที่รายงานต้องรู้. */
export type ReportProduct = {
  id: number;
  name: string;
  shortName?: string;
  category: string;
  shop: string;
  /** คงเหลือตอนนี้ — ใช้กับสินค้าที่ไม่มีความเคลื่อนไหวในช่วงเลย. */
  qty: number;
  unitSize?: number;
  unitLabel?: string;
};

/** หนึ่งแถวในสมุดบัญชีสต็อก. */
export type ReportMovement = {
  itemName: string;
  shop: string;
  kind: string;
  documentId: string;
  change: number;
  qtyBefore: number;
  qtyAfter: number;
  /** ISO timestamp. */
  movedAt: string;
};

export type StockReportRow = {
  product: ReportProduct;
  /** หน่วยที่ขาย — ม้วน ชิ้น หรือ ตร.ฟ. แล้วแต่สินค้า. */
  opening: number;
  received: number;
  /** ใช้ไปทั้งหมด = ใช้ปกติ + งานแก้ไข. */
  used: number;
  usedNormal: number;
  usedRework: number;
  closing: number;
  /** กี่คันทั้งหมด — ใบงานที่ไม่ซ้ำกันที่ตัดของตัวนี้ไปในช่วง. */
  cars: number;
  /** กี่คันที่ใช้ของตัวนี้กับงานปกติ. */
  carsNormal: number;
  /** กี่คันที่ใช้ของตัวนี้กับงานแก้/ของเสีย. */
  carsRework: number;
  /**
   * เลขที่ใบงานของแต่ละฝั่ง — ไว้ให้แถวรวมนับคันที่ไม่ซ้ำกันข้ามสินค้า.
   *
   * รถคันเดียวที่ติดทั้งฟิล์มกรองแสงและฟิล์มกันรอย ถูกนับในสองแถว การบวก
   * ตัวเลขของทุกแถวเข้าด้วยกันจึงได้มากกว่าจำนวนรถจริง แถวรวมต้องรวมเซตนี้
   * แล้วค่อยนับ
   */
  ticketsNormal: string[];
  ticketsRework: string[];
  /** ตารางฟุต — เท่ากับหน่วยที่ขายเมื่อสินค้านั้นขายเป็นตารางฟุตอยู่แล้ว. */
  sqft: {
    opening: number;
    received: number;
    used: number;
    usedNormal: number;
    usedRework: number;
    closing: number;
  };
  /** ชื่อหน่วยที่ตัวเลขหลักใช้ เช่น ตร.ฟ. — ของที่ไม่มีหน่วยย่อยคือชิ้น/หน่วย. */
  subUnit: string;
  /**
   * ชื่อหน่วยที่สั่งซื้อ — ว่าง = ตัวเลขเดียวกับหน่วยหลัก ไม่ต้องมีบรรทัดที่สอง.
   *
   * ฟิล์มสั่งเป็นม้วนแต่คุยกันเป็นตารางฟุต สองหน่วยนี้จึงต้องอยู่คู่กันในแถว
   * เดียว — และเคยสลับกันมาแล้วตอนตรวจของจริง (เลขม้วนถูกเขียนกำกับว่า ตร.ฟ.)
   */
  sellUnit: string;
  /** คงเหลือต่ำกว่าเกณฑ์ ต้องเบิกเพิ่ม. */
  reorder: boolean;
};

export type StockReport = {
  rows: StockReportRow[];
  /** รวมทุกแถว — เฉพาะตารางฟุต เพราะหน่วยที่ขายของต่างสินค้าบวกกันไม่ได้. */
  totals: { openingSqft: number; receivedSqft: number; usedSqft: number; closingSqft: number };
  /** สินค้าที่ต้องเบิกเพิ่ม. */
  reorderCount: number;
};

/** เกณฑ์ "ให้เบิก" — ต่ำกว่านี้คือต้องสั่งเพิ่ม (ร้านกำหนด 30 พ.ย. 2569). */
export const LOW_SQFT = 100;

/**
 * หมวดเดียวที่เตือนให้เบิก (ร้านกำหนด 30 พ.ย. 2569).
 *
 * "อย่างอื่นไม่ต้องสต๊อกเยอะ" — ลำโพง กล้อง สเปรย์ สั่งเมื่อมีงานเข้า ส่วน
 * ฟิล์มกรองแสงคือของที่ขาดแล้วงานหยุด และเป็นตัวเดียวที่ต้องมีคาร้านไว้เสมอ
 *
 * ก่อนหน้านี้เตือนทุกอย่างที่วัดเป็นตารางฟุต ซึ่งลากฟิล์มกันรอยติดมาด้วย และ
 * ก่อนหน้านั้นอีกเตือนทั้งทะเบียนสินค้า — ธงที่ขึ้นกับเกือบทุกแถว ไม่ได้บอก
 * อะไรเลย
 */
export const REORDER_CATEGORY = 'ฟิล์มกรองแสง';

/** ใบงานหนึ่งใบใช้ของไปกับงานแก้เท่าไหร่ — ชื่อสินค้า → จำนวน หน่วยที่ขาย. */
export type ReworkByTicket = Record<string, Record<string, number>>;

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
/**
 * ปัดสองตำแหน่ง และกัน -0 ไม่ให้หลุดออกไป.
 *
 * `-sum([])` ได้ -0 ซึ่งพิมพ์ออกมาเป็น "-0" บนกระดาษ และอ่านเหมือนตัวเลขติดลบ
 * ที่ไม่มีใครอธิบายได้ ทั้งที่แปลว่าไม่มีความเคลื่อนไหวเลย
 */
const round2 = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

/**
 * ช่วงเวลาอ่านบนนาฬิกาของร้าน — `from`/`to` เป็น `YYYY-MM-DD` และรวมทั้งวันท้าย.
 *
 * เซิร์ฟเวอร์เดินเวลา UTC การเทียบด้วยนาฬิกาเครื่องจะทำให้ของที่ตัดตอนสามทุ่ม
 * ของวันสุดท้าย หลุดออกไปอยู่เดือนถัดไป
 */
function inPeriod(movedAt: string, from: string, to: string): boolean {
  const day = shopDayKey(new Date(movedAt));
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function buildStockReport(input: {
  products: ReportProduct[];
  movements: ReportMovement[];
  reworkByTicket?: ReworkByTicket;
  from: string;
  to: string;
  lowSqft?: number;
}): StockReport {
  const { products, movements, from, to } = input;
  const reworkByTicket = input.reworkByTicket ?? {};
  const low = input.lowSqft ?? LOW_SQFT;

  /*
    จับคู่ด้วยชื่อ + สาขา.

    สมุดบัญชีเก็บชื่อสินค้า ณ ตอนที่ของเคลื่อนไหว ไม่ใช่รหัส (ของเก่าบางแถวมี
    รหัสเป็น null เพราะสินค้าถูกลบไปแล้ว) ชื่อซ้ำข้ามสาขาได้ตามปกติ — ฟิล์ม
    ม้วนเดียวกันมีอยู่ทุกสาขา — สาขาจึงต้องอยู่ในคีย์ด้วย
  */
  const key = (name: string, shop: string) => `${shop}\u0000${name}`;
  const byProduct = new Map<string, ReportMovement[]>();
  for (const m of movements) {
    if (!inPeriod(m.movedAt, from, to)) continue;
    const k = key(m.itemName, m.shop);
    const list = byProduct.get(k);
    if (list) list.push(m);
    else byProduct.set(k, [m]);
  }
  for (const list of byProduct.values()) {
    list.sort((a, b) => a.movedAt.localeCompare(b.movedAt));
  }

  const rows: StockReportRow[] = products.map((p) => {
    const moved = byProduct.get(key(p.name, p.shop)) ?? [];
    /*
      ไม่มีความเคลื่อนไหวในช่วง = ยกมาเท่ากับคงเหลือ และเท่ากับยอดวันนี้.

      ถูกเสมอเมื่อช่วงที่เลือกจบที่วันนี้ ซึ่งเป็นวิธีที่รายงานถูกเปิดดูจริง
      ส่วนช่วงที่จบไปแล้วในอดีต และของตัวนั้นเพิ่งขยับหลังจากนั้น ตัวเลขจะเป็น
      ยอดวันนี้ ไม่ใช่ยอด ณ วันสิ้นช่วง — เชิงอรรถใต้รายงานบอกเรื่องนี้ไว้
    */
    const opening = moved.length ? moved[0].qtyBefore : p.qty;
    const closing = moved.length ? moved[moved.length - 1].qtyAfter : p.qty;
    const received = round2(sum(moved.filter((m) => m.change > 0).map((m) => m.change)));
    const used = round2(-sum(moved.filter((m) => m.change < 0).map((m) => m.change)));

    /*
      นับคันจากใบงาน และนับแยกสองฝั่ง (ร้านขอ 30 พ.ย. 2569).

      ใบเดียวแก้สามรอบ ยังเป็นรถคันเดียว จึงนับใบงานที่ไม่ซ้ำกัน ไม่ใช่จำนวน
      แถวในสมุด

      รถที่ทั้งติดของใหม่และต้องแก้ ถูกนับทั้งสองฝั่ง — เพราะมันเป็นคำตอบที่
      ถูกของทั้งสองคำถาม ("กี่คันที่ใช้ฟิล์มตัวนี้ตามปกติ" กับ "กี่คันที่ต้อง
      แก้") สองคอลัมน์นี้จึงบวกกันไม่ได้ และเชิงอรรถใต้รายงานบอกไว้
    */
    const usedByTicket = new Map<string, number>();
    for (const m of moved) {
      if (m.kind !== 'ใบงาน' || m.change >= 0 || !m.documentId) continue;
      usedByTicket.set(m.documentId, (usedByTicket.get(m.documentId) ?? 0) + -m.change);
    }

    const ticketsNormal: string[] = [];
    const ticketsRework: string[] = [];
    let reworkClaimed = 0;
    for (const [id, qty] of usedByTicket) {
      /*
        ตัดเพดานทีละใบ ไม่ใช่ทีละสินค้า.

        ใบที่กรอกงานแก้ไว้ 9 แต่ตัดจริงในช่วงนี้ 2 ต้องนับได้ 2 — ถ้าตัดเพดาน
        ตอนรวมแล้ว ส่วนเกินของใบหนึ่งจะไปกินโควตาของอีกใบที่กรอกถูกต้อง
      */
      const claimed = Math.max(0, Number(reworkByTicket[id]?.[p.name] ?? 0));
      const rw = Math.min(Number.isFinite(claimed) ? claimed : 0, qty);
      if (rw > 0.005) ticketsRework.push(id);
      if (qty - rw > 0.005) ticketsNormal.push(id);
      reworkClaimed += rw;
    }

    const usedRework = round2(Math.min(reworkClaimed, used));
    const usedNormal = round2(used - usedRework);

    const size = unitSizeOf(p);
    const toSqft = (n: number) => round2(size > 0 ? toSubUnits(n, size) : n);
    const closingSqft = toSqft(closing);
    const subUnit = unitLabelOf(p);
    // เตือนเฉพาะฟิล์มกรองแสง — ดูเหตุผลที่ `REORDER_CATEGORY`
    const reorder = p.category.trim() === REORDER_CATEGORY && closingSqft < low;

    return {
      product: p,
      opening: round2(opening),
      received,
      used,
      usedNormal,
      usedRework,
      closing: round2(closing),
      cars: usedByTicket.size,
      carsNormal: ticketsNormal.length,
      carsRework: ticketsRework.length,
      ticketsNormal,
      ticketsRework,
      sqft: {
        opening: toSqft(opening),
        received: toSqft(received),
        used: toSqft(used),
        usedNormal: toSqft(usedNormal),
        usedRework: toSqft(usedRework),
        closing: closingSqft,
      },
      subUnit,
      // ฟิล์มที่รู้ขนาดม้วน สั่งกันเป็นม้วน — ของอื่นไม่มีหน่วยที่สองให้บอก
      sellUnit: size > 0 ? 'ม้วน' : '',
      reorder,
    };
  });

  /*
    ยอดรวมบวกเฉพาะของที่วัดเป็นตารางฟุต.

    ลำโพงหกคู่กับฟิล์ม 800 ตร.ฟ. บวกกันได้ 806 ซึ่งไม่ใช่จำนวนของอะไรเลย
  */
  const sqftRows = rows.filter((r) => r.subUnit === FILM_SUB_UNIT);
  return {
    rows,
    totals: {
      openingSqft: round2(sum(sqftRows.map((r) => r.sqft.opening))),
      receivedSqft: round2(sum(sqftRows.map((r) => r.sqft.received))),
      usedSqft: round2(sum(sqftRows.map((r) => r.sqft.used))),
      closingSqft: round2(sum(sqftRows.map((r) => r.sqft.closing))),
    },
    reorderCount: rows.filter((r) => r.reorder).length,
  };
}
