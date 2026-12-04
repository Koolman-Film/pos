/**
 * ใบส่งของ → ค่าใช้จ่าย (ร้านขอ 4 ธ.ค. 2569, migration 0101).
 *
 * > "เพื่อให้เกิดความถูกต้องควรให้การสต๊อกเชื่อมไปหาข้อมูลค่าใช้จ่าย รวมถึง
 * > เจ้าหนี้ด้วย"
 *
 * ━━ ทำไมแยกเป็นฟังก์ชันล้วน ━━
 *
 * กฎตรงนี้ตอบคำถามที่ผิดแล้วเงียบ: ใบส่งของใบนี้เป็นเงินเท่าไหร่ ลงหมวดไหน และ
 * ควรไปอยู่ฝั่งจ่ายแล้วหรือเจ้าหนี้ ถ้าฝังไว้ใน action มันจะทดสอบได้ก็ต่อเมื่อมี
 * ฐานข้อมูล ซึ่งแปลว่าไม่มีใครทดสอบ
 */

/** ชนิดสินค้า → หมวดค่าใช้จ่าย "ซื้อ…" ที่มีอยู่จริงในระบบ. */
export const FALLBACK_CATEGORY = 'ซื้อสินค้าเข้าสต็อก';

export type PurchaseLine = {
  /** ชนิดสินค้าของบรรทัดนั้น. */
  category: string;
  qty: number;
  /** ราคาต่อหน่วย (ทุน). */
  cost: number;
};

export type PurchaseExpenseLine = {
  category: string;
  amount: number;
  /** ชนิดสินค้าจริงที่รวมอยู่ในบรรทัดนี้ — เอาไปเขียนในรายละเอียด. */
  productCategories: string[];
};

/** ยอดรวมของใบส่งของ — จำนวน × ราคาต่อหน่วย ทุกบรรทัด. */
export function purchaseTotal(lines: PurchaseLine[]): number {
  return round2(lines.reduce((s, l) => s + num(l.qty) * num(l.cost), 0));
}

/**
 * หมวดค่าใช้จ่ายของชนิดสินค้าหนึ่ง.
 *
 * ลองหา "ซื้อ<ชนิดสินค้า>" ก่อน ถ้าไม่มีในระบบก็ตกมาที่หมวดกลาง — ร้านเพิ่ม
 * ชนิดสินค้าใหม่ได้ตลอด และหมวดค่าใช้จ่ายไม่ได้โตตามเอง การบังคับให้ตรงกันเป๊ะ
 * แปลว่าการรับของจะล้มเพราะเรื่องที่คนรับของแก้ไม่ได้
 */
export function expenseCategoryFor(productCategory: string, available: readonly string[]): string {
  const wanted = `ซื้อ${(productCategory ?? '').trim()}`;
  return available.includes(wanted) ? wanted : FALLBACK_CATEGORY;
}

/**
 * รวมบรรทัดของใบส่งของเป็นบรรทัดค่าใช้จ่าย — หนึ่งบรรทัดต่อหนึ่งหมวด.
 *
 * ไม่ใช่หนึ่งบรรทัดต่อหนึ่งสินค้า เพราะค่าใช้จ่ายอ่านกันเป็นหมวด ใบส่งของที่มี
 * ฟิล์มห้าม้วนไม่ควรกลายเป็นห้าบรรทัดในหน้าค่าใช้จ่าย และไม่ใช่บรรทัดเดียวรวด
 * เพราะหมวดคือสิ่งที่งบกำไรขาดทุนใช้แยก
 *
 * บรรทัดที่ยอดเป็นศูนย์ถูกตัดทิ้ง — ของแถมที่มากับใบส่งของไม่ใช่เงินที่จ่าย
 */
