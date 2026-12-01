import { Header } from '@/components/layout/Header';
import { MobileNavProvider } from '@/components/layout/MobileNavContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { UrgentNoticeBanner } from '@/components/notices/UrgentNoticeBanner';
import { WhatsNewBar } from '@/components/notices/WhatsNewBar';
import { getSessionContext } from '@/lib/auth/session';
import { loadNoticeState } from '@/lib/notices/load';
import { createClient } from '@/lib/supabase/server';

import { acknowledgeAlertsToday, getAlertSnapshot } from './alerts/actions';
import { acknowledgeNoticeAction, dismissNoticeBar } from './whats-new/actions';

/**
 * The authenticated shell — everything under the `(app)` route group renders
 * inside it. Ports the prototype's signed-in root
 * (reference/v0.4/finnix-film.html:4403-4410).
 *
 * `getSessionContext()` IS the authorization check for this subtree: it
 * verifies the caller against the Supabase auth server and redirects to
 * `/login` for anyone unauthenticated, unregistered or suspended, so no page
 * below here renders without a valid session. It is `cache()`d, so pages may
 * call it again for free. Note this gates *rendering* only — per correction C2,
 * every Server Action must still re-check on its own.
 *
 * SHARED FILE: owned by Task 12, read by all seven Wave 4 module tasks. Module
 * tasks must not edit it.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionContext();
  // The header search, typed away from a list, goes to the first list with
  // a search that this person may open.
  const searchHome = [
    ['list', '/tickets'],
    ['wholesale', '/wholesale'],
    ['customers', '/customers'],
    ['stock', '/stock'],
  ].find(([nav]) => session.hasNav(nav))?.[1];

  /*
    ข่าว "มีอะไรใหม่" อ่านตรงนี้เพราะทั้งจุดสีและแถบอยู่บนทุกหน้า.

    อ่านแถวเดียวจากตารางเล็ก ๆ ที่คีย์ด้วยผู้ใช้ และ `getSessionContext()` ก็
    ถูก cache ไว้แล้ว — ไม่ได้เพิ่มงานให้ทุกหน้าอย่างมีนัยสำคัญ
  */
  const notices = await loadNoticeState(await createClient(), session.userId, session.hasNav);

  return (
    // `app-shell` is the print-isolation hook: the `@media print` block in
    // app/globals.css hides this entire subtree so only the body-portaled
    // `.print-area` reaches the page. Do not remove or rename it.
    <div className="app-shell min-h-screen flex" style={{ background: 'var(--paper)' }}>
      {/* Shares the mobile drawer's open state between the header's hamburger
          and the sidebar, which this Server Component cannot hold itself. */}
      <MobileNavProvider>
        <Sidebar hasNav={session.hasNav} isAdmin={session.roleId === 'admin'} />
        <div className="flex-1 min-w-0 flex flex-col">
          <Header
            name={session.name}
            roleId={session.roleId}
            email={session.email}
            alertsAction={getAlertSnapshot}
            ackAlertsAction={acknowledgeAlertsToday}
            searchHome={searchHome}
            unreadNotices={notices.unread}
          />
          {/*
            เหนือเนื้อหา ใต้หัวข้อ — อ่านได้โดยไม่ต้องหยุดงาน และไม่ต้องกดปิด
            ก่อนถึงจะทำงานต่อได้ ต่างจากหน้าต่างกลางจอที่จะถูกกดปิดโดยไม่อ่าน
          */}
          {/*
            ประกาศด่วนขึ้นเหนือแถบข่าวเสมอ และไม่ฟัง showBar — ร้านตอบ 1 ธ.ค.
            2569 ว่าด่วนควรเด่นกว่าแถบปกติ การกด "ไว้ก่อน" บนข่าวเมื่อวาน ต้อง
            ไม่ปิดประกาศที่เพิ่งติดเช้านี้ (0094)
          */}
          <UrgentNoticeBanner
            notices={notices.urgent}
            acknowledgeAction={acknowledgeNoticeAction}
          />
          {notices.showBar && (
            <WhatsNewBar
              count={notices.unread}
              announcements={notices.noticeUnread}
              dismissAction={dismissNoticeBar}
            />
          )}
          {/*
            ความกว้างของเนื้อหา — 1152px มาจากต้นแบบที่วาดบนจอแล็ปท็อป.

            บนจอร้านจริง (1900px ที่ซูม 75% = พื้นที่ 2500px) คอลัมน์นั้นกินแค่
            ครึ่งเดียว ที่เหลือเป็นขอบว่างสองข้าง ส่วนเนื้อหาก็ยาวลงไปเรื่อย ๆ
            จนต้องเลื่อน (ร้านขอ 8 ต.ค. 2569)

            1800px ไม่ใช่ "ไม่จำกัด": การ์ดอย่าง ลูกหนี้/เจ้าหนี้ วางชื่อไว้ซ้าย
            ยอดเงินไว้ขวา พอกว้างเกินนั้นสองอย่างก็ห่างกันจนสายตาต้องวิ่งตาม
            หน้าใบงานไม่โดนผลนี้ เพราะมันหนีบตัวเองไว้ที่ max-w-2xl อยู่แล้ว
          */}
          <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1800px] w-full mx-auto">{children}</main>
        </div>
      </MobileNavProvider>
    </div>
  );
}
