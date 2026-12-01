import { DailyReportView } from '@/components/dailyReport/DailyReportView';

import { loadDailyReport } from '../daily-report/data';

/**
 * รายงานการเงิน (`/finance-report`) — ที่รวมรายงานการเงินทุกช่วงเวลา.
 *
 * ร้านขอ 1 ธ.ค. 2569 ให้มีโมดูล "รายงานการเงิน" และย้ายรายงานการเงินรายวันเข้า
 * มาอยู่ด้วย รายงานรายวันกับรายเดือนตอบคนละคำถาม (วันนี้เก็บเงินได้เท่าไหร่ vs
 * เดือนนี้เคลื่อนไหวอย่างไรเทียบเดือนก่อน) แต่เป็นงานเดียวกันของคนเดียวกัน
 * การให้มันอยู่คนละที่ในเมนู แปลว่าต้องจำว่าอันไหนอยู่ตรงไหน
 *
 * ━━ ทำไมใช้ nav key เดิม (`dailyReport`) ━━
 *
 * คนที่ควรเห็นรายงานรายเดือน คือคนกลุ่มเดียวกับที่เห็นรายงานรายวันอยู่แล้ว
 * (แอดมินและผู้บริหาร ตั้งแต่ 0074) การตั้งคีย์ใหม่แปลว่าต้องมี migration
 * แจกสิทธิ์ใหม่ และร้านต้องไปตั้งค่าอีกรอบ เพื่อให้ได้ผลเหมือนเดิมเป๊ะ ๆ
 *
 * `/daily-report` ยังเข้าได้ และพามาที่นี่ — ลิงก์ที่ส่งกันไว้ในไลน์และที่
 * คั่นหน้าไว้ ต้องไม่ตายเพราะเราย้ายเมนู
 *
 * แท็บรายเดือนยังไม่อยู่ที่นี่ เพราะยังไม่ได้สร้าง (ดู
 * docs/DESIGN-monthly-finance-report.md) — แท็บเปล่าที่กดแล้วไม่มีอะไร แย่กว่า
 * ไม่มีแท็บ
 */
export default async function FinanceReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const props = await loadDailyReport(await searchParams);
  return <DailyReportView {...props} />;
}
