import { describe, it, expect } from 'vitest';

import {
  changePct,
  expensesOfMonth,
  lastDayOf,
  outstandingAt,
  previousMonth,
  recognizedOn,
  revenueOfMonth,
  settledOn,
  summarizeMonth,
  type ExpenseRow,
  type SaleDoc,
} from '@/lib/domain/monthlyFinance';

/**
 * กฎรายได้ของรายงานรายเดือน (ร้านสั่ง 1 ธ.ค. 2569).
 *
 * "จะนับเป็นรายได้เมื่อได้เงินแล้ว และส่งงานมอบแล้ว เท่านั้น"
 *
 * เทสต์ชุดนี้คือที่ที่กฎนั้นถูกเขียนให้ตรวจสอบได้ เพราะมันเป็นกฎที่พอใช้ไปสาม
 * เดือนแล้วไม่มีใครจำได้ว่าตกลงกันว่าอะไร
 */
const doc = (over: Partial<SaleDoc> = {}): SaleDoc => ({
  id: 'JT-1',
  shop: 'lp',
  channel: 'ปลีก',
  total: 10000,
  gross: 10000,
  deliveredOn: '2026-09-10',
  receipts: [{ on: '2026-09-10', amount: 10000, cleared: true }],
  taxInvoice: false,
  materialCost: 3000,
  byCategory: { ฟิล์มกรองแสง: 10000 },
  ...over,
});

describe('ปฏิทิน', () => {
  it('หาเดือนก่อนข้ามปีได้', () => {
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-10')).toBe('2026-09');
  });

  it('รู้วันสุดท้ายของเดือน รวมปีอธิกสุรทิน', () => {
    expect(lastDayOf('2026-02')).toBe('2026-02-28');
    expect(lastDayOf('2024-02')).toBe('2024-02-29');
    expect(lastDayOf('2026-09')).toBe('2026-09-30');
  });
});

describe('รับรู้รายได้เมื่อครบทั้งสองข้อ', () => {
  it('ลงเดือนที่เงื่อนไขข้อหลังครบ — ส่งมอบก่อน เก็บเงินทีหลัง', () => {
    const d = doc({
      deliveredOn: '2026-09-28',
      receipts: [{ on: '2026-10-05', amount: 10000, cleared: true }],
    });
    expect(recognizedOn(d)).toBe('2026-10-05');
  });

  it('ลงเดือนที่เงื่อนไขข้อหลังครบ — เก็บเงินก่อน ส่งมอบทีหลัง', () => {
    const d = doc({
      deliveredOn: '2026-10-03',
      receipts: [{ on: '2026-09-20', amount: 10000, cleared: true }],
    });
    expect(recognizedOn(d)).toBe('2026-10-03');
  });

  it('ยังไม่ส่งมอบ = ยังไม่ใช่รายได้ ต่อให้จ่ายครบแล้ว', () => {
    expect(recognizedOn(doc({ deliveredOn: '' }))).toBe('');
  });

  it('เก็บเงินไม่ครบ = ยังไม่ใช่รายได้ ต่อให้ส่งมอบแล้ว', () => {
    const d = doc({ receipts: [{ on: '2026-09-10', amount: 4000, cleared: true }] });
    expect(recognizedOn(d)).toBe('');
  });

  it('เช็คที่ยังไม่เคลียร์ ยังไม่ถือว่าได้เงิน', () => {
    // ร้านตอบ 1 ธ.ค. 2569: นับตอนเงินเข้าบัญชี
    const d = doc({ receipts: [{ on: '2026-09-10', amount: 10000, cleared: false }] });
    expect(recognizedOn(d)).toBe('');
  });

  it('เช็คเคลียร์แล้ว ลงเดือนที่เคลียร์ ไม่ใช่เดือนที่รับเช็ค', () => {
    const d = doc({
      receipts: [{ on: '2026-09-10', amount: 10000, cleared: true, clearedOn: '2026-10-02' }],
    });
    expect(recognizedOn(d)).toBe('2026-10-02');
  });

  it('เช็คเด้ง เงินไม่เคยถึงมือ', () => {
    const d = doc({
      receipts: [{ on: '2026-09-10', amount: 10000, cleared: true, bounced: true }],
    });
    expect(settledOn(d)).toBe('');
    expect(recognizedOn(d)).toBe('');
  });

  it('จ่ายหลายงวด นับวันที่งวดสุดท้ายทำให้ครบ', () => {
    const d = doc({
      receipts: [
        { on: '2026-08-01', amount: 3000, cleared: true },
        { on: '2026-09-15', amount: 7000, cleared: true },
      ],
    });
    expect(settledOn(d)).toBe('2026-09-15');
  });

  it('ใบยอดศูนย์ (งานเคลม งานแถม) จบที่วันส่งมอบ', () => {
    // ไม่มีเงินให้รอ การค้างไว้ตลอดกาลคือการทำให้งานเคลมหายไปจากรายงาน
    expect(recognizedOn(doc({ total: 0, receipts: [] }))).toBe('2026-09-10');
  });

  it('ทนเศษสตางค์จากการปัดของแต่ละบรรทัด', () => {
    const d = doc({
      total: 10000,
      receipts: [{ on: '2026-09-10', amount: 9999.995, cleared: true }],
    });
    expect(settledOn(d)).toBe('2026-09-10');
  });
});

