import { describe, it, expect } from 'vitest';

import {
  buildStockReport,
  LOW_SQFT,
  type ReportMovement,
  type ReportProduct,
} from '@/lib/domain/stockReport';

/**
 * รายงานสต็อก ยกมา/รับเข้า/ใช้ไป/คงเหลือ (ร้านขอ 30 พ.ย. 2569).
 *
 * ตัวเลขทั้งสี่ต้องบวกลบกันลงตัวเสมอ — ยกมา + รับเข้า − ใช้ไป = คงเหลือ
 * รายงานสต็อกที่สี่ตัวนี้ไม่ลงตัว คือรายงานที่ไม่มีใครใช้ตัดสินใจสั่งของ
 */
const film = (over: Partial<ReportProduct> = {}): ReportProduct => ({
  id: 1,
  name: 'ฟิล์ม 3M CRM 60% (250)',
  shortName: '3M60',
  category: 'ฟิล์มกรองแสง',
  shop: 'cm',
  qty: 4,
  ...over,
});

const mv = (over: Partial<ReportMovement> = {}): ReportMovement => ({
  itemName: 'ฟิล์ม 3M CRM 60% (250)',
  shop: 'cm',
  kind: 'ใบงาน',
  documentId: 'JT-CM-00001',
  change: -1,
  qtyBefore: 5,
  qtyAfter: 4,
  movedAt: '2026-11-10T03:00:00Z',
  ...over,
});

const PERIOD = { from: '2026-11-01', to: '2026-11-30' };

describe('ยกมา รับเข้า ใช้ไป คงเหลือ', () => {
  it('ยกมาคือจำนวนก่อนของแถวแรก คงเหลือคือจำนวนหลังของแถวสุดท้าย', () => {
    /*
      อ่านจากจำนวนก่อน/หลังที่สมุดบันทึกไว้ ไม่ใช่ไล่บวกเอง — ถ้าไล่บวกแล้วมี
      แถวไหนหลุดไป ยอดจะเพี้ยนเงียบ ๆ โดยไม่มีอะไรฟ้อง
    */
    const r = buildStockReport({
      products: [film({ qty: 7 })],
      movements: [
        mv({ change: -2, qtyBefore: 10, qtyAfter: 8, movedAt: '2026-11-05T03:00:00Z' }),
        mv({ change: -1, qtyBefore: 8, qtyAfter: 7, movedAt: '2026-11-20T03:00:00Z' }),
      ],
      ...PERIOD,
    });

    expect(r.rows[0].opening).toBe(10);
    expect(r.rows[0].closing).toBe(7);
  });

  it('ยกมา + รับเข้า − ใช้ไป = คงเหลือ', () => {
    const r = buildStockReport({
      products: [film({ qty: 12 })],
      movements: [
        mv({ kind: 'รับเข้า', change: 10, qtyBefore: 5, qtyAfter: 15, documentId: 'INV-1' }),
        mv({ change: -3, qtyBefore: 15, qtyAfter: 12, movedAt: '2026-11-15T03:00:00Z' }),
      ],
      ...PERIOD,
    });
    const row = r.rows[0];

    expect(row.opening).toBe(5);
    expect(row.received).toBe(10);
    expect(row.used).toBe(3);
    expect(row.closing).toBe(12);
    expect(row.opening + row.received - row.used).toBe(row.closing);
  });

  it('ของที่ไม่ขยับเลยในช่วง ยกมาเท่ากับคงเหลือ', () => {
    // ไม่ใช่แถวที่หายไป — ของที่ยังอยู่บนชั้นคือสิ่งที่รายงานนี้มีไว้ให้ดู
    const r = buildStockReport({ products: [film({ qty: 6 })], movements: [], ...PERIOD });
    expect(r.rows[0]).toMatchObject({ opening: 6, closing: 6, received: 0, used: 0 });
  });

  it('ของที่ขยับนอกช่วง ไม่ถูกนับ', () => {
    const r = buildStockReport({
      products: [film({ qty: 4 })],
      movements: [mv({ movedAt: '2026-10-20T03:00:00Z' })],
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ used: 0, opening: 4, closing: 4 });
  });

  it('วันสุดท้ายของช่วง นับรวมทั้งวัน', () => {
    /*
      ของที่ตัดตอนสามทุ่มของวันสิ้นเดือน ต้องอยู่ในเดือนนั้น — เทียบด้วยนาฬิกา
      ของร้าน ไม่ใช่ของเซิร์ฟเวอร์ซึ่งเดินเป็น UTC
    */
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ movedAt: '2026-11-30T14:00:00Z' })], // 21:00 ตามเวลาไทย
      ...PERIOD,
    });
    expect(r.rows[0].used).toBe(1);
  });
});

