import { describe, it, expect } from 'vitest';

import {
  allocatePayments,
  orderReceipts,
  sumReceipts,
  ticketReceipts,
  type ReceiptOrder,
  type ReceiptTicket,
} from '@/components/dashboard/cashSales';

/**
 * ยอดขายบนแดชบอร์ด = เงินที่รับแล้ว. The figure the shop compares with the money
 * in its accounts, so what counts, on which day, and how it splits are pinned.
 */

const job = (over: Partial<ReceiptTicket> = {}): ReceiptTicket => ({
  id: 'JT-CM-00214',
  shop: 'cm',
  held: false,
  items: [
    { category: 'ฟิล์มกรองแสง', soldPrice: 6000 },
    { category: 'เครื่องเสียง', soldPrice: 4000 },
  ],
  payments: [],
  ...over,
});

const po = (over: Partial<ReceiptOrder> = {}): ReceiptOrder => ({
  id: 'WS-NT-0001',
  shop: 'north',
  items: [
    { name: 'ฟิล์ม 3M', qty: 10, requestedPrice: 1500 },
    { name: 'ลำโพง JBL', qty: 1, requestedPrice: 5000 },
  ],
  payments: [],
  ...over,
});

const categoryOf = (name: string) =>
  ({ 'ฟิล์ม 3M': 'ฟิล์มกรองแสง', 'ลำโพง JBL': 'เครื่องเสียง' })[name] ?? '';