describe('รายได้ของเดือน', () => {
  it('แยกส่วนลดและ VAT ออกจากฐานกำไร', () => {
    const r = revenueOfMonth(
      [
        doc({
          gross: 11000,
          total: 10700,
          taxInvoice: true,
          receipts: [{ on: '2026-09-10', amount: 10700, cleared: true }],
        }),
      ],
      '2026-09',
    );
    expect(r.gross).toBe(11000);
    expect(r.discount).toBe(300);
    expect(r.billed).toBe(10700);
    expect(r.vat).toBe(700); // 10700 − 10700/1.07
    expect(r.net).toBe(10000);
  });

  it('ไม่มีใบกำกับภาษี = ไม่มี VAT ให้ถอด', () => {
    const r = revenueOfMonth(
      [
        doc({
          total: 10700,
          taxInvoice: false,
          receipts: [{ on: '2026-09-10', amount: 10700, cleared: true }],
        }),
      ],
      '2026-09',
    );
    expect(r.vat).toBe(0);
  });

  it('เงินที่เก็บแทน Finnix สาขาอื่น ไม่ใช่รายได้', () => {
    // สาขาที่รับเงินแทนบ่อยจะดูทำยอดได้ดี ทั้งที่ต้องส่งคืน (0031/0068)
    expect(revenueOfMonth([doc({ held: true })], '2026-09').billed).toBe(0);
  });

  it('นับใบงานและคัน และแยกยอดตามชนิดสินค้า', () => {
    const r = revenueOfMonth(
      [
        doc({ id: 'A', byCategory: { ฟิล์มกรองแสง: 6000, เครื่องเสียง: 4000 } }),
        doc({ id: 'B', byCategory: { ฟิล์มกรองแสง: 10000 } }),
      ],
      '2026-09',
    );
    expect(r.docs).toBe(2);
    expect(r.byCategory['ฟิล์มกรองแสง']).toEqual({ amount: 16000, docs: 2 });
    expect(r.byCategory['เครื่องเสียง']).toEqual({ amount: 4000, docs: 1 });
  });
});

describe('ยอดคงค้าง ณ สิ้นเดือน', () => {
  it('ส่งมอบแล้วเก็บไม่ครบ → ค้างรับเท่าที่เหลือ และเงินที่รับมาเป็นรายได้รับล่วงหน้า', () => {
    // งานใบเดียวอยู่สองช่องพร้อมกัน และนั่นถูก ไม่ใช่การนับซ้ำ
    const o = outstandingAt(
      [doc({ total: 50000, receipts: [{ on: '2026-09-05', amount: 20000, cleared: true }] })],
      '2026-09',
    );
    expect(o.receivable).toBe(30000);
    expect(o.deferred).toBe(20000);
    expect(o.deposits).toBe(0);
  });

  it('มัดจำงานที่ยังไม่ส่งมอบ เป็นรายได้รับล่วงหน้า ไม่ใช่ค้างรับ', () => {
    const o = outstandingAt(
      [doc({ deliveredOn: '', receipts: [{ on: '2026-09-05', amount: 8000, cleared: true }] })],
      '2026-09',
    );
    expect(o.receivable).toBe(0);
    expect(o.deposits).toBe(8000);
    expect(o.deferred).toBe(8000);
  });

  it('เช็ครอเคลียริ่งอยู่ในค้างรับแล้ว เป็นบรรทัดย่อย ไม่ใช่ยอดเพิ่ม', () => {
    const o = outstandingAt(
      [doc({ total: 10000, receipts: [{ on: '2026-09-20', amount: 10000, cleared: false }] })],
      '2026-09',
    );
    expect(o.receivable).toBe(10000);
    expect(o.unclearedCheques).toBe(10000);
  });

  it('ตัดยอด ณ สิ้นเดือนนั้น ไม่ใช่ ณ ตอนเปิดรายงาน', () => {
    // รายงานเดือน ก.ย. ที่เปิดดูเดือน ธ.ค. ต้องให้เลขเดียวกับที่เปิดดูเมื่อ 1 ต.ค.
    const d = doc({
      deliveredOn: '2026-09-25',
      receipts: [{ on: '2026-10-08', amount: 10000, cleared: true }],
    });
    expect(outstandingAt([d], '2026-09').receivable).toBe(10000);
    expect(outstandingAt([d], '2026-10').receivable).toBe(0);
  });
});