describe('ใช้ปกติ กับ งานแก้ไข', () => {
  it('ส่วนที่ช่างกรอกว่าเป็นงานแก้ ถูกแยกออกมา ที่เหลือคือใช้ปกติ', () => {
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ change: -5, qtyBefore: 10, qtyAfter: 5 })],
      reworkByTicket: { 'JT-CM-00001': { 'ฟิล์ม 3M CRM 60% (250)': 2 } },
      ...PERIOD,
    });

    expect(r.rows[0]).toMatchObject({ used: 5, usedRework: 2, usedNormal: 3 });
  });

  it('ไม่มีใครกรอกงานแก้ไว้ ทุกอย่างเป็นใช้ปกติ', () => {
    // ใบงานเกือบทั้งหมดไม่ใช่งานแก้ — ค่าเริ่มต้นต้องเป็นคำตอบที่ถูก
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ change: -5, qtyBefore: 10, qtyAfter: 5 })],
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ usedRework: 0, usedNormal: 5 });
  });

  it('กรอกงานแก้ไว้มากกว่าที่ตัดจริงในช่วง ถูกตัดลงมาเท่าที่ตัดจริง', () => {
    /*
      ใช้ปกติติดลบคือตัวเลขที่ไม่มีความหมาย และเป็นสิ่งที่ทำให้คนเลิกเชื่อทั้ง
      ใบรายงาน เกิดได้จริงเมื่อใบงานถูกตัดของข้ามเดือน แต่ตัวเลขงานแก้ถูกกรอก
      ไว้ทั้งก้อน
    */
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ change: -2, qtyBefore: 10, qtyAfter: 8 })],
      reworkByTicket: { 'JT-CM-00001': { 'ฟิล์ม 3M CRM 60% (250)': 9 } },
      ...PERIOD,
    });

    expect(r.rows[0]).toMatchObject({ used: 2, usedRework: 2, usedNormal: 0 });
  });

  it('งานแก้ของใบที่ไม่ได้ตัดของในช่วงนี้ ไม่ถูกนับมา', () => {
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ change: -4, qtyBefore: 10, qtyAfter: 6 })],
      reworkByTicket: { 'JT-CM-99999': { 'ฟิล์ม 3M CRM 60% (250)': 3 } },
      ...PERIOD,
    });
    expect(r.rows[0].usedRework).toBe(0);
  });
});

describe('จำนวนคัน', () => {
  it('นับใบงานที่ไม่ซ้ำกัน ไม่ใช่จำนวนครั้งที่ตัดของ', () => {
    // ใบเดียวที่แก้สามรอบ ยังเป็นรถคันเดียว
    const r = buildStockReport({
      products: [film()],
      movements: [
        mv({ documentId: 'JT-A', movedAt: '2026-11-02T03:00:00Z' }),
        mv({ documentId: 'JT-A', movedAt: '2026-11-03T03:00:00Z' }),
        mv({ documentId: 'JT-B', movedAt: '2026-11-04T03:00:00Z' }),
      ],
      ...PERIOD,
    });
    expect(r.rows[0].cars).toBe(2);
  });

  it('การรับเข้ากับการปรับสต็อก ไม่ใช่รถสักคัน', () => {
    const r = buildStockReport({
      products: [film()],
      movements: [
        mv({ kind: 'รับเข้า', change: 5, qtyBefore: 4, qtyAfter: 9, documentId: 'INV-1' }),
        mv({ kind: 'ปรับสต็อก', change: -1, qtyBefore: 9, qtyAfter: 8, documentId: '' }),
      ],
      ...PERIOD,
    });
    expect(r.rows[0].cars).toBe(0);
  });
});

