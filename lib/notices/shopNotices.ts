import { shopDayKey } from '@/lib/domain/format';

/**
 * ประกาศจากร้าน (migration 0094, docs/DESIGN-whats-new.md).
 *
 * คนละแหล่งกับ "มีอะไรใหม่" แต่ผิวหน้าที่คนอ่านเป็นที่เดียวกัน — ข่าวการ
 * เปลี่ยนแปลงอยู่ในโค้ดเพราะมันอธิบายโค้ดรุ่นนั้น ส่วนประกาศของร้านอยู่ใน
 * ฐานข้อมูลเพราะร้านพิมพ์เอง ต้องขึ้นทันที และมีวันหมดอายุ
 */
export type ShopNotice = {
  id: number;
  /** ว่าง = ทุกสาขา. */
  shopId: string | null;
  title: string;
  body: string;
  /** ด่วน = แถบแดงบนทุกหน้า ไม่หายจนกว่าจะกดรับทราบ (ร้านตอบ 1 ธ.ค. 2569). */
  urgent: boolean;
  /** YYYY-MM-DD. */
  startsOn: string;
  /** YYYY-MM-DD — ว่าง = ไม่หมดอายุเอง. */
  endsOn: string | null;
  /** คนนี้กดรับทราบแล้วหรือยัง. */
  read: boolean;
};

/** วันนี้ตามเวลาร้าน (Asia/Bangkok) ในรูป YYYY-MM-DD. */
export function shopToday(now: Date = new Date()): string {
  return shopDayKey(now);
}

/**
 * ประกาศที่ยัง "มีผล" วันนี้.
 *
 * เทียบเป็นสตริง YYYY-MM-DD ไม่ใช่ Date — ทั้งสองฝั่งเป็นวันตามปฏิทินร้านอยู่
 * แล้ว การแปลงเป็น Date จะลาก timezone ของเครื่องเข้ามาโดยไม่จำเป็น และ
 * เครื่องที่ตั้งเป็น UTC จะทำให้ประกาศที่หมดอายุ "วันนี้" หายไปตั้งแต่ตอน
 * เย็นวาน
 *
 * วันหมดอายุนับรวมวันนั้นด้วย: ประกาศ "ถึง 1 ธ.ค." ต้องยังอยู่ตลอดวันที่ 1
 */
export function activeNotices(notices: ShopNotice[], today: string): ShopNotice[] {
  return notices
    .filter((n) => n.startsOn <= today && (!n.endsOn || n.endsOn >= today))
    .sort(byUrgencyThenRecency);
}

/** ประกาศที่หมดอายุไปแล้ว — แอดมินยังต้องเห็น เพื่อแก้วันหรือเอากลับมาใช้. */
export function expiredNotices(notices: ShopNotice[], today: string): ShopNotice[] {
  return notices
    .filter((n) => !(n.startsOn <= today && (!n.endsOn || n.endsOn >= today)))
    .sort(byUrgencyThenRecency);
}

/**
 * ประกาศด่วนที่คนนี้ยังไม่ได้กดรับทราบ — ตัวที่ขึ้นแถบแดงบนทุกหน้า.
 *
 * ประกาศปกติไม่อยู่ในนี้ มันไปรวมในแถบบาง ๆ ที่กดผ่านได้ ร้านตอบชัดว่า "ด่วน
 * ควรเด่นกว่าแถบปกติ" (1 ธ.ค. 2569) — ถ้าทุกอย่างด่วน ก็ไม่มีอะไรด่วน
 */
export function urgentUnread(notices: ShopNotice[], today: string): ShopNotice[] {
  return activeNotices(notices, today).filter((n) => n.urgent && !n.read);
}

/** จำนวนประกาศที่มีผลและยังไม่ได้อ่าน — ตัวเลขที่ไปรวมกับข่าวในแถบและจุดสี. */
export function unreadNoticeCount(notices: ShopNotice[], today: string): number {
  return activeNotices(notices, today).filter((n) => !n.read).length;
}

/** ด่วนขึ้นก่อน แล้วค่อยเรียงตามวันเริ่มล่าสุด แล้ว id ล่าสุด. */
function byUrgencyThenRecency(a: ShopNotice, b: ShopNotice): number {
  if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
  if (a.startsOn !== b.startsOn) return a.startsOn < b.startsOn ? 1 : -1;
  return b.id - a.id;
}