describe('ค่าใช้จ่ายจัดตามงบกำไรขาดทุน', () => {
  const groups: Record<string, string> = {
    ค่าแรงช่าง: 'ต้นทุนขายและบริการ',
    การตลาด: 'ค่าใช้จ่ายในการขาย',
    ค่าเช่า: 'ค่าใช้จ่ายในการบริหาร',
    ดอกเบี้ยจ่าย: 'ต้นทุนทางการเงิน',
    ซื้อฟิล์มกรองแสง: 'ซื้อสินค้าเข้าสต็อก (ไม่ใช่ค่าใช้จ่าย)',
    'ก่อสร้าง/ตกแต่งร้าน': 'สินทรัพย์ถาวร (ไม่ใช่ค่าใช้จ่าย)',
    'ซ่อมแซมอาคาร/สถานที่': 'ค่าใช้จ่ายในการบริหาร',
    ค่าเสื่อมราคา: 'ค่าใช้จ่ายในการบริหาร',
  };
  const groupOf = (c: string) => groups[c] ?? '';
  const exp = (over: Partial<ExpenseRow> = {}): ExpenseRow => ({
    paidOn: '2026-09-05',
    dueOn: '',
    category: 'ค่าเช่า',
    amount: 1000,
    shop: 'lp',
    status: 'จ่ายแล้ว',
    ...over,
  });

  it('แยกต้นทุนบริการ ค่าใช้จ่ายดำเนินงาน และต้นทุนทางการเงิน', () => {
    const s = expensesOfMonth(
      [
        exp({ category: 'ค่าแรงช่าง', amount: 30000 }),
        exp({ category: 'การตลาด', amount: 5000 }),
        exp({ category: 'ค่าเช่า', amount: 20000 }),
        exp({ category: 'ดอกเบี้ยจ่าย', amount: 800 }),
      ],
      '2026-09',
      groupOf,
    );
    expect(s.costOfSales).toBe(30000);
    expect(s.operating).toBe(25000);
    expect(s.finance).toBe(800);
  });

  it('ซื้อของเข้าสต็อกไม่ใช่ค่าใช้จ่าย — ไม่รวมในยอดดำเนินงาน', () => {
    // ต้นทุนของที่ขายไปมาจากล็อตอยู่แล้ว (0027) นับที่นี่ด้วยคือนับสองครั้ง
    const s = expensesOfMonth(
      [exp({ category: 'ซื้อฟิล์มกรองแสง', amount: 90000 })],
      '2026-09',
      groupOf,
    );
    expect(s.stockPurchases).toBe(90000);
    expect(s.operating).toBe(0);
    expect(s.costOfSales).toBe(0);
  });

  it('สร้าง/ตกแต่งร้านไม่ใช่ค่าใช้จ่ายของเดือนนั้น (0102)', () => {
    // ตกแต่งร้านใหม่ลงทั้งก้อน = เดือนนั้นขาดทุนยับทั้งที่ธุรกิจปกติ แล้วอีก
    // ห้าปีกำไรเกินจริง สิ่งที่เข้างบคือค่าเสื่อมราคารายเดือน
    const s = expensesOfMonth(
      [
        exp({ category: 'ก่อสร้าง/ตกแต่งร้าน', amount: 800000 }),
        exp({ category: 'ค่าเสื่อมราคา', amount: 13333 }),
      ],
      '2026-09',
      groupOf,
    );
    expect(s.fixedAssets).toBe(800000);
    expect(s.operating).toBe(13333);
    expect(s.costOfSales).toBe(0);
  });

  it('ซ่อมแซมของเดิมให้กลับมาเหมือนเดิม ยังเป็นค่าใช้จ่ายเหมือนเดิม', () => {
    // เส้นแบ่งคือ ทำให้ดีขึ้น/ใหม่ขึ้น = ทุน · รักษาสภาพเดิม = ค่าใช้จ่าย
    const s = expensesOfMonth(
      [exp({ category: 'ซ่อมแซมอาคาร/สถานที่', amount: 4500 })],
      '2026-09',
      groupOf,
    );
    expect(s.operating).toBe(4500);
    expect(s.fixedAssets).toBe(0);
  });

  it('หมวดที่ยังไม่จัดกลุ่ม ไปรวมท้ายรายงาน ไม่ใช่หายไป', () => {
    const s = expensesOfMonth([exp({ category: 'หมวดใหม่ที่เพิ่งเพิ่ม' })], '2026-09', groupOf);
    expect(s.ungrouped).toBe(1000);
    expect(s.groups.at(-1)?.name).toBe('อื่น ๆ (ยังไม่จัดหมวด)');
  });

  it('จ่ายแทน Finnix ไม่ใช่ค่าใช้จ่ายของสาขา (0032)', () => {
    const s = expensesOfMonth([exp({ paidForFinnix: true })], '2026-09', groupOf);
    expect(s.operating).toBe(0);
  });

  it('ยังไม่จ่าย = ยังไม่เข้าเดือนไหน', () => {
    const s = expensesOfMonth([exp({ paidOn: '' })], '2026-09', groupOf);
    expect(s.operating).toBe(0);
  });

  it('บอกยอดเงินเดือนก้อนรวมที่ยังไม่ได้แยกช่าง/ออฟฟิศ', () => {
    // ตัวเลขนี้คือ "กำไรขั้นต้นสูงเกินจริงอยู่เท่าไหร่" ที่รายงานต้องเตือน
    const s = expensesOfMonth([exp({ category: 'เงินเดือน', amount: 60000 })], '2026-09', groupOf);
    expect(s.unsplitSalary).toBe(60000);
  });
});

