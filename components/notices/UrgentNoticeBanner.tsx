'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { fmtThaiDate } from '@/lib/domain/format';
import type { ShopNotice } from '@/lib/notices/shopNotices';

/**
 * ประกาศด่วนจากร้าน — แถบแดงบนทุกหน้า จนกว่าจะกดรับทราบ (0094).
 *
 * ━━ ทำไมดังกว่าแถบ "มีอะไรใหม่" ━━
 *
 * ร้านตอบชัดเมื่อ 1 ธ.ค. 2569 ว่าประกาศด่วนควรเด่นกว่าแถบปกติ เพราะ "พรุ่งนี้
 * เช้าปิดระบบ" กับ "มีฟีเจอร์ใหม่" ไม่ควรอยู่ในแถบหน้าตาเดียวกัน
 *
 * สามอย่างที่ต่าง: สีแดงเต็มแถบ, ไม่มีปุ่ม "ไว้ก่อน" มีแต่ "รับทราบ" ซึ่ง
 * บันทึกจริง, และขึ้นก่อนแถบข่าวเสมอ
 *
 * ━━ ทำไมยังไม่ใช่หน้าต่างกลางจอ ━━
 *
 * ด้วยเหตุผลเดียวกับ WhatsNewBar: พนักงานเปิดระบบตอนลูกค้ายืนรออยู่ตรงหน้า
 * หน้าต่างที่มาขวางในวินาทีแรกจะถูกกดปิดโดยไม่อ่าน แล้วประกาศนั้นก็หายไป
 * ตลอดกาล แถบที่ไม่ยอมหายจนกว่าจะกดรับทราบ ได้ความสนใจโดยไม่ต้องยึดหน้าจอ
 *
 * ประกาศหลายใบขึ้นพร้อมกันได้ ไม่ใช่ทีละใบ — ซ่อนใบที่สองไว้ข้างหลังใบแรก
 * แปลว่าคนที่รีบกดรับทราบจะไม่มีวันรู้ว่ามีใบที่สอง
 */
export function UrgentNoticeBanner({
  notices,
  acknowledgeAction,
}: {
  notices: ShopNotice[];
  acknowledgeAction: (id: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  /*
    ซ่อนทันทีที่กด ไม่รอเซิร์ฟเวอร์ — การเขียนลงฐานข้อมูลมีไว้ให้พรุ่งนี้บน
    เครื่องอื่นก็ยังจำได้ ส่วนคนที่เพิ่งกดไม่ควรต้องรอ round-trip
  */
  const [done, setDone] = useState<number[]>([]);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const show = notices.filter((n) => !done.includes(n.id));
  if (show.length === 0) return null;

  return (
    <div className="mx-4 sm:mx-6 mt-4 flex flex-col gap-2">
      {show.map((n) => (
        <div
          key={n.id}
          role="alert"
          className="rounded-xl px-4 py-3 flex items-start gap-3 flex-wrap"
          style={{ background: '#FDECEC', border: '1.5px solid #B23A48' }}
        >
          <i className="fa-solid fa-triangle-exclamation mt-0.5" style={{ color: '#B23A48' }} />
          <div className="flex-1 min-w-[14rem]">
            <p className="text-sm font-bold" style={{ color: '#8E2430' }}>
              ประกาศด่วน · {n.title}
            </p>
            {n.body && (
              <p className="text-sm mt-1 whitespace-pre-line" style={{ color: '#8E2430' }}>
                {n.body}
              </p>
            )}
            {/*
              วันหมดอายุอยู่บนแถบด้วย เพราะ "ปิดระบบวันไหน" คือสิ่งที่คนอ่าน
              ประกาศนี้ต้องการรู้ และการต้องเปิดอีกหน้าเพื่อดูวันที่ คือเหตุผล
              ที่คนเดาเอาแทน
            */}
            {n.endsOn && (
              <p className="text-xs mt-1" style={{ color: '#8E2430' }}>
                ถึงวันที่ {fmtThaiDate(new Date(`${n.endsOn}T00:00:00`))}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setDone((d) => [...d, n.id]);
              startTransition(async () => {
                await acknowledgeAction(n.id);
                router.refresh();
              });
            }}
            className="text-xs px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap"
            style={{ background: '#B23A48', color: '#fff' }}
          >
            รับทราบ
          </button>
        </div>
      ))}
    </div>
  );
}
