import { WhatsNewView } from '@/components/notices/WhatsNewView';
import { getSessionContext } from '@/lib/auth/session';
import { loadNoticeState, loadShopNotices } from '@/lib/notices/load';
import { visibleReleases } from '@/lib/notices/releaseNotes';
import { activeNotices, expiredNotices, shopToday } from '@/lib/notices/shopNotices';
import { createClient } from '@/lib/supabase/server';

import {
  acknowledgeNoticeAction,
  deleteNoticeAction,
  markNoticesSeen,
  saveNoticeAction,
} from './actions';

/**
 * หน้า "มีอะไรใหม่" (docs/DESIGN-whats-new.md).
 *
 * ไม่มีคีย์สิทธิ์รายเมนูของตัวเอง และไม่อยู่ในแถบเมนูซ้าย — ทุกคนที่ล็อกอินได้
 * ต้องอ่านข่าวที่เกี่ยวกับงานตัวเองได้ การกรองเกิดที่ตัวข่าวทีละเรื่อง ไม่ใช่
 * ที่ประตูหน้า `getSessionContext()` คือด่านตรวจสิทธิ์ของหน้านี้ตามปกติ
 *
 * แสดง "ทั้งหมด" ไม่ใช่ "เฉพาะที่ยังไม่ได้อ่าน" — คนที่กดไว้ก่อนไปเมื่อวาน
 * แล้วพรุ่งนี้นึกขึ้นได้ ต้องหาเจอ ส่วนจำนวนที่ยังไม่ได้อ่านส่งไปให้หน้าจอไว้
 * ตัดสินว่าต้องบันทึกว่าอ่านแล้วหรือเปล่าเท่านั้น
 */
export default async function WhatsNewPage() {
  const session = await getSessionContext();
  const supabase = await createClient();
  const state = await loadNoticeState(supabase, session.userId, session.hasNav);

  /*
    อ่านประกาศใหม่อีกรอบที่นี่ ไม่ใช้ของที่ layout โหลดไว้.

    `loadNoticeState` คืนเฉพาะใบที่มีผลวันนี้ ซึ่งถูกสำหรับแถบ แต่แอดมินต้อง
    เห็นใบที่หมดอายุแล้วด้วย เพื่อแก้วันหรือลบทิ้ง — ใบที่มองไม่เห็นคือใบที่
    แก้ไม่ได้
  */
  const today = shopToday();
  const isAdmin = session.roleId === 'admin';
  const all = await loadShopNotices(supabase, session.userId);
  const shops = isAdmin ? await loadShopOptions(supabase) : [];

  return (
    <WhatsNewView
      releases={visibleReleases(session.hasNav)}
      unread={state.unread}
      markSeenAction={markNoticesSeen}
      notices={activeNotices(all, today)}
      expiredNotices={isAdmin ? expiredNotices(all, today) : []}
      shops={shops}
      today={today}
      isAdmin={isAdmin}
      saveNoticeAction={saveNoticeAction}
      deleteNoticeAction={deleteNoticeAction}
      acknowledgeNoticeAction={acknowledgeNoticeAction}
    />
  );
}

/** สาขาที่แอดมินเจาะจงประกาศถึงได้ — RLS คัดให้แล้วว่าเห็นสาขาไหนบ้าง. */
async function loadShopOptions(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<{ id: string; name: string }[]> {
  const { data } = await supabase.from('shops').select('id, name').order('sort_order');
  return (data ?? []).map((s) => ({ id: s.id, name: s.name }));
}