describe('ตารางฟุต และ ให้เบิก', () => {
  it('ฟิล์มที่ขายเป็นม้วน แปลงเป็นตารางฟุตด้วยขนาดท้ายชื่อ', () => {
    // ม้วนละ 250 ตร.ฟ. ตามที่เขียนไว้ท้ายชื่อสินค้า
    const r = buildStockReport({
      products: [film({ qty: 4 })],
      movements: [mv({ change: -1, qtyBefore: 5, qtyAfter: 4 })],
      ...PERIOD,
    });

    expect(r.rows[0].sqft).toMatchObject({ opening: 1250, used: 250, closing: 1000 });
    expect(r.rows[0].subUnit).toBe('ตร.ฟ.');
  });

  it('สินค้าที่ขายเป็นตารางฟุตอยู่แล้ว ตัวเลขเท่ากันทั้งสองหน่วย', () => {
    const r = buildStockReport({
      products: [film({ name: '(ตรฟ.) ฟิล์ม FINNIX UV Guard 60%', qty: 380 })],
      movements: [],
      ...PERIOD,
    });
    expect(r.rows[0].sqft.closing).toBe(380);
  });

  it(`คงเหลือน้อยกว่า ${LOW_SQFT} ตร.ฟ. ติดธงให้เบิก`, () => {
    const r = buildStockReport({
      products: [
        film({ id: 1, name: '(ตรฟ.) ฟิล์ม A', qty: 99 }),
        film({ id: 2, name: '(ตรฟ.) ฟิล์ม B', qty: 100 }),
      ],
      movements: [],
      ...PERIOD,
    });

    expect(r.rows[0].reorder).toBe(true);
    expect(r.rows[1].reorder).toBe(false);
    expect(r.reorderCount).toBe(1);
  });

  it('เกณฑ์ปรับได้ ไม่ได้ฝังตายไว้', () => {
    const r = buildStockReport({
      products: [film({ name: '(ตรฟ.) ฟิล์ม A', qty: 150 })],
      movements: [],
      lowSqft: 200,
      ...PERIOD,
    });
    expect(r.rows[0].reorder).toBe(true);
  });

  it('ยอดรวมบวกเฉพาะตารางฟุต เพราะม้วนกับชิ้นบวกกันไม่ได้', () => {
    const r = buildStockReport({
      products: [
        film({ id: 1, qty: 2 }), // ม้วนละ 250 → 500 ตร.ฟ.
        film({ id: 2, name: '(ตรฟ.) ฟิล์ม B', qty: 300 }),
      ],
      movements: [],
      ...PERIOD,
    });
    expect(r.totals.closingSqft).toBe(800);
  });
});

describe('สินค้าชื่อเดียวกันคนละสาขา', () => {
  it('ไม่เอาการเคลื่อนไหวของอีกสาขามาปน', () => {
    /*
      ฟิล์มม้วนเดียวกันมีอยู่ทุกสาขา และสมุดบัญชีเก็บชื่อสินค้าไม่ใช่รหัส
      การจับคู่ด้วยชื่ออย่างเดียวจะเอาของสาขาอื่นมานับให้
    */
    const r = buildStockReport({
      products: [film({ id: 1, shop: 'cm', qty: 4 }), film({ id: 2, shop: 'lp', qty: 9 })],
      movements: [mv({ shop: 'cm', change: -1, qtyBefore: 5, qtyAfter: 4 })],
      ...PERIOD,
    });

    expect(r.rows[0].product.shop).toBe('cm');
    expect(r.rows[0]).toMatchObject({ used: 1, closing: 4 });
    expect(r.rows[1]).toMatchObject({ used: 0, opening: 9, closing: 9 });
  });
});

