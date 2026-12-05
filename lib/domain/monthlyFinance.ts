import { shopDayKey } from './format';

/**
 * รายงานการเงินรายเดือน — การรับรู้รายได้ และการจัดกลุ่มตามงบกำไรขาดทุน
 * (docs/DESIGN-monthly-finance-report.md, ร้านตัดสิน 1 ธ.ค. 2569).
 *
 * ━━ กฎรายได้: ส่งมอบแล้ว + ได้เงินแล้ว ━━
 *
 * ร้านสั่งชัดว่า "จะนับเป็นรายได้เมื่อได้เงินแล้ว และส่งงานมอบแล้ว เท่านั้น"
 * ต้องครบทั้งสองข้อ และรายได้ลงเดือนที่เงื่อนไข**ข้อหลัง**ครบ
 *
 * ของที่ยังไม่ครบ ไม่ได้หายไปไหน มันมีที่อยู่ของตัวเองสองที่
 *
 *   ส่งมอบแล้ว ยังเก็บเงินไม่ครบ   → ค้างรับ ฝั่งลูกหนี้ ด้วยยอดที่ยังเก็บไม่ได้
 *   รับเงินมาแล้ว ยังไม่รับรู้รายได้ → รายได้รับล่วงหน้า ฝั่งเจ้าหนี้ ด้วยยอดที่รับมา
 *
 * งานใบเดียวอยู่ได้ทั้งสองที่พร้อมกัน และนั่นถูก — งาน 50,000 ที่ส่งมอบแล้วแต่
 * เก็บมาได้ 20,000 มี 20,000 เป็นเงินที่อยู่ในมือแต่ยังไม่ใช่ของร้าน และ 30,000
 * เป็นเงินที่ยังเก็บไม่ได้ ไม่ใช่การนับซ้ำ แต่คนอ่านครั้งแรกจะคิดว่าซ้ำ หน้าจอ
 * จึงต้องพิมพ์คำอธิบายติดไว้
 *
 * ━━ เช็คนับตอนเงินเข้าบัญชี ━━
 *
 * เช็คที่รับมาแล้วแต่ยังไม่เคลียร์ ยังไม่ถือว่า "ได้เงินแล้ว" จึงยังไม่รับรู้
 * รายได้ และยอดนั้นอยู่ในค้างรับ โดยมีบรรทัดบอกว่าในค้างรับเป็นเช็คเท่าไหร่ —
 * ไม่ใช่บวกเพิ่มเข้าไปอีกก้อน ซึ่งจะเป็นการนับซ้ำจริง ๆ
 *
 * ⚠️ ตัวเลขนี้จะไม่ตรงกับค่าคอมเซลล์ขายส่ง (0092) ที่จ่ายตามเดือนที่**รับเช็ค**
 * และตั้งใจให้ไม่ตรง หน้าจอต้องเขียนกำกับไว้
 */

/** 'YYYY-MM' ตามปฏิทินร้าน (Asia/Bangkok). */
export type MonthKey = string;

