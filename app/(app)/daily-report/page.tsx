import { redirect } from 'next/navigation';

/**
 * ที่อยู่เดิมของรายงานการเงินรายวัน — ย้ายไปอยู่ในโมดูล รายงานการเงิน
 * (ร้านขอ 1 ธ.ค. 2569) หน้านี้เหลือไว้เพื่อพาไปที่ใหม่
 *
 * ลิงก์รายงานของวันหนึ่ง ๆ ถูกส่งกันในไลน์และถูกคั่นหน้าไว้ (`?d=&shop=` เป็น
 * ส่วนหนึ่งของฟีเจอร์มาตั้งแต่ 0074) การย้ายเมนูไม่ควรทำให้ลิงก์เหล่านั้นตาย
 * จึงต้องพา query string ไปด้วย ไม่ใช่โยนไปหน้าเปล่า ๆ ของวันนี้
 */
export default async function DailyReportRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === 'string') qs.set(k, v);
    else if (Array.isArray(v) && v[0] !== undefined) qs.set(k, v[0]);
  }
  const q = qs.toString();
  redirect(q ? `/finance-report?${q}` : '/finance-report');
}
