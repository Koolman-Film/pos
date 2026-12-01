import type { SupabaseClient } from '@supabase/supabase-js';

import { CURRENT_RELEASE, unreadCount } from './releaseNotes';
import {
  activeNotices,
  shopToday,
  unreadNoticeCount,
  urgentUnread,
  type ShopNotice,
} from './shopNotices';

/**
 * สถานะการอ่านข่าวของคนที่ล็อกอินอยู่ (migration 0100).
 *
 * สองเลข ไม่ใช่เลขเดียว — `seen` คือ "อ่านจริงแล้ว" ซึ่งคุมจุดสีบนเมนู ส่วน
 * `dismissed` คือ "กดไว้ก่อนบนแถบแล้ว" ซึ่งคุมแค่แถบ การกดไว้ก่อนตอนลูกค้ายืน
 * รออยู่ ต้องไม่นับเป็นการอ่าน ไม่งั้นข่าวหายไปทั้งหมดโดยที่ยังไม่มีใครอ่าน
 */
export type NoticeState = {
  seen: number;
  dismissed: number;
  /** จำนวนเรื่องที่คนนี้ยังไม่ได้อ่าน — เฉพาะที่เกี่ยวกับสิทธิ์ของตัวเอง. */
  unread: number;
  /** ควรขึ้นแถบแจ้งหลังอัปเดตไหม. */
  showBar: boolean;
  /** ประกาศจากร้านที่มีผลวันนี้ และคนนี้เห็นได้ (0094). */
  notices: ShopNotice[];
  /** ในจำนวนที่ยังไม่ได้อ่าน เป็นประกาศของร้านกี่เรื่อง — แถบใช้เลือกคำพูด. */
  noticeUnread: number;
  /** ประกาศด่วนที่ยังไม่ได้กดรับทราบ — ตัวที่ขึ้นแถบแดง. */
  urgent: ShopNotice[];
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, any, any>;
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * อ่านสถานะ แล้วตอบว่าต้องขึ้นจุดสีและแถบหรือเปล่า.
 *
 * ยังไม่มีแถวในตาราง = ยังไม่เคยอ่านอะไรเลย ซึ่งเป็นคำตอบที่ถูกสำหรับทุกคนใน
 * วันที่ฟีเจอร์นี้ขึ้นระบบ — ไม่มีใครเคยถูกบอกอะไรจริง ๆ
 *
 * อ่านพังก็ไม่เป็นไร คืนค่าว่าอ่านครบแล้ว: ข่าวที่หายไปเงียบ ๆ ดีกว่าแถบที่
 * ค้างอยู่บนทุกหน้าเพราะฐานข้อมูลตอบไม่ได้
 */
export async function loadNoticeState(
  supabase: Db,
  userId: string,
  hasNav: (key: string) => boolean,
): Promise<NoticeState> {
  const { data, error } = await supabase
    .from('user_notice_state')
    .select('seen_release, dismissed_release')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return {
      seen: CURRENT_RELEASE,
      dismissed: CURRENT_RELEASE,
      unread: 0,
      showBar: false,
      notices: [],
      noticeUnread: 0,
      urgent: [],
    };
  }

  const today = shopToday();
  const all = await loadShopNotices(supabase, userId);
  const notices = activeNotices(all, today);

  const seen = Number(data?.seen_release ?? 0);
  const dismissed = Number(data?.dismissed_release ?? 0);
  /*
    ข่าวการเปลี่ยนแปลงกับประกาศของร้าน นับรวมเป็นเลขเดียว.

    คนใช้ไม่ได้แยกสองอย่างนี้ในหัว ทั้งคู่คือ "สิ่งที่ต้องรู้ แต่ยังไม่ใช่งาน
    ที่ต้องทำ" ถ้าแยกเป็นสองจุดสีสองแถบ พนักงานจะมีที่ต้องคอยดูเพิ่มอีกที่
    แล้วจะมีที่หนึ่งที่ไม่มีใครดู (docs/DESIGN-whats-new.md)
  */
  const noticeUnread = unreadNoticeCount(notices, today);
  const unread = unreadCount(hasNav, seen) + noticeUnread;
  return {
    seen,
    dismissed,
    unread,
    /*
      ประกาศที่ยังไม่ได้อ่าน ดันแถบขึ้นมาเองได้ แม้จะกด "ไว้ก่อน" ของรุ่นนี้ไป
      แล้ว — การกดไว้ก่อนเมื่อวาน ไม่ใช่การปฏิเสธประกาศที่เพิ่งติดเช้านี้
    */
    showBar: (unreadCount(hasNav, seen) > 0 && dismissed < CURRENT_RELEASE) || noticeUnread > 0,
    notices,
    noticeUnread,
    urgent: urgentUnread(notices, today),
  };
}

/**
 * ประกาศที่คนนี้เห็นได้ พร้อมว่ากดรับทราบแล้วหรือยัง.
 *
 * การกรองสาขาเป็นงานของ RLS (0094) ไม่ใช่ของคิวรีนี้ — คิวรีที่ลืมกรองจะรั่ว
 * เงียบ ๆ ส่วนนโยบายที่ลืมกรอง จะพังทุกหน้าให้เห็นทันที
 *
 * อ่านพังก็ไม่เป็นไร คืนว่าง: ประกาศที่หายไปเงียบ ๆ ดีกว่าหน้าที่เปิดไม่ขึ้น
 */
export async function loadShopNotices(supabase: Db, userId: string): Promise<ShopNotice[]> {
  const [{ data, error }, reads] = await Promise.all([
    supabase
      .from('shop_notices')
      .select('id, shop_id, title, body, urgent, starts_on, ends_on')
      .order('starts_on', { ascending: false })
      .limit(200),
    supabase.from('user_notice_reads').select('notice_id').eq('user_id', userId),
  ]);
  if (error || !data) return [];

  const read = new Set((reads.data ?? []).map((r: { notice_id: number }) => Number(r.notice_id)));
  /* eslint-disable @typescript-eslint/no-explicit-any */
  return (data as any[]).map((n) => ({
    id: Number(n.id),
    shopId: n.shop_id ?? null,
    title: String(n.title ?? ''),
    body: String(n.body ?? ''),
    urgent: !!n.urgent,
    startsOn: String(n.starts_on ?? ''),
    endsOn: n.ends_on ? String(n.ends_on) : null,
    read: read.has(Number(n.id)),
  }));
  /* eslint-enable @typescript-eslint/no-explicit-any */
}
