import { describe, it, expect } from 'vitest';

import {
  buildCommission,
  chequeDays,
  schemeFor,
  tierFor,
  type CommissionPayment,
  type CommissionScheme,
} from '@/lib/domain/wholesaleCommission';

/**
 * ค่าคอมเซลล์ขายส่ง คิดจากเงินที่เก็บได้ (ร้านขอ 1 ธ.ค. 2569).
 *
 * ข้อที่สำคัญที่สุดคือข้อแรก: เช็คที่ยังไม่เคลียร์ริ่ง ก็นับเป็นค่าคอมของเดือน
 * ที่เก็บมาได้ — ร้านบอกเองว่า "เช็คอาจจะยังไม่ได้เคลียร์ริ่งเลย" ถ้ารอเคลียร์
 * ค่าคอมของเดือนหนึ่งจะไปโผล่อีกสองเดือนข้างหน้า
 */
const TIERS = [
  { upToDays: 30, percent: 2 },
  { upToDays: 60, percent: 1.5 },
  { upToDays: null, percent: 1 },
];

const scheme = (over: Partial<CommissionScheme> = {}): CommissionScheme => ({
  shopId: null,
  effectiveFrom: '2026-01-01',
  tiers: TIERS,
  deductBounced: true,
  ...over,
});

const pay = (over: Partial<CommissionPayment> = {}): CommissionPayment => ({
  orderId: 'WS-NT-0001',
  shopId: 'north',
  salesBy: 'โหน่ง',
  amount: 10000,
  paidAt: '2026-11-10',
  isCheque: false,
  chequeDate: '',
  bouncedAt: '',
  ...over,
});

const run = (payments: CommissionPayment[], schemes = [scheme()], month = '2026-11') =>
  buildCommission({ payments, schemes, month });

describe('เช็คที่ยังไม่เคลียร์ ก็เป็นค่าคอมของเดือนที่เก็บมาได้', () => {
  it('นับที่วันรับเช็ค ไม่ใช่วันที่เงินเข้าบัญชี', () => {
    const r = run([
      pay({ amount: 23000, isCheque: true, paidAt: '2026-11-02', chequeDate: '2026-12-02' }),
    ]);
    expect(r.rows[0].collected).toBe(23000);
    // อายุ 30 วัน → ขั้นแรก 2%
    expect(r.rows[0].commission).toBe(460);
  });

  it('เช็คที่รับเดือนก่อน ไม่กลับมาเป็นค่าคอมเดือนนี้ตอนเคลียร์', () => {
    // เคลียร์เมื่อไหร่ไม่เกี่ยว — ค่าคอมจบไปตั้งแต่เดือนที่รับเช็คแล้ว
    const r = run([pay({ paidAt: '2026-10-20', isCheque: true, chequeDate: '2026-11-20' })]);
    expect(r.rows).toEqual([]);
  });
});

