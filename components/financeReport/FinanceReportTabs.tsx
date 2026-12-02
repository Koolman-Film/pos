'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

/**
 * แท็บของโมดูลรายงานการเงิน — รายวัน / รายเดือน (ร้านขอ 1 ธ.ค. 2569).
 *
 * สองรายงานตอบคนละคำถาม (วันนี้เก็บเงินได้เท่าไหร่ vs เดือนนี้เคลื่อนไหวอย่างไร
 * เทียบเดือนก่อน) แต่เป็นงานเดียวกันของคนเดียวกัน
 *
 * เป็นลิงก์ ไม่ใช่ปุ่มที่สลับ state — รายงานเดือนหนึ่งต้องส่งลิงก์ให้กันได้
 * และกดย้อนกลับแล้วต้องไปที่แท็บเดิม
 *
 * ตัวกรองของแต่ละแท็บคนละชุด (วันกับเดือน) จึงไม่หอบ query string ข้ามแท็บไป
 * ด้วย — `?d=2026-09-21` บนแท็บรายเดือนไม่มีความหมาย และจะทำให้ลิงก์ที่ก๊อบไป
 * ส่งต่อมีขยะติดไปเรื่อย ๆ
 */
export function FinanceReportTabs({ active }: { active: 'daily' | 'monthly' }) {
  const sp = useSearchParams();
  // สาขาที่เลือกไว้ใช้ร่วมกันได้ ส่วนวัน/เดือนใช้ไม่ได้
  const shop = sp.get('shop') ?? '';
  const q = shop ? `&shop=${encodeURIComponent(shop)}` : '';

  const tabs = [
    { id: 'daily' as const, label: 'รายวัน', href: `/finance-report?tab=daily${q}` },
    { id: 'monthly' as const, label: 'รายเดือน', href: `/finance-report?tab=monthly${q}` },
  ];

  return (
    <div className="mb-4">
      <h1 className="text-xl font-bold mb-2">รายงานการเงิน</h1>
      <div className="flex gap-2" role="tablist">
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <Link
              key={t.id}
              href={t.href}
              role="tab"
              aria-selected={on}
              className="text-sm px-4 py-1.5 rounded-lg font-semibold"
              style={{
                background: on ? 'var(--primary)' : 'transparent',
                color: on ? '#fff' : 'var(--ink-soft)',
                border: '1.5px solid var(--line)',
              }}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