describe('ticketReceipts', () => {
  it('counts only what has been paid, on the day it was paid', () => {
    const lines = ticketReceipts([job({ payments: [{ amount: 5000, on: '2026-09-10' }] })], []);
    expect(sumReceipts(lines)).toBe(5000);
    expect(new Set(lines.map((l) => l.on))).toEqual(new Set(['2026-09-10']));
  });

  it('counts nothing for a job nobody has paid for yet', () => {
    expect(ticketReceipts([job()], [])).toEqual([]);
  });

  it('ตัดเงินที่รับมาเป็นรายการจริง ไล่ตามลำดับในใบ', () => {
    // 5,000 ซื้อฟิล์มได้ 5,000 ไม่ใช่ซื้อฟิล์ม 3,000 กับเครื่องเสียง 2,000 —
    // ลูกค้ายังไม่ได้จ่ายค่าเครื่องเสียงสักบาท
    const lines = ticketReceipts([job({ payments: [{ amount: 5000, on: '2026-09-10' }] })], []);
    expect(lines.map((l) => [l.category, l.amount])).toEqual([['ฟิล์มกรองแสง', 5000]]);
  });

  it('จ่ายครบทั้งใบ ทุกชนิดสินค้าได้ราคาของตัวเองเป๊ะ', () => {
    const lines = ticketReceipts([job({ payments: [{ amount: 10000, on: '2026-09-10' }] })], []);
    expect(lines.map((l) => [l.category, l.amount])).toEqual([
      ['ฟิล์มกรองแสง', 6000],
      ['เครื่องเสียง', 4000],
    ]);
  });

  it('งวดถัดไปตัดรายการถัดไป ไม่ใช่เริ่มนับหนึ่งใหม่', () => {
    // ถ้าแต่ละงวดตัดจากรายการแรกเสมอ ฟิล์มจะถูกรายงานว่าขายสองรอบ
    const lines = ticketReceipts(
      [
        job({
          payments: [
            { amount: 6000, on: '2026-09-10' },
            { amount: 4000, on: '2026-09-18' },
          ],
        }),
      ],
      [],
    );
    expect(lines.map((l) => [l.on, l.category, l.amount])).toEqual([
      ['2026-09-10', 'ฟิล์มกรองแสง', 6000],
      ['2026-09-18', 'เครื่องเสียง', 4000],
    ]);
  });

  it('งวดที่คร่อมสองรายการ ตัดรายการแรกให้จบก่อน แล้วเหลือเศษรายการเดียว', () => {
    const lines = ticketReceipts([job({ payments: [{ amount: 7500, on: '2026-09-10' }] })], []);
    expect(lines.map((l) => [l.category, l.amount])).toEqual([
      ['ฟิล์มกรองแสง', 6000],
      ['เครื่องเสียง', 1500],
    ]);
  });

  it('ลำดับการจ่ายคือลำดับที่เงินเข้า ไม่ใช่ลำดับแถวในฐานข้อมูล', () => {
    const lines = ticketReceipts(
      [
        job({
          payments: [
            { amount: 4000, on: '2026-09-18' },
            { amount: 6000, on: '2026-09-10' },
          ],
        }),
      ],
      [],
    );
    expect(lines.map((l) => [l.on, l.category, l.amount])).toEqual([
      ['2026-09-10', 'ฟิล์มกรองแสง', 6000],
      ['2026-09-18', 'เครื่องเสียง', 4000],
    ]);
  });

  it('จ่ายเกินยอดในใบ ส่วนที่เกินไม่ไปพองรายการสุดท้าย', () => {
    // เงินที่เกินไม่ได้ซื้ออะไรในใบนี้ ต้องเห็นได้ว่าเกิน ไม่ใช่ซ่อนไว้ในฟิล์ม
    const lines = ticketReceipts([job({ payments: [{ amount: 12000, on: '2026-09-10' }] })], []);
    expect(lines.map((l) => [l.category, l.amount])).toEqual([
      ['ฟิล์มกรองแสง', 6000],
      ['เครื่องเสียง', 4000],
      ['รับเกินยอดในใบ', 2000],
    ]);
    expect(sumReceipts(lines)).toBe(12000);
  });

  it('คืนเงิน ถอยคืนรายการที่เพิ่งตัดไป ไม่ใช่เฉือนทุกรายการ', () => {
    const lines = ticketReceipts(
      [
        job({
          payments: [
            { amount: 10000, on: '2026-09-10' },
            { amount: -4000, on: '2026-09-12' },
          ],
        }),
      ],
      [],
    );
    expect(lines.filter((l) => l.on === '2026-09-12').map((l) => [l.category, l.amount])).toEqual([
      ['เครื่องเสียง', -4000],
    ]);
    expect(sumReceipts(lines)).toBe(6000);
  });

  it('ค่าประกันเป็นใบเสร็จของตัวเอง ไม่ได้แบ่งมาจากเงินของใบงาน', () => {
    const lines = ticketReceipts(
      [
        job({
          items: [{ category: 'ฟิล์มกันรอย', soldPrice: 7500 }],
          payments: [{ amount: 7500, on: '2026-09-10' }],
        }),
      ],
      [{ ticketId: 'JT-CM-00214', shop: 'cm', on: '2026-09-10', amount: 2500 }],
    );
    expect(lines.map((l) => [l.category, l.amount])).toEqual([
      ['ฟิล์มกันรอย', 7500],
      ['ประกัน', 2500],
    ]);
  });

  it('marks money taken for another Finnix shop', () => {
    const lines = ticketReceipts(
      [job({ held: true, payments: [{ amount: 1000, on: '2026-09-10' }] })],
      [],
    );
    expect(lines.every((l) => l.held)).toBe(true);
  });

  it('keeps a payment on a job with no priced lines, under ไม่ระบุชนิด', () => {
    const lines = ticketReceipts(
      [job({ items: [], payments: [{ amount: 800, on: '2026-09-10' }] })],
      [],
    );
    expect(lines).toEqual([expect.objectContaining({ category: 'ไม่ระบุชนิด', amount: 800 })]);
  });
});