describe('อัตราตามอายุเช็ค', () => {
  it('เงินสดและเงินโอน อายุ 0 วัน ได้ขั้นสูงสุด', () => {
    const r = run([pay({ amount: 10000 })]);
    expect(r.rows[0].lines[0]).toMatchObject({ days: 0, percent: 2 });
    expect(r.rows[0].commission).toBe(200);
  });

  it('เช็คยาวขึ้น เปอร์เซ็นต์ลดลงตามขั้น', () => {
    const r = run([
      pay({
        orderId: 'A',
        amount: 10000,
        isCheque: true,
        paidAt: '2026-11-01',
        chequeDate: '2026-12-01',
      }), // 30 วัน
      pay({
        orderId: 'B',
        amount: 10000,
        isCheque: true,
        paidAt: '2026-11-01',
        chequeDate: '2026-12-15',
      }), // 44 วัน
      pay({
        orderId: 'C',
        amount: 10000,
        isCheque: true,
        paidAt: '2026-11-01',
        chequeDate: '2027-02-01',
      }), // 92 วัน
    ]);
    expect(r.rows[0].lines.map((l) => l.percent)).toEqual([2, 1.5, 1]);
    expect(r.rows[0].commission).toBe(450);
  });

  it('ขอบของขั้น นับรวมวันนั้นด้วย', () => {
    // 30 วันพอดี ต้องยังเป็นขั้น "ไม่เกิน 30" ไม่ใช่ตกไปขั้นถัดไป
    expect(tierFor(TIERS, 30)?.percent).toBe(2);
    expect(tierFor(TIERS, 31)?.percent).toBe(1.5);
  });

  it('ขั้นที่กรอกสลับลำดับมา ให้ผลเหมือนที่คนอ่านตารางคาดไว้', () => {
    const jumbled = [
      { upToDays: null, percent: 1 },
      { upToDays: 60, percent: 1.5 },
      { upToDays: 30, percent: 2 },
    ];
    expect(tierFor(jumbled, 10)?.percent).toBe(2);
    expect(tierFor(jumbled, 90)?.percent).toBe(1);
  });

  it('เช็คที่ลืมกรอกวันหน้าเช็ค ได้อัตราสูงสุดไว้ก่อน', () => {
    /*
      ให้คนเห็นว่าผิดแล้วไปกรอก ดีกว่าหักเงินเซลล์เงียบ ๆ จากช่องที่ยังไม่มีใคร
      กรอก — ตัวเลขที่หายไปโดยไม่มีใครรู้ คือตัวเลขที่ไม่มีใครไปแก้
    */
    expect(chequeDays({ isCheque: true, paidAt: '2026-11-01', chequeDate: '' })).toBe(0);
  });

  it('วันหน้าเช็คที่กรอกย้อนหลัง นับเป็น 0 ไม่ใช่ติดลบ', () => {
    expect(chequeDays({ isCheque: true, paidAt: '2026-11-10', chequeDate: '2026-11-01' })).toBe(0);
  });
});

describe('กติกาเปลี่ยนตามเวลา', () => {
  const old = scheme({ effectiveFrom: '2026-01-01', tiers: [{ upToDays: null, percent: 2 }] });
  const next = scheme({ effectiveFrom: '2026-11-15', tiers: [{ upToDays: null, percent: 1 }] });

  it('ใช้กติกาที่มีผล ณ วันที่เก็บเงิน ไม่ใช่กติกาล่าสุดเสมอ', () => {
    /*
      กติกาที่เปลี่ยนกลางเดือน ต้องไม่ย้อนไปแก้ค่าคอมของเงินที่เก็บมาก่อนหน้า
      — ไม่งั้นตัวเลขที่เซลล์เห็นเมื่อวาน กับที่เห็นวันนี้ จะไม่เหมือนกัน
    */
    const r = run(
      [
        pay({ orderId: 'A', amount: 10000, paidAt: '2026-11-10' }),
        pay({ orderId: 'B', amount: 10000, paidAt: '2026-11-20' }),
      ],
      [old, next],
    );
    expect(r.rows[0].lines.map((l) => l.percent)).toEqual([2, 1]);
  });

  it('กติกาเฉพาะสาขา ชนะกติกากลางของวันเดียวกัน', () => {
    const central = scheme({
      shopId: null,
      effectiveFrom: '2026-11-01',
      tiers: [{ upToDays: null, percent: 1 }],
    });
    const branch = scheme({
      shopId: 'north',
      effectiveFrom: '2026-11-01',
      tiers: [{ upToDays: null, percent: 3 }],
    });
    expect(schemeFor([central, branch], 'north', '2026-11-10')?.tiers[0].percent).toBe(3);
    expect(schemeFor([central, branch], 'cm', '2026-11-10')?.tiers[0].percent).toBe(1);
  });

  it('ยังไม่มีกติกาที่มีผล ค่าคอมเป็นศูนย์ และบอกว่ามีกี่รายการ', () => {
    // เงียบ ๆ ให้ศูนย์โดยไม่บอก คือค่าคอมที่หายไปโดยไม่มีใครรู้
    const r = run([pay()], [scheme({ effectiveFrom: '2027-01-01' })]);
    expect(r.rows[0].commission).toBe(0);
    expect(r.missingScheme).toBe(1);
  });
});

