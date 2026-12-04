import { describe, it, expect } from 'vitest';

import {
  expenseCategoryFor,
  purchaseExpenseLines,
  purchaseExpenseRows,
  purchaseTotal,
  FALLBACK_CATEGORY,
  type PurchaseLine,
} from '@/lib/domain/stockPurchaseExpense';

/**
 * ใบส่งของ → ค่าใช้จ่าย (ร้านขอ 4 ธ.ค. 2569).
 *
 * กฎพวกนี้ตอบผิดแล้วเงียบ: เจ้าหนี้บวมสองเท่า หรือของอยู่บนชั้นโดยไม่มีใครรู้ว่า
 * ยังติดหนี้ผู้ขาย ทั้งสองอย่างจะเจอตอนปิดงบ ซึ่งสายไปแล้ว
 */
const AVAILABLE = ['ซื้อฟิล์มกรองแสง', 'ซื้อฟิล์มกันรอย', 'ซื้อเครื่องเสียง', FALLBACK_CATEGORY];

const line = (over: Partial<PurchaseLine> = {}): PurchaseLine => ({
  category: 'ฟิล์มกรองแสง',
  qty: 10,
  cost: 80,
  ...over,
});

describe('purchaseTotal', () => {
  it('รวมจำนวน × ราคาต่อหน่วย ทุกบรรทัด', () => {
    expect(purchaseTotal([line({ qty: 62.5, cost: 80 }), line({ qty: 1, cost: 4600 })])).toBe(9600);
  });

  it('ทนเศษทศนิยมของฟิล์มที่คิดเป็นตารางฟุต', () => {
    expect(purchaseTotal([line({ qty: 62.5, cost: 80 })])).toBe(5000);
  });

  it('ใบเปล่าเป็นศูนย์ ไม่ใช่ NaN', () => {
    expect(purchaseTotal([])).toBe(0);
  });
});

describe('expenseCategoryFor', () => {
  it('ใช้หมวด "ซื้อ<ชนิดสินค้า>" เมื่อมีอยู่จริง', () => {
    expect(expenseCategoryFor('ฟิล์มกรองแสง', AVAILABLE)).toBe('ซื้อฟิล์มกรองแสง');
  });

  it('ตกมาที่หมวดกลางเมื่อชนิดสินค้ายังไม่มีหมวดของตัวเอง', () => {
    // ร้านเพิ่มชนิดสินค้าใหม่ได้ตลอด การรับของต้องไม่ล้มเพราะเรื่องที่คนรับของแก้ไม่ได้
    expect(expenseCategoryFor('จอ+กล้อง', AVAILABLE)).toBe(FALLBACK_CATEGORY);
    expect(expenseCategoryFor('', AVAILABLE)).toBe(FALLBACK_CATEGORY);
  });
});

describe('purchaseExpenseLines', () => {
  it('รวมเป็นหนึ่งบรรทัดต่อหนึ่งหมวด ไม่ใช่ต่อหนึ่งสินค้า', () => {
    const out = purchaseExpenseLines(
      [
        line({ category: 'ฟิล์มกรองแสง', qty: 10, cost: 80 }),
        line({ category: 'ฟิล์มกรองแสง', qty: 5, cost: 100 }),
        line({ category: 'เครื่องเสียง', qty: 1, cost: 4600 }),
      ],
      AVAILABLE,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ category: 'ซื้อเครื่องเสียง', amount: 4600 });
    expect(out[1]).toMatchObject({ category: 'ซื้อฟิล์มกรองแสง', amount: 1300 });
  });

  it('ชนิดสินค้าที่ไม่มีหมวดของตัวเอง มารวมกันในหมวดกลาง', () => {
    const out = purchaseExpenseLines(
      [
        line({ category: 'จอ+กล้อง', qty: 1, cost: 500 }),
        line({ category: 'อะไหล่', qty: 2, cost: 150 }),
      ],
      AVAILABLE,
    );
    expect(out).toHaveLength(1);
    expect(out[0].category).toBe(FALLBACK_CATEGORY);
    expect(out[0].amount).toBe(800);
    expect(out[0].productCategories).toEqual(['จอ+กล้อง', 'อะไหล่']);
  });

  it('ของแถมยอดศูนย์ ไม่กลายเป็นค่าใช้จ่าย', () => {
    expect(purchaseExpenseLines([line({ qty: 3, cost: 0 })], AVAILABLE)).toEqual([]);
  });
});

describe('purchaseExpenseRows', () => {
  const base = {
    shop: 'lp',
    supplier: 'Central Audio',
    docNo: 'INV-15649',
    lines: [line({ category: 'ฟิล์มกรองแสง', qty: 62.5, cost: 80 })],
    available: AVAILABLE,
  };

  it('จ่ายแล้ว ลงวันที่จ่ายและแหล่งเงิน ไม่มีวันครบกำหนด', () => {
    const [r] = purchaseExpenseRows({
      ...base,
      payment: { status: 'จ่ายแล้ว', date: '2026-12-04', source: 'ธนาคาร — คูลมาน' },
    });
    expect(r.status).toBe('จ่ายแล้ว');
    expect(r.paid_at).toBe('2026-12-04');
    expect(r.due_at).toBeNull();
    expect(r.source).toBe('ธนาคาร — คูลมาน');
  });

  it('รอจ่าย ลงวันครบกำหนด ไม่มีวันที่จ่าย', () => {
    // การ์ดเจ้าหนี้อ่าน due_at ของแถวที่ยังไม่จ่าย ถ้าใส่ทั้งสองช่อง
    // รายการที่จ่ายไปแล้วจะไปโผล่ในเจ้าหนี้ด้วย
    const [r] = purchaseExpenseRows({
      ...base,
      payment: { status: 'รอจ่าย', date: '2027-01-10' },
    });
    expect(r.status).toBe('รอจ่าย');
    expect(r.paid_at).toBeNull();
    expect(r.due_at).toBe('2027-01-10');
    expect(r.source).toBe('');
  });

  it('ผูกกลับไปที่ใบส่งของด้วยเลขที่เดียวกับล็อต', () => {
    const [r] = purchaseExpenseRows({
      ...base,
      payment: { status: 'รอจ่าย', date: '2027-01-10' },
    });
    expect(r.stock_doc_no).toBe('INV-15649');
  });

  it('รายละเอียดบอกได้ว่า ของใคร ใบไหน อะไรบ้าง', () => {
    // รายการค่าใช้จ่ายที่เขียนว่า "ซื้อของ" เฉย ๆ คือรายการที่ไม่มีใครตรวจได้
    const [r] = purchaseExpenseRows({
      ...base,
      payment: { status: 'จ่ายแล้ว', date: '2026-12-04', source: 'เงินสด' },
    });
    expect(r.description).toBe(
      'รับของเข้าสต็อก · ฟิล์มกรองแสง · จาก Central Audio · ใบส่งของ INV-15649',
    );
  });

  it('ไม่ใช่การจ่ายแทน Finnix — ของเข้าสต็อกเป็นของสาขานี้เสมอ', () => {
    const [r] = purchaseExpenseRows({
      ...base,
      payment: { status: 'จ่ายแล้ว', date: '2026-12-04', source: 'เงินสด' },
    });
    expect(r.expense_kind).toBe('ค่าใช้จ่าย');
  });

  it('ใบที่ไม่มียอดเลย ไม่สร้างค่าใช้จ่าย', () => {
    expect(
      purchaseExpenseRows({
        ...base,
        lines: [line({ qty: 2, cost: 0 })],
        payment: { status: 'รอจ่าย', date: '2027-01-10' },
      }),
    ).toEqual([]);
  });
});
