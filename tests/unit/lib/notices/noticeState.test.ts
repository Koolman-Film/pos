import { describe, it, expect } from 'vitest';

import { loadNoticeState } from '@/lib/notices/load';
import { CURRENT_RELEASE } from '@/lib/notices/releaseNotes';

/**
 * จุดสีกับแถบ ถูกคุมด้วยเลขคนละตัว (migration 0090).
 *
 * `seen` = อ่านจริงแล้ว คุมจุดสี · `dismissed` = กดไว้ก่อนแล้ว คุมแค่แถบ
 *
 * ถ้าใช้เลขเดียว การกด "ไว้ก่อน" ตอนลูกค้ายืนรออยู่ จะนับเป็น "อ่านแล้ว" แล้ว
 * ข่าวก็หายไปทั้งหมดโดยที่ยังไม่มีใครอ่าน ซึ่งเป็นสิ่งที่ฟีเจอร์นี้มีไว้กันพอดี
 */
type Row = { seen_release: number; dismissed_release: number } | null;

type NoticeRow = {
  id: number;
  shop_id: string | null;
  title: string;
  body: string;
  urgent: boolean;
  starts_on: string;
  ends_on: string | null;
};

/**
 * พอแค่ที่ `loadNoticeState` เรียกจริง สามตาราง.
 *
 *   user_notice_state  select → eq → maybeSingle
 *   shop_notices       select → order → limit        (0094)
 *   user_notice_reads  select → eq                   (0094)
 */
const db = (
  data: Row,
  error: { message: string } | null = null,
  notices: NoticeRow[] = [],
  reads: number[] = [],
) =>
  ({
    from: (table: string) => {
      if (table === 'shop_notices') {
        return {
          select: () => ({
            order: () => ({ limit: async () => ({ data: notices, error: null }) }),
          }),
        };
      }
      if (table === 'user_notice_reads') {
        return {
          select: () => ({
            eq: async () => ({ data: reads.map((id) => ({ notice_id: id })), error: null }),
          }),
        };
      }
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error }) }) }) };
    },
  }) as never;

/** ประกาศหนึ่งใบ ค่าตั้งต้นคือใบที่มีผลตลอดไป. */
const notice = (over: Partial<NoticeRow> = {}): NoticeRow => ({
  id: 1,
  shop_id: null,
  title: 'ปิดปรับปรุงระบบ',
  body: '',
  urgent: false,
  starts_on: '2000-01-01',
  ends_on: null,
  ...over,
});

const all = () => true;

describe('สถานะการอ่านข่าว', () => {
  it('ยังไม่เคยมีแถว = ยังไม่เคยอ่านอะไรเลย', async () => {
    // คำตอบที่ถูกสำหรับทุกคนในวันที่ฟีเจอร์นี้ขึ้นระบบ — ไม่มีใครเคยถูกบอกอะไร
    const s = await loadNoticeState(db(null), 'u1', all);
    expect(s.seen).toBe(0);
    expect(s.unread).toBeGreaterThan(0);
    expect(s.showBar).toBe(true);
  });

  it('อ่านครบแล้ว = ไม่มีทั้งจุดสีและแถบ', async () => {
    const s = await loadNoticeState(
      db({ seen_release: CURRENT_RELEASE, dismissed_release: CURRENT_RELEASE }),
      'u1',
      all,
    );
    expect(s.unread).toBe(0);
    expect(s.showBar).toBe(false);
  });

  it('กดไว้ก่อนแล้ว แถบหาย แต่ข่าวยังค้างรออ่านอยู่', async () => {
    const s = await loadNoticeState(
      db({ seen_release: 0, dismissed_release: CURRENT_RELEASE }),
      'u1',
      all,
    );
    expect(s.showBar).toBe(false);
    expect(s.unread).toBeGreaterThan(0);
  });

  it('เคยอ่านรุ่นเก่า แล้วมีรุ่นใหม่ แถบกลับมา', async () => {
    const s = await loadNoticeState(
      db({ seen_release: CURRENT_RELEASE - 1, dismissed_release: CURRENT_RELEASE - 1 }),
      'u1',
      all,
    );
    expect(s.showBar).toBe(true);
  });

  it('คนที่เข้าไม่ได้สักเมนู ยังเห็นเรื่องที่เป็นของทุกคน แต่ไม่เห็นของโมดูล', async () => {
    /*
      ข่าวอย่าง "ชี้เมาส์ที่ไฟล์แนบแล้วเห็นไฟล์" ไม่ได้เป็นของโมดูลไหน ทุกคน
      จึงเห็น ส่วนเรื่องคอลัมน์เช็คในรายงานขายส่ง ต้องไม่ตามมาด้วย
    */
    const none = await loadNoticeState(db(null), 'u1', () => false);
    const every = await loadNoticeState(db(null), 'u1', all);
    expect(none.unread).toBeGreaterThan(0);
    expect(none.unread).toBeLessThan(every.unread);
    expect(none.showBar).toBe(true);
  });

  it('อ่านฐานข้อมูลไม่ได้ ก็เงียบไว้ ไม่ใช่ขึ้นแถบค้างทุกหน้า', async () => {
    // ข่าวที่พลาดไปหนึ่งรอบ ดีกว่าแถบที่ลบไม่ออกเพราะเขียนสถานะกลับไม่ได้
    const s = await loadNoticeState(db(null, { message: 'boom' }), 'u1', all);
    expect(s.unread).toBe(0);
    expect(s.showBar).toBe(false);
  });
});