describe('เช็คเด้ง', () => {
  const bounced = pay({
    amount: 10000,
    isCheque: true,
    paidAt: '2026-10-05',
    // 30 วันพอดี → ขั้นแรก 2% = 200 บาท คือยอดที่เคยจ่ายไปเดือนตุลาคม
    chequeDate: '2026-11-04',
    bouncedAt: '2026-11-20',
  });

  it('หักคืนในเดือนที่เด้ง ด้วยยอดที่เคยจ่ายไป', () => {
    /*
      ใช้กติกา ณ วันที่รับเช็ค ไม่ใช่ของเดือนที่เด้ง — ยอดที่หักต้องเท่ากับยอด
      ที่เคยจ่าย ไม่งั้นการเปลี่ยนอัตราระหว่างนั้นจะทำให้หักเกินหรือหักขาด
    */
    const r = run([bounced]);
    expect(r.rows[0]).toMatchObject({ collected: 0, commission: 0, clawback: 200, net: -200 });
  });

  it('กติกาที่สั่งไม่หัก ก็ไม่หัก', () => {
    // ร้านยังไม่ตัดสินว่าจะหักหรือไม่ (1 ธ.ค. 2569) จึงเป็นสวิตช์ ไม่ใช่กฎตายตัว
    const r = run([bounced], [scheme({ deductBounced: false })]);
    expect(r.rows).toEqual([]);
  });

  it('เช็คที่เด้งเดือนอื่น ไม่มาหักเดือนนี้', () => {
    const r = run([{ ...bounced, bouncedAt: '2026-12-02' }]);
    expect(r.rows).toEqual([]);
  });

  it('เก็บได้และเด้งในเดือนเดียวกัน หักกันเองในเดือนนั้น', () => {
    const r = run([{ ...bounced, paidAt: '2026-11-05', chequeDate: '2026-11-25' }]);
    expect(r.rows[0]).toMatchObject({ collected: 10000, commission: 200, clawback: 200, net: 0 });
  });
});

describe('เงินที่ไม่รู้ว่าเป็นของเซลล์คนไหน', () => {
  it('ไม่ถูกยัดให้ใคร แต่แสดงแยกไว้ให้เห็น', () => {
    /*
      การเฉลี่ยหรือโยนให้คนแรกในรายการ คือการจ่ายเงินให้คนที่ไม่ได้ขาย
      แสดงแยกไว้แล้วให้ร้านไปเติมชื่อเซลล์ใน PO
    */
    const r = run([pay({ salesBy: '' }), pay({ salesBy: '   ' }), pay({ salesBy: 'โหน่ง' })]);
    expect(r.unassigned).toEqual({ collected: 20000, count: 2 });
    expect(r.rows.map((x) => x.salesBy)).toEqual(['โหน่ง']);
  });
});

describe('รวมทั้งเดือน', () => {
  it('แยกตามเซลล์ และเรียงจากได้มากไปน้อย', () => {
    const r = run([
      pay({ salesBy: 'เคน', amount: 5000 }),
      pay({ salesBy: 'โหน่ง', amount: 20000 }),
      pay({ salesBy: 'เคน', amount: 5000, orderId: 'B' }),
    ]);
    expect(r.rows.map((x) => x.salesBy)).toEqual(['โหน่ง', 'เคน']);
    expect(r.rows[1].collected).toBe(10000);
    expect(r.totals).toMatchObject({ collected: 30000, commission: 600, clawback: 0, net: 600 });
  });

  it('เซลล์ที่ขายหลายสาขา บอกว่ามาจากสาขาไหนบ้าง', () => {
    const r = run([pay({ shopId: 'north' }), pay({ shopId: 'cm', orderId: 'B' })]);
    expect(r.rows[0].shops.sort()).toEqual(['cm', 'north']);
  });

  it('เดือนที่ไม่มีการเก็บเงินเลย ได้ตารางว่าง ไม่ใช่แถวศูนย์', () => {
    expect(run([pay({ paidAt: '2026-09-01' })]).rows).toEqual([]);
  });
});
