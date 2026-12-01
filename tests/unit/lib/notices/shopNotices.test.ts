import { describe, it, expect } from 'vitest';

import {
  activeNotices,
  expiredNotices,
  unreadNoticeCount,
  urgentUnread,
  type ShopNotice,
} from '@/lib/notices/shopNotices';

/**
 * ช่วงวันของประกาศ (0094).
 *
 * วันหมดอายุคือสิ่งที่ทำให้ประกาศของร้านต่างจากข่าวการเปลี่ยนแปลง — ประกาศเก่า
 * ที่ค้างอยู่บนจอ คือเหตุผลที่คนเลิกอ่านประกาศ
 */
const n = (over: Partial<ShopNotice> = {}): ShopNotice => ({
  id: 1,
  shopId: null,
  title: 'ประกาศ',
  body: '',
  urgent: false,
  startsOn: '2026-12-01',
  endsOn: null,
  read: false,
  ...over,
});

describe('activeNotices', () => {
  it('นับวันหมดอายุรวมวันนั้นด้วย', () => {
    // ประกาศ "ถึง 1 ธ.ค." ต้องยังอยู่ตลอดวันที่ 1 ไม่ใช่หายตั้งแต่เที่ยงคืน
    const x = n({ endsOn: '2026-12-01' });
    expect(activeNotices([x], '2026-12-01')).toHaveLength(1);
    expect(activeNotices([x], '2026-12-02')).toHaveLength(0);
  });

  it('ยังไม่ถึงวันเริ่ม = ยังไม่แสดง', () => {
    expect(activeNotices([n({ startsOn: '2026-12-05' })], '2026-12-01')).toHaveLength(0);
  });

  it('ไม่มีวันหมดอายุ = อยู่ตลอด', () => {
    expect(activeNotices([n()], '2030-01-01')).toHaveLength(1);
  });

  it('ด่วนขึ้นก่อน แล้วค่อยเรียงตามวันเริ่มล่าสุด', () => {
    const rows = [
      n({ id: 1, startsOn: '2026-11-01' }),
      n({ id: 2, startsOn: '2026-12-01' }),
      n({ id: 3, startsOn: '2026-10-01', urgent: true }),
    ];
    expect(activeNotices(rows, '2026-12-01').map((x) => x.id)).toEqual([3, 2, 1]);
  });
});

describe('expiredNotices', () => {
  it('คืนทั้งที่หมดอายุแล้วและที่ยังไม่ถึงวันเริ่ม', () => {
    // ทั้งสองแบบคือ "แอดมินต้องเห็นเพื่อแก้วัน" เหมือนกัน
    const rows = [
      n({ id: 1, endsOn: '2026-11-30' }),
      n({ id: 2, startsOn: '2027-01-01' }),
      n({ id: 3 }),
    ];
    expect(
      expiredNotices(rows, '2026-12-01')
        .map((x) => x.id)
        .sort(),
    ).toEqual([1, 2]);
  });
});

describe('การนับที่ไปขึ้นแถบ', () => {
  it('นับเฉพาะใบที่มีผลและยังไม่ได้อ่าน', () => {
    const rows = [n({ id: 1 }), n({ id: 2, read: true }), n({ id: 3, endsOn: '2026-11-01' })];
    expect(unreadNoticeCount(rows, '2026-12-01')).toBe(1);
  });

  it('แถบแดงได้เฉพาะใบด่วนที่ยังไม่รับทราบ', () => {
    // ถ้าทุกอย่างด่วน ก็ไม่มีอะไรด่วน
    const rows = [n({ id: 1, urgent: true }), n({ id: 2, urgent: true, read: true }), n({ id: 3 })];
    expect(urgentUnread(rows, '2026-12-01').map((x) => x.id)).toEqual([1]);
  });
});