/** เดือนของวัน 'YYYY-MM-DD' — คืน '' เมื่อวันว่างหรือเพี้ยน. */
export function monthOf(day: string | null | undefined): MonthKey {
  const d = (day ?? '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(d) ? d : '';
}

/** เดือนปัจจุบันตามเวลาร้าน. */
export function shopMonth(now: Date = new Date()): MonthKey {
  return shopDayKey(now).slice(0, 7);
}

/** เดือนก่อนหน้า — '2569-01' → '2568-12'. */
export function previousMonth(m: MonthKey): MonthKey {
  const [y, mo] = m.split('-').map(Number);
  if (!y || !mo) return '';
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}

/** วันสุดท้ายของเดือน เป็น 'YYYY-MM-DD' — ใช้ตัดยอดคงค้าง ณ สิ้นเดือน. */
export function lastDayOf(m: MonthKey): string {
  const [y, mo] = m.split('-').map(Number);
  if (!y || !mo) return '';
  // วันที่ 0 ของเดือนถัดไป = วันสุดท้ายของเดือนนี้ และ Date รู้เรื่องปีอธิกสุรทิน
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** เงินหนึ่งครั้งที่รับมา. */
export type Receipt = {
  /** วันที่รับเงิน 'YYYY-MM-DD'. */
  on: string;
  amount: number;
  /**
   * เงินเข้าบัญชีแล้วหรือยัง — เช็คที่ยังไม่เคลียร์เป็น false.
   *
   * เงินสดและเงินโอนเป็น true เสมอ เพราะมันถึงมือทันทีที่รับ
   */
  cleared: boolean;
  /** วันที่เช็คเคลียร์ — ว่างเมื่อยังไม่เคลียร์ หรือไม่ใช่เช็ค. */
  clearedOn?: string;
  /** เช็คใบนี้เด้ง — เงินไม่เคยถึงมือ. */
  bounced?: boolean;
};

/** ใบงานหรือ PO หนึ่งใบ ในมุมของการรับรู้รายได้. */
export type SaleDoc = {
  id: string;
  shop: string;
  channel: 'ปลีก' | 'ส่ง';
  /** ยอดที่ต้องเก็บทั้งใบ รวม VAT และหลังหักส่วนลดแล้ว. */
  total: number;
  /** ยอดก่อนหักส่วนลด — ใช้แสดงส่วนลดเป็นบรรทัดของตัวเอง. */
  gross: number;
  /** วันที่ส่งมอบงาน 'YYYY-MM-DD' — ว่าง = ยังไม่ส่งมอบ. */
  deliveredOn: string;
  receipts: Receipt[];
  /** ออกใบกำกับภาษีแล้ว — ยอดของใบนี้มี VAT 7% อยู่ข้างใน. */
  taxInvoice: boolean;
  /** เงินที่เก็บแทน Finnix สาขาอื่น — ไม่ใช่รายได้ของสาขานี้ (0031/0068). */
  held?: boolean;
  /** ต้นทุนวัสดุจากล็อตที่ใบนี้ตัดจริง (0027). */
  materialCost: number;
  /** ยอดขายแยกตามชนิดสินค้า — คีย์คือชนิด. */
  byCategory: Record<string, number>;
  /** จำนวนคันในใบนี้ — ใบละคันในงานปกติ. */
  cars?: number;
};

/** วันที่เงินก้อนนี้ถึงมือจริง — เช็คคือวันเคลียร์ ไม่ใช่วันรับเช็ค. */
function landedOn(r: Receipt): string {
  if (r.bounced) return '';
  if (r.cleared) return r.clearedOn || r.on;
  return '';
}

/**
 * วันที่เก็บเงินครบ — วันที่เงินสะสมถึงยอดเต็มใบเป็นครั้งแรก.
 *
 * คืน '' เมื่อยังเก็บไม่ครบ หรือใบนั้นยอดเป็นศูนย์และไม่มีการรับเงินเลย
 * (ใบยอด 0 ที่ส่งมอบแล้ว ถือว่าเก็บครบตั้งแต่วันส่งมอบ ดูใน recognizedOn)
 */
export function settledOn(doc: SaleDoc): string {
  if (doc.total <= 0) return '';
  const landed = doc.receipts
    .map((r) => ({ on: landedOn(r), amount: Number(r.amount) || 0 }))
    .filter((r) => r.on)
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  let sum = 0;
  for (const r of landed) {
    sum += r.amount;
    // เผื่อเศษสตางค์จากการปัดของแต่ละบรรทัด — 0.01 ไม่ควรกันทั้งใบไว้อีกเดือน
    if (sum >= doc.total - 0.01) return r.on;
  }
  return '';
}

/**
 * วันที่รับรู้รายได้ — วันหลังสุดของ (ส่งมอบ, เก็บเงินครบ).
 *
 * คืน '' เมื่อยังไม่ครบทั้งสองข้อ
 */
export function recognizedOn(doc: SaleDoc): string {
  if (!doc.deliveredOn) return '';
  // ใบที่ยอดเป็นศูนย์ (งานเคลม งานแถม) ไม่มีเงินให้รอ ส่งมอบคือจบ
  if (doc.total <= 0) return doc.deliveredOn;
  const paid = settledOn(doc);
  if (!paid) return '';
  return paid > doc.deliveredOn ? paid : doc.deliveredOn;
}

/** เงินที่ถึงมือแล้ว ณ สิ้นวันที่กำหนด. */
export function cashInBy(doc: SaleDoc, onOrBefore: string): number {
  return doc.receipts.reduce((s, r) => {
    const on = landedOn(r);
    return on && on <= onOrBefore ? s + (Number(r.amount) || 0) : s;
  }, 0);
}

/** มูลค่าเช็คที่รับมาแล้ว ยังไม่เคลียร์และไม่เด้ง ณ สิ้นวันที่กำหนด. */
export function unclearedBy(doc: SaleDoc, onOrBefore: string): number {
  return doc.receipts.reduce((s, r) => {
    if (r.bounced || r.on > onOrBefore) return s;
    const on = landedOn(r);
    if (on && on <= onOrBefore) return s; // เคลียร์ไปแล้ว
    return s + (Number(r.amount) || 0);
  }, 0);
}

export type RevenueSlice = {
  /** ยอดก่อนหักส่วนลด. */
  gross: number;
  discount: number;
  /** ยอดที่เรียกเก็บลูกค้า รวม VAT. */
  billed: number;
  /** VAT ที่ต้องนำส่ง — เฉพาะใบที่ออกใบกำกับภาษี. */
  vat: number;
  /** ฐานคิดกำไร = billed − vat. */
  net: number;
  /** จำนวนใบงาน/PO ที่รับรู้รายได้. */
  docs: number;
  cars: number;
  materialCost: number;
  byCategory: Record<string, { amount: number; docs: number }>;
};

const VAT_RATE = 0.07;

function emptySlice(): RevenueSlice {
  return {
    gross: 0,
    discount: 0,
    billed: 0,
    vat: 0,
    net: 0,
    docs: 0,
    cars: 0,
    materialCost: 0,
    byCategory: {},
  };
}

/**
 * รายได้ของเดือนหนึ่ง จากใบที่รับรู้ในเดือนนั้น.
 *
 * เงินที่เก็บแทน Finnix สาขาอื่นไม่นับ (`held`) — สาขาที่รับเงินแทนบ่อยจะดู
 * ทำยอดได้ดีทั้งที่ต้องส่งคืน
 *
 * VAT ถอดจากยอดที่ออกใบกำกับภาษี เพราะราคาที่เก็บในระบบรวม VAT อยู่แล้ว
 * (ใบกำกับถอด 7% ตอนพิมพ์) VAT ไม่ใช่รายได้ของร้าน เป็นเงินที่เก็บแทนสรรพากร
 */
export function revenueOfMonth(docs: SaleDoc[], month: MonthKey): RevenueSlice {
  const out = emptySlice();
  for (const d of docs) {
    if (d.held) continue;
    if (monthOf(recognizedOn(d)) !== month) continue;
    out.gross += d.gross;
    out.billed += d.total;
    out.docs += 1;
    out.cars += d.cars ?? 1;
    out.materialCost += d.materialCost;
    if (d.taxInvoice) out.vat += d.total - d.total / (1 + VAT_RATE);
    for (const [cat, amt] of Object.entries(d.byCategory)) {
      const row = out.byCategory[cat] ?? { amount: 0, docs: 0 };
      row.amount += amt;
      row.docs += 1;
      out.byCategory[cat] = row;
    }
  }
  out.discount = out.gross - out.billed;
  out.net = out.billed - out.vat;
  return round(out);
}

export type Outstanding = {
  /** ค้างรับ — ส่งมอบแล้วแต่ยังเก็บเงินไม่ครบ. */
  receivable: number;
  /** ในค้างรับนั้น เป็นเช็คที่รอเคลียริ่งเท่าไหร่ — บรรทัดย่อย ไม่ใช่ยอดเพิ่ม. */
  unclearedCheques: number;
  /** รายได้รับล่วงหน้า — เงินที่รับมาแล้วของใบที่ยังไม่รับรู้รายได้. */
  deferred: number;
  /** ในรายได้รับล่วงหน้านั้น เป็นมัดจำของงานที่ยังไม่ส่งมอบเท่าไหร่. */
  deposits: number;
};

/**
 * ยอดคงค้าง ณ สิ้นเดือน.
 *
 * ตัดยอดที่วันสุดท้ายของเดือน ไม่ใช่ ณ ตอนเปิดรายงาน — รายงานเดือน ก.ย. ที่เปิด
 * ดูในเดือน ธ.ค. ต้องให้ตัวเลขเดียวกับที่เปิดดูเมื่อ 1 ต.ค.
 */
export function outstandingAt(docs: SaleDoc[], month: MonthKey): Outstanding {
  const end = lastDayOf(month);
  const out: Outstanding = { receivable: 0, unclearedCheques: 0, deferred: 0, deposits: 0 };
  for (const d of docs) {
    if (d.held) continue;
    const rec = recognizedOn(d);
    // รับรู้ไปแล้วก่อนสิ้นเดือน = ไม่ค้างอะไรอีก
    if (rec && rec <= end) continue;
    const delivered = !!d.deliveredOn && d.deliveredOn <= end;
    const cash = cashInBy(d, end);
    if (delivered) {
      out.receivable += Math.max(0, d.total - cash);
      out.unclearedCheques += unclearedBy(d, end);
    } else if (cash > 0) {
      out.deposits += cash;
    }
    if (cash > 0) out.deferred += cash;
  }
  return {
    receivable: round2(out.receivable),
    unclearedCheques: round2(out.unclearedCheques),
    deferred: round2(out.deferred),
    deposits: round2(out.deposits),
  };
}

/* ───────────────────────── ค่าใช้จ่าย ───────────────────────── */

/** กลุ่มในงบกำไรขาดทุน เรียงตามลำดับที่ปรากฏในงบ (0098). */
export const PL_GROUPS = [
  'ต้นทุนขายและบริการ',
  'ค่าใช้จ่ายในการขาย',
  'ค่าใช้จ่ายในการบริหาร',
  'ต้นทุนทางการเงิน',
] as const;

/** กลุ่มที่ไม่ใช่ค่าใช้จ่าย — ของที่ซื้อเข้ามาเป็นสินค้าคงเหลือจนกว่าจะขาย (0097). */
export const STOCK_PURCHASE_GROUP = 'ซื้อสินค้าเข้าสต็อก (ไม่ใช่ค่าใช้จ่าย)';

/**
 * กลุ่มที่ไม่ใช่ค่าใช้จ่าย — เงินที่จ่ายเพื่อสร้าง/ตกแต่งร้านและซื้อของที่ใช้
 * ได้หลายปี (0102).
 *
 * เส้นแบ่งไม่ได้อยู่ที่จ่ายไปเท่าไหร่ แต่อยู่ที่ของนั้นให้ประโยชน์กี่ปี ตกแต่ง
 * ร้านใหม่ 800,000 ถ้าลงเป็นค่าใช้จ่ายทั้งก้อน เดือนนั้นจะขาดทุนยับทั้งที่ธุรกิจ
 * ปกติดี แล้วอีก 59 เดือนข้างหน้าจะกำไรเกินจริง สิ่งที่เข้างบคือ `ค่าเสื่อมราคา`
 * รายเดือน ซึ่งร้านคีย์มือเองและอยู่ในกลุ่มค่าใช้จ่ายในการบริหารแล้ว
 *
 * ของที่แค่รักษาสภาพเดิม (ทาสีใหม่ ซ่อมรั่ว) ยังเป็นค่าใช้จ่ายเหมือนเดิม ที่
 * `ซ่อมแซมอาคาร/สถานที่`
 */
export const FIXED_ASSET_GROUP = 'สินทรัพย์ถาวร (ไม่ใช่ค่าใช้จ่าย)';

/**
 * กลุ่มที่เงินออกจริงและเป็นเจ้าหนี้จริง แต่ไม่เข้างบกำไรขาดทุน.
 *
 * มีหมวดให้ลง แทนที่จะห้ามคีย์ เพราะถ้าไม่มีที่ลง คนจะไปลงหมวดที่ใกล้ที่สุด
 * ซึ่งทำให้งบเดือนนั้นเพี้ยน หรือไม่ลงเลย ซึ่งทำให้เจ้าหนี้หายไปจากระบบ
 */
export const NON_PL_GROUPS: readonly string[] = [STOCK_PURCHASE_GROUP, FIXED_ASSET_GROUP];

/** ทุกหมวดใหญ่ที่แอดมินเลือกให้กลุ่มค่าใช้จ่ายได้. */
export const EXPENSE_GROUPS: readonly string[] = [...PL_GROUPS, ...NON_PL_GROUPS];

export function isExpenseGroup(name: string): boolean {
  return EXPENSE_GROUPS.includes(name);
}

/** หมวดเงินเดือนก้อนรวมที่ร้านยังไม่ได้แยกช่าง/ออฟฟิศ (0098). */
export const UNSPLIT_SALARY = 'เงินเดือน';

export type ExpenseRow = {
  /** 'YYYY-MM-DD' วันที่จ่าย — ว่าง = ยังไม่จ่าย. */
  paidOn: string;
  /** 'YYYY-MM-DD' วันครบกำหนด. */
  dueOn: string;
  category: string;
  amount: number;
  shop: string;
  /** รอจ่าย / จ่ายแล้ว. */
  status: string;
  /** จ่ายแทน Finnix — เป็นลูกหนี้ ไม่ใช่ค่าใช้จ่ายของสาขา (0032). */
  paidForFinnix?: boolean;
};

export type ExpenseGroup = {
  name: string;
  total: number;
  lines: { category: string; amount: number }[];
};

export type ExpenseSlice = {
  groups: ExpenseGroup[];
  /** ต้นทุนขายและบริการ ส่วนที่เป็นค่าใช้จ่าย (ไม่รวมวัสดุจากล็อต). */
  costOfSales: number;
  /** ค่าใช้จ่ายในการขาย + บริหาร. */
  operating: number;
  /** ต้นทุนทางการเงิน — อยู่ใต้กำไรจากการดำเนินงาน. */
  finance: number;
  /** ซื้อของเข้าสต็อก — ไม่ใช่ค่าใช้จ่าย แสดงแยกในกระแสเงินสด. */
  stockPurchases: number;
  /** สร้าง/ตกแต่งร้าน และของที่ใช้ได้หลายปี — เข้างบทีละเดือนผ่านค่าเสื่อมราคา. */
  fixedAssets: number;
  /** หมวดที่ยังไม่ได้จัดกลุ่ม — ไปรวมท้ายรายงาน ไม่ใช่หายไป. */
  ungrouped: number;
  /** เงินเดือนก้อนรวมที่ยังไม่ได้แยกช่าง/ออฟฟิศ — ใช้ขึ้นคำเตือน. */
  unsplitSalary: number;
};

/**
 * ค่าใช้จ่ายของเดือน จัดกลุ่มตามงบกำไรขาดทุน.
 *
 * นับตามวันที่จ่าย ถ้ายังไม่จ่ายก็ยังไม่เข้าเดือนไหน — ค่าใช้จ่ายที่ค้างจ่ายอยู่
 * ไปโผล่ในเจ้าหนี้แทน (`payablesAt`) ซึ่งเป็นที่ที่มันควรอยู่
 *
 * "จ่ายแทน Finnix" ไม่ใช่ค่าใช้จ่ายของสาขา (0032) มันเป็นลูกหนี้
 */
export function expensesOfMonth(
  rows: ExpenseRow[],
  month: MonthKey,
  groupOf: (category: string) => string,
): ExpenseSlice {
  const byGroup = new Map<string, Map<string, number>>();
  let unsplitSalary = 0;
  for (const r of rows) {
    if (r.paidForFinnix) continue;
    if (monthOf(r.paidOn) !== month) continue;
    const g = groupOf(r.category) || 'อื่น ๆ (ยังไม่จัดหมวด)';
    const lines = byGroup.get(g) ?? new Map<string, number>();
    lines.set(r.category, (lines.get(r.category) ?? 0) + (Number(r.amount) || 0));
    byGroup.set(g, lines);
    if (r.category === UNSPLIT_SALARY) unsplitSalary += Number(r.amount) || 0;
  }

  const order = [...PL_GROUPS, ...NON_PL_GROUPS, 'อื่น ๆ (ยังไม่จัดหมวด)'];
  const groups: ExpenseGroup[] = [];
  for (const name of order) {
    const lines = byGroup.get(name);
    if (!lines) continue;
    groups.push({
      name,
      total: round2([...lines.values()].reduce((a, b) => a + b, 0)),
      lines: [...lines.entries()]
        .map(([category, amount]) => ({ category, amount: round2(amount) }))
        .sort((a, b) => b.amount - a.amount),
    });
  }
  const totalOf = (n: string) => groups.find((g) => g.name === n)?.total ?? 0;
  return {
    groups,
    costOfSales: totalOf('ต้นทุนขายและบริการ'),
    operating: totalOf('ค่าใช้จ่ายในการขาย') + totalOf('ค่าใช้จ่ายในการบริหาร'),
    finance: totalOf('ต้นทุนทางการเงิน'),
    stockPurchases: totalOf(STOCK_PURCHASE_GROUP),
    fixedAssets: totalOf(FIXED_ASSET_GROUP),
    ungrouped: totalOf('อื่น ๆ (ยังไม่จัดหมวด)'),
    unsplitSalary: round2(unsplitSalary),
  };
}

/** เจ้าหนี้ ณ สิ้นเดือน — ค่าใช้จ่ายที่ยังไม่จ่าย ณ วันนั้น. */
export function payablesAt(rows: ExpenseRow[], month: MonthKey): number {
  const end = lastDayOf(month);
  return round2(
    rows.reduce((s, r) => {
      const paid = r.paidOn && r.paidOn <= end;
      // ยังไม่จ่าย และเกิดขึ้นแล้ว (ครบกำหนดไม่เกินสิ้นเดือน หรือไม่มีกำหนด)
      if (paid) return s;
      if (r.dueOn && r.dueOn > end) return s;
      return s + (Number(r.amount) || 0);
    }, 0),
  );
}

/* ───────────────────────── สรุปทั้งเดือน ───────────────────────── */

export type MonthSummary = {
  month: MonthKey;
  revenue: RevenueSlice;
  expenses: ExpenseSlice;
  outstanding: Outstanding;
  payables: number;
  /** วัสดุจากล็อต + ค่าใช้จ่ายกลุ่มต้นทุนขายและบริการ. */
  costOfSales: number;
  grossProfit: number;
  operatingProfit: number;
  preTaxProfit: number;
};

export function summarizeMonth(input: {
  docs: SaleDoc[];
  expenses: ExpenseRow[];
  month: MonthKey;
  groupOf: (category: string) => string;
}): MonthSummary {
  const revenue = revenueOfMonth(input.docs, input.month);
  const expenses = expensesOfMonth(input.expenses, input.month, input.groupOf);
  const costOfSales = round2(revenue.materialCost + expenses.costOfSales);
  const grossProfit = round2(revenue.net - costOfSales);
  const operatingProfit = round2(grossProfit - expenses.operating);
  return {
    month: input.month,
    revenue,
    expenses,
    outstanding: outstandingAt(input.docs, input.month),
    payables: payablesAt(input.expenses, input.month),
    costOfSales,
    grossProfit,
    operatingProfit,
    preTaxProfit: round2(operatingProfit - expenses.finance),
  };
}

/** เปลี่ยนแปลงเป็น % — null เมื่อเดือนก่อนเป็นศูนย์ ไม่ใช่ ∞%. */
export function changePct(now: number, prev: number): number | null {
  if (!prev) return null;
  return round2(((now - prev) / Math.abs(prev)) * 100);
}

/** -0 ไม่ใช่ตัวเลขที่ใครอยากเห็นในรายงานการเงิน. */
function round2(n: number): number {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v === 0 ? 0 : v;
}

function round(s: RevenueSlice): RevenueSlice {
  return {
    ...s,
    gross: round2(s.gross),
    discount: round2(s.discount),
    billed: round2(s.billed),
    vat: round2(s.vat),
    net: round2(s.net),
    materialCost: round2(s.materialCost),
    byCategory: Object.fromEntries(
      Object.entries(s.byCategory).map(([k, v]) => [k, { ...v, amount: round2(v.amount) }]),
    ),
  };
}