describe('ของที่ไม่ได้วัดเป็นตารางฟุต', () => {
  const speaker = (qty: number) => ({
    id: 9,
    name: 'ลำโพงคู่ JBL Stage',
    category: 'เครื่องเสียง',
    shop: 'cm',
    qty,
  });

  it('ไม่เตือนให้เบิก ต่อให้เหลือน้อยกว่าเกณฑ์ฟิล์ม', () => {
    /*
      เจอตอนดูของจริง: ลำโพงหกคู่ติดธง "ให้เบิก" เพราะ 6 < 100 ร้านบอกว่า
      เตือนเฉพาะฟิล์มกรองแสงพอ "เพราะอย่างอื่นไม่ต้องสต๊อกเยอะ" — ของพวกนี้
      สั่งเมื่อมีงานเข้า ธงที่ขึ้นกับเกือบทุกแถวไม่ได้บอกอะไรเลย
    */
    expect(
      buildStockReport({ products: [speaker(1)], movements: [], ...PERIOD }).rows[0].reorder,
    ).toBe(false);
  });

  it('ไม่ถูกเอาไปบวกในยอดรวมตารางฟุต', () => {
    // ลำโพงหกคู่ + ฟิล์ม 300 ตร.ฟ. = 306 ซึ่งไม่ใช่จำนวนของอะไรเลย
    const r = buildStockReport({
      products: [speaker(6), film({ id: 1, name: '(ตรฟ.) ฟิล์ม A', qty: 300 })],
      movements: [],
      ...PERIOD,
    });
    expect(r.totals.closingSqft).toBe(300);
  });

  it('ฟิล์มกันรอยก็ไม่เตือน แม้จะวัดเป็นตารางฟุตเหมือนกัน', () => {
    // รอบก่อนเตือนทุกอย่างที่วัดเป็นตารางฟุต ซึ่งลากฟิล์มกันรอยติดมาด้วย
    const r = buildStockReport({
      products: [film({ name: '(ตรฟ.) TPU A', category: 'ฟิล์มกันรอย', qty: 10 })],
      movements: [],
      ...PERIOD,
    });
    expect(r.rows[0].reorder).toBe(false);
    expect(r.reorderCount).toBe(0);
  });
});