export function purchaseExpenseLines(
  lines: PurchaseLine[],
  available: readonly string[],
): PurchaseExpenseLine[] {
  const byCategory = new Map<string, PurchaseExpenseLine>();
  for (const l of lines) {
    const amount = num(l.qty) * num(l.cost);
    if (amount <= 0) continue;
    const cat = expenseCategoryFor(l.category, available);
    const row = byCategory.get(cat) ?? { category: cat, amount: 0, productCategories: [] };
    row.amount += amount;
    const pc = (l.category ?? '').trim();
    if (pc && !row.productCategories.includes(pc)) row.productCategories.push(pc);
    byCategory.set(cat, row);
  }
  return [...byCategory.values()]
    .map((r) => ({ ...r, amount: round2(r.amount) }))
    .sort((a, b) => b.amount - a.amount);
}

export type PurchasePayment = {
  /** จ่ายแล้ว หรือ รอจ่าย. */
  status: 'จ่ายแล้ว' | 'รอจ่าย';
  /** จ่ายแล้ว = วันที่จ่าย · รอจ่าย = วันครบกำหนด. 'YYYY-MM-DD'. */
  date: string;
  /** แหล่งเงินที่จ่ายออก — ใช้เฉพาะตอนจ่ายแล้ว. */
  source?: string;
};

export type PurchaseExpenseRow = {
  shop_id: string;
  description: string;
  category: string;
  source: string;
  amount: number;
  status: string;
  expense_kind: string;
  paid_at: string | null;
  due_at: string | null;
  stock_doc_no: string | null;
};

/**
 * แถวที่จะเขียนลง `expenses` สำหรับใบส่งของหนึ่งใบ.
 *
 * `paid_at` กับ `due_at` ไม่เคยมีค่าพร้อมกัน — รูปแบบเดียวกับที่ `addExpense`
 * ใช้อยู่ เพราะการ์ดเจ้าหนี้บนแดชบอร์ดอ่าน `due_at` ของแถวที่ยังไม่จ่าย ถ้าใส่
 * ทั้งสองช่อง รายการที่จ่ายไปแล้วจะไปโผล่ในเจ้าหนี้ด้วย
 */
export function purchaseExpenseRows(input: {
  shop: string;
  supplier: string;
  docNo: string;
  lines: PurchaseLine[];
  available: readonly string[];
  payment: PurchasePayment;
}): PurchaseExpenseRow[] {
  const paid = input.payment.status === 'จ่ายแล้ว';
  const who = (input.supplier ?? '').trim();
  const doc = (input.docNo ?? '').trim();
  return purchaseExpenseLines(input.lines, input.available).map((l) => ({
    shop_id: input.shop,
    description: describe(who, doc, l.productCategories),
    category: l.category,
    source: paid ? (input.payment.source ?? '') : '',
    amount: l.amount,
    status: input.payment.status,
    // ของที่ซื้อเข้าสต็อกเป็นของสาขานี้เสมอ ไม่ใช่การจ่ายแทน Finnix (0032)
    expense_kind: 'ค่าใช้จ่าย',
    paid_at: paid ? input.payment.date : null,
    due_at: paid ? null : input.payment.date || null,
    stock_doc_no: doc || null,
  }));
}

/**
 * รายละเอียดที่คนอ่านในหน้าค่าใช้จ่าย.
 *
 * ต้องบอกให้ได้ว่า "ของใคร ใบไหน อะไรบ้าง" โดยไม่ต้องเปิดหน้าสต็อกไปเทียบ —
 * รายการค่าใช้จ่ายที่เขียนว่า "ซื้อของ" เฉย ๆ คือรายการที่ไม่มีใครตรวจได้
 */
function describe(supplier: string, docNo: string, productCategories: string[]): string {
  const what = productCategories.join(', ');
  const parts = [
    'รับของเข้าสต็อก',
    what,
    supplier ? `จาก ${supplier}` : '',
    docNo ? `ใบส่งของ ${docNo}` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const round2 = (n: number) => {
  const v = Math.round(n * 100) / 100;
  return v === 0 ? 0 : v;
};