/**
 * ประกาศจากร้าน (0094) — คนละแหล่งกับข่าว แต่ผิวหน้าเดียวกัน.
 *
 * ร้านตอบ 1 ธ.ค. 2569: แอดมินเป็นคนประกาศ และประกาศด่วนต้องเด่นกว่าแถบปกติ
 */
describe('ประกาศจากร้าน', () => {
  const read = { seen_release: CURRENT_RELEASE, dismissed_release: CURRENT_RELEASE };

  it('นับรวมกับข่าว เป็นเลขเดียวที่คนใช้เห็น', async () => {
    const s = await loadNoticeState(db(read, null, [notice()]), 'u1', all);
    expect(s.unread).toBe(1);
    expect(s.noticeUnread).toBe(1);
    expect(s.showBar).toBe(true);
  });

  it('ประกาศที่ยังไม่ได้อ่าน ดันแถบขึ้นมา แม้จะกดไว้ก่อนของรุ่นนี้ไปแล้ว', async () => {
    // การกด "ไว้ก่อน" เมื่อวาน ไม่ใช่การปฏิเสธประกาศที่เพิ่งติดเช้านี้
    const s = await loadNoticeState(db(read, null, [notice()]), 'u1', all);
    expect(s.showBar).toBe(true);
  });

  it('กดรับทราบแล้ว ไม่นับอีก', async () => {
    const s = await loadNoticeState(db(read, null, [notice({ id: 7 })], [7]), 'u1', all);
    expect(s.noticeUnread).toBe(0);
    expect(s.showBar).toBe(false);
  });

  it('ประกาศที่หมดอายุแล้ว ไม่ขึ้นที่ไหนเลย', async () => {
    // ประกาศเก่าที่ค้างอยู่บนจอ คือเหตุผลที่คนเลิกอ่านประกาศ
    const s = await loadNoticeState(db(read, null, [notice({ ends_on: '2000-01-02' })]), 'u1', all);
    expect(s.notices).toHaveLength(0);
    expect(s.showBar).toBe(false);
  });

  it('ประกาศด่วนที่ยังไม่รับทราบ ไปอยู่ในแถบแดง ไม่ใช่แถบข่าว', async () => {
    const s = await loadNoticeState(
      db(read, null, [notice({ id: 2, urgent: true }), notice({ id: 3 })]),
      'u1',
      all,
    );
    expect(s.urgent.map((n) => n.id)).toEqual([2]);
  });

  it('อ่านสถานะพัง = ไม่มีประกาศ ไม่ใช่หน้าพัง', async () => {
    const s = await loadNoticeState(db(null, { message: 'boom' }), 'u1', all);
    expect(s.notices).toEqual([]);
    expect(s.urgent).toEqual([]);
    expect(s.noticeUnread).toBe(0);
  });
});
