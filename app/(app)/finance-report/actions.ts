'use server';

import { getSessionContext } from '@/lib/auth/session';

/**
 * ดาวน์โหลดรายงานการเงินรายเดือนเป็น Excel (ร้านขอ 1 ธ.ค. 2569).
 *
 * รับแถวที่หน้าจอเรียงไว้แล้ว ไม่ได้คำนวณใหม่ที่นี่ — ไฟล์กับหน้าจอต้องเป็น
 * รายงานฉบับเดียวกัน ถ้าฝั่งนี้คำนวณเองอีกรอบ วันหนึ่งสองอย่างจะพูดตัวเลข
 * คนละชุดแล้วไม่มีใครรู้ว่าอันไหนถูก
 *
 * ด่านสิทธิ์เป็นคีย์เดียวกับหน้ารายงาน — คนที่เปิดรายงานดูได้ ควรเอาออกมาเป็น
 * ไฟล์ได้ และคนที่เปิดไม่ได้ ก็ต้องโหลดไม่ได้ด้วย
 */
export async function exportMonthlyReport(payload: {
  fileNameBase: string;
  sheets: { sheetName: string; rows: Record<string, string | number>[] }[];
}): Promise<{ fileName: string; base64: string } | null> {
  const session = await getSessionContext();
  if (!session.hasNav('dailyReport')) throw new Error('forbidden');

  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const sheets = payload.sheets.length
    ? payload.sheets
    : [{ sheetName: 'รายงาน', rows: [] as Record<string, string | number>[] }];
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows);
    // Excel ห้าม : \ / ? * [ ] ในชื่อชีต และจำกัด 31 ตัวอักษร
    const name = (s.sheetName || '').replace(/[:\/?*[\]]/g, '').slice(0, 31) || 'sheet';
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  const base64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
  return { fileName: `${payload.fileNameBase}.xlsx`, base64 };
}