describe('orderReceipts', () => {
  it('counts a PO payment only once the money is received, on the day it cleared', () => {
    const lines = orderReceipts(
      [
        po({
          payments: [
            { amount: 10000, status: 'รับเงินแล้ว', paidAt: '2026-08-30', clearedAt: '2026-09-05' },
            { amount: 5000, status: 'แจ้งชำระ', paidAt: '2026-09-06' },
            { amount: 3000, status: 'เช็คเด้ง', paidAt: '2026-09-07' },
          ],
        }),
      ],
      categoryOf,
    );
    expect(sumReceipts(lines)).toBe(10000);
    expect(new Set(lines.map((l) => l.on))).toEqual(new Set(['2026-09-05']));
  });

  it('counts a payment from before cheque tracking on its paid date', () => {
    const lines = orderReceipts(
      [po({ payments: [{ amount: 2000, paidAt: '2026-09-01' }] })],
      categoryOf,
    );
    expect(sumReceipts(lines)).toBe(2000);
    expect(lines[0].on).toBe('2026-09-01');
  });

  it('ตัด PO เป็นรายการจริงตามชนิดสินค้าในทะเบียนสต็อก', () => {
    const lines = orderReceipts(
      [po({ payments: [{ amount: 20000, status: 'รับเงินแล้ว', paidAt: '2026-09-05' }] })],
      categoryOf,
    );
    expect(lines.map((l) => [l.category, l.amount])).toEqual([
      ['ฟิล์มกรองแสง', 15000],
      ['เครื่องเสียง', 5000],
    ]);
    expect(lines.every((l) => l.channel === 'ขายส่ง')).toBe(true);
  });

  it('เช็คที่ยังไม่เคลียร์ ไม่กินรายการและไม่ดันงวดถัดไป', () => {
    // ถ้าเช็คที่ยังไม่เข้ามากินโควตาฟิล์มไว้ก่อน เงินสดที่เข้าจริงจะไปโผล่
    // เป็นเครื่องเสียงที่ลูกค้ายังไม่ได้จ่าย
    const lines = orderReceipts(
      [
        po({
          payments: [
            { amount: 15000, status: 'แจ้งชำระ', paidAt: '2026-09-01' },
            { amount: 5000, status: 'รับเงินแล้ว', paidAt: '2026-09-05' },
          ],
        }),
      ],
      categoryOf,
    );
    expect(lines.map((l) => [l.category, l.amount])).toEqual([['ฟิล์มกรองแสง', 5000]]);
  });
});

describe('allocatePayments', () => {
  const parts = [
    { category: 'ก', held: false, weight: 33.33 },
    { category: 'ข', held: false, weight: 33.33 },
    { category: 'ค', held: false, weight: 33.34 },
  ];

  it('ยอดที่ตัดได้ รวมกลับได้เท่ากับเงินที่รับมา ถึงสตางค์', () => {
    const [{ shares }] = allocatePayments(parts, [{ on: '2026-09-10', amount: 100 }]);
    expect(shares.map((s) => s.amount)).toEqual([33.33, 33.33, 33.34]);
    expect(sumReceipts(shares)).toBe(100);
  });

  it('เศษสตางค์ของรายการไม่หล่นหาย เมื่อเงินมาไม่ครบ', () => {
    const [{ shares }] = allocatePayments(parts, [{ on: '2026-09-10', amount: 50 }]);
    expect(shares.map((s) => [s.category, s.amount])).toEqual([
      ['ก', 33.33],
      ['ข', 16.67],
    ]);
    expect(sumReceipts(shares)).toBe(50);
  });

  it('เงินของสาขากับเงินที่รับแทน ไม่รวมกัน แม้เป็นชนิดสินค้าเดียวกัน', () => {
    // ฟิล์มกรองแสง ที่สาขาขายเอง กับที่รับแทนสาขาอื่น เป็นคนละยอด (0068)
    const [{ shares }] = allocatePayments(
      [
        { category: 'ฟิล์มกรองแสง', held: false, weight: 600 },
        { category: 'ฟิล์มกรองแสง', held: true, weight: 400 },
      ],
      [{ on: '2026-09-10', amount: 1000 }],
    );
    expect(shares).toEqual([
      { category: 'ฟิล์มกรองแสง', held: false, amount: 600 },
      { category: 'ฟิล์มกรองแสง', held: true, amount: 400 },
    ]);
  });

  it('ใบที่ไม่มีรายการที่มีราคาเลย เงินทั้งก้อนเป็นไม่ระบุชนิด', () => {
    // ไม่รู้ว่าซื้ออะไร ต่างจากจ่ายเกิน ซึ่งรู้ว่าเกินจากอะไร
    const [{ shares }] = allocatePayments([], [{ on: '2026-09-10', amount: 800 }]);
    expect(shares).toEqual([{ category: 'ไม่ระบุชนิด', held: false, amount: 800 }]);
  });

  it('จ่ายเกินยอดในใบ แยกเป็นบรรทัดของตัวเอง ไม่ปนกับไม่ระบุชนิด', () => {
    const [{ shares }] = allocatePayments(
      [{ category: 'ฟิล์มกรองแสง', held: false, weight: 6000 }],
      [{ on: '2026-09-10', amount: 6400 }],
    );
    expect(shares).toEqual([
      { category: 'ฟิล์มกรองแสง', held: false, amount: 6000 },
      { category: 'รับเกินยอดในใบ', held: false, amount: 400 },
    ]);
  });

  it('รายการเดิมสองแถวในใบ รวมเป็นยอดเดียวหลังตัด', () => {
    const [{ shares }] = allocatePayments(
      [
        { category: 'ฟิล์มกรองแสง', held: false, weight: 2000 },
        { category: 'เครื่องเสียง', held: false, weight: 1000 },
        { category: 'ฟิล์มกรองแสง', held: false, weight: 500 },
      ],
      [{ on: '2026-09-10', amount: 3500 }],
    );
    expect(shares).toEqual([
      { category: 'ฟิล์มกรองแสง', held: false, amount: 2500 },
      { category: 'เครื่องเสียง', held: false, amount: 1000 },
    ]);
  });
});