describe('จำนวนคัน แยกใช้ปกติกับงานแก้', () => {
  it('รถที่ใช้ปกติอย่างเดียว นับฝั่งใช้ปกติ', () => {
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ documentId: 'JT-A', change: -2, qtyBefore: 10, qtyAfter: 8 })],
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ carsNormal: 1, carsRework: 0, cars: 1 });
  });

  it('รถที่แก้อย่างเดียว นับฝั่งงานแก้', () => {
    // ตัดไป 2 และกรอกว่าเป็นงานแก้ทั้ง 2 — ไม่มีส่วนที่เป็นงานปกติเลย
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ documentId: 'JT-A', change: -2, qtyBefore: 10, qtyAfter: 8 })],
      reworkByTicket: { 'JT-A': { 'ฟิล์ม 3M CRM 60% (250)': 2 } },
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ carsNormal: 0, carsRework: 1, cars: 1 });
  });

  it('รถที่ทั้งติดของใหม่และต้องแก้ นับทั้งสองฝั่ง', () => {
    /*
      เป็นคำตอบที่ถูกของทั้งสองคำถาม — "กี่คันที่ใช้ฟิล์มตัวนี้ตามปกติ" กับ
      "กี่คันที่ต้องแก้" สองคอลัมน์นี้จึงบวกกันไม่ได้ และเชิงอรรถบอกไว้
    */
    const r = buildStockReport({
      products: [film()],
      movements: [mv({ documentId: 'JT-A', change: -5, qtyBefore: 10, qtyAfter: 5 })],
      reworkByTicket: { 'JT-A': { 'ฟิล์ม 3M CRM 60% (250)': 2 } },
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ carsNormal: 1, carsRework: 1, cars: 1 });
  });

  it('ใบเดียวที่ตัดของหลายครั้ง ยังเป็นรถคันเดียว', () => {
    const r = buildStockReport({
      products: [film()],
      movements: [
        mv({
          documentId: 'JT-A',
          change: -1,
          qtyBefore: 10,
          qtyAfter: 9,
          movedAt: '2026-11-02T03:00:00Z',
        }),
        mv({
          documentId: 'JT-A',
          change: -1,
          qtyBefore: 9,
          qtyAfter: 8,
          movedAt: '2026-11-09T03:00:00Z',
        }),
      ],
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ carsNormal: 1, cars: 1 });
  });

  it('เพดานงานแก้ตัดทีละใบ ไม่ใช่ทีละสินค้า', () => {
    /*
      ใบ A กรอกเกินไว้ 9 แต่ตัดจริง 2 · ใบ B กรอกถูกต้อง 3 จากที่ตัด 4
      ถ้าตัดเพดานตอนรวม ส่วนเกินของ A จะไปกินโควตาของ B แล้วงานแก้รวมจะเพี้ยน
    */
    const r = buildStockReport({
      products: [film()],
      movements: [
        mv({ documentId: 'JT-A', change: -2, qtyBefore: 20, qtyAfter: 18 }),
        mv({
          documentId: 'JT-B',
          change: -4,
          qtyBefore: 18,
          qtyAfter: 14,
          movedAt: '2026-11-12T03:00:00Z',
        }),
      ],
      reworkByTicket: {
        'JT-A': { 'ฟิล์ม 3M CRM 60% (250)': 9 },
        'JT-B': { 'ฟิล์ม 3M CRM 60% (250)': 3 },
      },
      ...PERIOD,
    });

    expect(r.rows[0]).toMatchObject({ used: 6, usedRework: 5, usedNormal: 1 });
    expect(r.rows[0]).toMatchObject({ carsRework: 2, carsNormal: 1 });
  });

  it('เลขที่ใบงานของแต่ละฝั่ง ติดมากับแถว ให้แถวรวมนับคันที่ไม่ซ้ำได้', () => {
    // รถคันเดียวที่ติดฟิล์มสองตัว จะกลายเป็นสองคันถ้าแถวรวมบวกเลขตรง ๆ
    const r = buildStockReport({
      products: [film({ id: 1 }), film({ id: 2, name: 'ฟิล์ม B (250)' })],
      movements: [
        mv({ documentId: 'JT-A', change: -1, qtyBefore: 5, qtyAfter: 4 }),
        mv({
          itemName: 'ฟิล์ม B (250)',
          documentId: 'JT-A',
          change: -1,
          qtyBefore: 5,
          qtyAfter: 4,
        }),
      ],
      ...PERIOD,
    });

    expect(r.rows.map((x) => x.carsNormal)).toEqual([1, 1]);
    expect(new Set(r.rows.flatMap((x) => x.ticketsNormal)).size).toBe(1);
  });

  it('การรับเข้ากับการเบิกใช้ ไม่ใช่รถสักคัน', () => {
    const r = buildStockReport({
      products: [film()],
      movements: [
        mv({ kind: 'รับเข้า', change: 5, qtyBefore: 4, qtyAfter: 9, documentId: 'INV-1' }),
        mv({ kind: 'เบิกใช้', change: -1, qtyBefore: 9, qtyAfter: 8, documentId: 'WD-1' }),
      ],
      ...PERIOD,
    });
    expect(r.rows[0]).toMatchObject({ cars: 0, carsNormal: 0, carsRework: 0 });
  });
});

describe('ชื่อหน่วย', () => {
  it('ฟิล์มม้วน: ตัวเลขหลักเป็นตารางฟุต บรรทัดที่สองเป็นม้วน', () => {
    // เคยสลับกันมาแล้ว — เลขม้วนถูกเขียนกำกับว่า ตร.ฟ. บนหน้าจอจริง
    const r = buildStockReport({ products: [film({ qty: 4 })], movements: [], ...PERIOD });
    expect(r.rows[0].subUnit).toBe('ตร.ฟ.');
    expect(r.rows[0].sellUnit).toBe('ม้วน');
    expect(r.rows[0].sqft.closing).toBe(1000);
    expect(r.rows[0].closing).toBe(4);
  });

  it('ของที่ลงสต็อกเป็นตารางฟุตอยู่แล้ว ไม่มีหน่วยที่สอง', () => {
    const r = buildStockReport({
      products: [film({ name: '(ตรฟ.) ฟิล์ม A', qty: 300 })],
      movements: [],
      ...PERIOD,
    });
    expect(r.rows[0].sellUnit).toBe('');
  });
});
