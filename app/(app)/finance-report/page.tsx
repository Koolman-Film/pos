import { DailyReportView } from '@/components/dailyReport/DailyReportView';
import { FinanceReportTabs } from '@/components/financeReport/FinanceReportTabs';
import { MonthlyReportView } from '@/components/financeReport/MonthlyReportView';

import { loadDailyReport } from '../daily-report/data';
import { exportMonthlyReport } from './actions';
import { loadMonthlyReport } from './monthlyData';

/**
 * รายงานการเงิน (`/finance-report`) — ที่รวมรายงานการเงินทุกช่วงเวลา.
 *
 * ร้านขอ 1 ธ.ค. 2569: "โมดูลรายงานการเงิน จะมีทั้งรายงานการเงินรายวัน และ
 * รายงานการเงินรายเดือน" สองรายงานตอบคนละคำถาม (วันนี้เก็บเงินได้เท่าไหร่ vs
 * เดือนนี้เคลื่อนไหวอย่างไรเทียบเดือนก่อน) แต่เป็นงานเดียวกันของคนเดียวกัน
 *
 * ━━ ทำไมใช้ nav key เดิม (`dailyReport`) ━━
 *
 * คนที่ควรเห็นรายงานรายเดือน คือคนกลุ่มเดียวกับที่เห็นรายงานรายวันอยู่แล้ว
 * (แอดมินและผู้บริหาร ตั้งแต่ 0074) การตั้งคีย์ใหม่แปลว่าต้องมี migration
 * แจกสิทธิ์ใหม่ และร้านต้องไปตั้งค่าอีกรอบ เพื่อให้ได้ผลเหมือนเดิมเป๊ะ ๆ
 *
 * ━━ ทำไมโหลดเฉพาะแท็บที่เปิดอยู่ ━━
 *
 * รายงานรายเดือนอ่านใบงานและ PO ทั้งหมดเพื่อหาว่าใบไหนรับรู้รายได้เดือนไหน
 * โหลดทั้งสองแท็บทุกครั้ง แปลว่าคนที่เปิดรายงานรายวันทุกเช้า จ่ายค่าคิวรีของ
 * รายงานที่เขาไม่ได้เปิด
 *
 * `/daily-report` ยังเข้าได้ และพามาที่แท็บรายวัน — ลิงก์ที่ส่งกันไว้ในไลน์และ
 * ที่คั่นหน้าไว้ ต้องไม่ตายเพราะเราย้ายเมนู
 */
export default async function FinanceReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? '';
  };
  /*
    ค่าตั้งต้นเป็นรายวัน ไม่ใช่รายเดือน.

    รายงานรายวันถูกเปิดทุกเช้า ส่วนรายเดือนเปิดเดือนละครั้ง การสลับค่าตั้งต้น
    เพราะของใหม่น่าตื่นเต้นกว่า คือการเพิ่มคลิกให้คนที่ใช้บ่อยที่สุดทุกวัน
  */
  const tab = one('tab') === 'monthly' ? 'monthly' : 'daily';

  if (tab === 'monthly') {
    const monthly = await loadMonthlyReport(sp);
    return (
      <div className="fade-page">
        <FinanceReportTabs active="monthly" />
        <MonthlyReportView {...monthly} exportAction={exportMonthlyReport} />
      </div>
    );
  }

  const daily = await loadDailyReport(sp);
  return (
    <div className="fade-page">
      <FinanceReportTabs active="daily" />
      <DailyReportView {...daily} />
    </div>
  );
}