/**
 * ใบงานเดียว มีทั้งของสาขาและของที่รับแทน (ร้านแจ้ง 25 ก.ย. 2569, migration 0068).
 *
 * One car carries the branch's own film and another branch's wrap, and the
 * customer pays once for both. The flag used to sit on the whole job, so the
 * shop had to call it all its own — overstating the takings — or all held,
 * losing the part it really earned.
 */
describe('ticketReceipts — ใบงานที่เงินไม่ได้เป็นของสาขาทั้งใบ', () => {
  const mixed = job({
    items: [
      { category: 'ฟิล์มกรองแสง', soldPrice: 6000, held: false },
      { category: 'ฟิล์มกันรอย', soldPrice: 4000, held: true },
    ],
    payments: [{ amount: 10000, on: '2026-09-25' }],
  });

  it('จ่ายครบทั้งใบ แยกออกได้ว่าส่วนไหนเป็นของสาขา ส่วนไหนรับแทน', () => {
    const lines = ticketReceipts([mixed], []);
    expect(lines).toEqual([
      {
        sourceId: 'JT-CM-00214',
        shop: 'cm',
        on: '2026-09-25',
        channel: 'ปลีก',
        category: 'ฟิล์มกรองแสง',
        held: false,
        amount: 6000,
      },
      {
        sourceId: 'JT-CM-00214',
        shop: 'cm',
        on: '2026-09-25',
        channel: 'ปลีก',
        category: 'ฟิล์มกันรอย',
        held: true,
        amount: 4000,
      },
    ]);
    // ยอดขายของสาขา counts only its own share; the whole payment is still there.
    expect(sumReceipts(lines.filter((l) => !l.held))).toBe(6000);
    expect(sumReceipts(lines)).toBe(10000);
  });

  it('มัดจำซื้อรายการแรกให้จบก่อน ไม่ใช่ซื้อทุกรายการอย่างละนิด', () => {
    // 5,000 ตัดฟิล์มกรองแสงของสาขา (6,000) ได้ยังไม่หมด ยังไม่ถึงคิวงานที่รับแทน
    const lines = ticketReceipts(
      [job({ ...mixed, payments: [{ amount: 5000, on: '2026-09-25' }] })],
      [],
    );
    expect(sumReceipts(lines.filter((l) => !l.held))).toBe(5000);
    expect(lines.filter((l) => l.held)).toEqual([]);
  });

  it('ประกันเป็นของสาขาที่ขาย แม้รายการอื่นในใบงานจะรับแทน', () => {
    const lines = ticketReceipts(
      [
        job({
          items: [{ category: 'ฟิล์มกันรอย', soldPrice: 4000, held: true }],
          payments: [{ amount: 4000, on: '2026-09-25' }],
        }),
      ],
      [{ ticketId: 'JT-CM-00214', shop: 'cm', on: '2026-09-25', amount: 1000 }],
    );
    expect(lines.find((l) => l.category === 'ประกัน')).toMatchObject({ held: false, amount: 1000 });
    // ค่างานทั้ง 4,000 เป็นของสาขาที่รับแทน ส่วนค่าประกัน 1,000 เป็นอีกก้อน (0071)
    expect(sumReceipts(lines.filter((l) => l.held))).toBe(4000);
  });

  it('ใบงานที่ไม่ได้บอกทีละรายการ ยังใช้คำตอบของทั้งใบเหมือนเดิม', () => {
    // A caller from before 0068 sends no per-line flag; the job's own answer
    // still decides, so nothing recorded earlier changes meaning.
    const lines = ticketReceipts(
      [job({ held: true, payments: [{ amount: 10000, on: '2026-09-25' }] })],
      [],
    );
    expect(lines.every((l) => l.held)).toBe(true);
  });
});