describe('สรุปทั้งเดือน', () => {
  it('ต้นทุนขาย = วัสดุจากล็อต + ค่าใช้จ่ายกลุ่มต้นทุนบริการ', () => {
    const s = summarizeMonth({
      docs: [
        doc({
          total: 100000,
          gross: 100000,
          materialCost: 30000,
          receipts: [{ on: '2026-09-10', amount: 100000, cleared: true }],
        }),
      ],
      expenses: [
        {
          paidOn: '2026-09-05',
          dueOn: '',
          category: 'ค่าแรงช่าง',
          amount: 20000,
          shop: 'lp',
          status: 'จ่ายแล้ว',
        },
      ],
      month: '2026-09',
      groupOf: () => 'ต้นทุนขายและบริการ',
    });
    expect(s.costOfSales).toBe(50000);
    expect(s.grossProfit).toBe(50000);
  });

  it('กำไรก่อนภาษี = กำไรจากการดำเนินงาน − ต้นทุนทางการเงิน', () => {
    const s = summarizeMonth({
      docs: [
        doc({
          total: 100000,
          gross: 100000,
          materialCost: 0,
          receipts: [{ on: '2026-09-10', amount: 100000, cleared: true }],
        }),
      ],
      expenses: [
        {
          paidOn: '2026-09-05',
          dueOn: '',
          category: 'ค่าเช่า',
          amount: 40000,
          shop: 'lp',
          status: 'จ่ายแล้ว',
        },
        {
          paidOn: '2026-09-06',
          dueOn: '',
          category: 'ดอกเบี้ย',
          amount: 1000,
          shop: 'lp',
          status: 'จ่ายแล้ว',
        },
      ],
      month: '2026-09',
      groupOf: (c) => (c === 'ดอกเบี้ย' ? 'ต้นทุนทางการเงิน' : 'ค่าใช้จ่ายในการบริหาร'),
    });
    expect(s.operatingProfit).toBe(60000);
    expect(s.preTaxProfit).toBe(59000);
  });
});

describe('changePct', () => {
  it('คืน null เมื่อเดือนก่อนเป็นศูนย์ ไม่ใช่ ∞%', () => {
    // สาขาที่เพิ่งเปิด ต้องขึ้นว่า "ไม่มีข้อมูลเดือนก่อน"
    expect(changePct(1000, 0)).toBeNull();
  });

  it('คิด % จากค่าสัมบูรณ์ เพื่อให้เดือนก่อนติดลบยังอ่านรู้เรื่อง', () => {
    expect(changePct(50, -100)).toBe(150);
  });
});
