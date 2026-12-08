'use client';

import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

import { WholesaleDetail } from './WholesaleDetail';

/**
 * Client boundary for the PO editor — it exists only to own the router.
 *
 * `WholesaleDetail` is rendered bare in its unit tests, so it must not call
 * `useRouter` itself (same reason `onBack` is a prop). Everything the page
 * passes goes straight through; this adds the one thing a server component
 * cannot: what to do once a save has landed.
 */
export function WholesaleDetailClient(props: ComponentProps<typeof WholesaleDetail>) {
  const router = useRouter();
  return (
    <WholesaleDetail
      {...props}
      onSaved={(id, isNew) => {
        /*
          ใบใหม่ถูกเปิดที่ /wholesale/new และเพิ่งได้เลขที่จริง — ไม่เปลี่ยน URL
          กดบันทึกอีกทีจะได้ใบที่สอง `replace` ไม่ใช่ `push` เพื่อให้ปุ่ม Back
          ไม่ย้อนกลับไปที่ฟอร์มเปล่าของงานที่บันทึกไปแล้ว
        */
        if (isNew) router.replace(`/wholesale/${id}`);
        // ใบเดิมอยู่ที่เดิม แค่ให้ข้อมูลฝั่งเซิร์ฟเวอร์ตรงกับที่เพิ่งบันทึกไป
        else router.refresh();
      }}
    />
  );
}