/**
 * ค่าประกันเข้ายอดขายตามวันที่รับเงินของมันเอง (migration 0071).
 *
 * A policy is usually bought after the job was delivered, paid in full and
 * locked, so its money never goes through the ticket. It used to be folded
 * into the ticket's split as a weight, which reported premium sales nobody had
 * paid for and understated the film in the same breath.
 */
describe('ticketReceipts — ค่าประกัน', () => {
  const film = job({
    items: [{ category: 'ฟิล์มกันรอย', soldPrice: 4000 }],
    payments: [{ amount: 4000, on: '2026-09-24' }],
  });
  const premium = {
    ticketId: 'JT-CM-00214',
    shop: 'cm',
    on: '2026-10-20',
    amount: 6000,
  };

  it('นับค่าประกันเป็นใบเสร็จของตัวเอง ในวันที่รับเงิน', () => {
    const lines = ticketReceipts([film], [premium]);
    // The film's money stays the film's — not diluted by a premium paid a
    // month later.
    expect(lines.find((l) => l.category === 'ฟิล์มกันรอย')).toMatchObject({
      amount: 4000,
      on: '2026-09-24',
    });
    expect(lines.find((l) => l.category === 'ประกัน')).toMatchObject({
      amount: 6000,
      on: '2026-10-20',
      held: false,
    });
    expect(sumReceipts(lines)).toBe(10000);
  });

  it('ยังไม่รับเงินค่าประกัน ก็ยังไม่เข้ายอดขาย', () => {
    // The sale is real and โมดูลรายได้ counts it on its own date; this card
    // counts cash, and no cash has arrived.
    const lines = ticketReceipts([film], []);
    expect(lines.every((l) => l.category !== 'ประกัน')).toBe(true);
  });

  it('ค่าประกันเป็นของสาขาที่ขาย แม้งานในใบจะเป็นของ Finnix', () => {
    const lines = ticketReceipts(
      [job({ items: [{ category: 'ฟิล์มกันรอย', soldPrice: 4000, held: true }], payments: [] })],
      [premium],
    );
    expect(lines.find((l) => l.category === 'ประกัน')?.held).toBe(false);
  });

  it('ใบงานที่ปิดและชำระครบไปแล้ว ยังรับค่าประกันทีหลังได้', () => {
    // The whole reason the premium has a payment of its own: nothing here
    // touches the ticket, which may be locked.
    const lines = ticketReceipts([job({ payments: [] })], [premium]);
    expect(sumReceipts(lines)).toBe(6000);
  });
});
