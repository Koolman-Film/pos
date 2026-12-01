'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { CURRENT_RELEASE } from '@/lib/notices/releaseNotes';
import { createClient } from '@/lib/supabase/server';

/**
 * "ไว้ก่อน" บนแถบแจ้งหลังอัปเดต — ปิดแค่แถบ ไม่ใช่ปิดข่าว.
 *
 * จุดสีบนเมนูชื่อผู้ใช้ยังอยู่ จนกว่าจะเปิดอ่านจริง คนที่กดตอนลูกค้ายืนรออยู่
 * จึงไม่ได้เสียข่าวนั้นไป แค่เลื่อนไปอ่านตอนว่าง
 *
 * ไม่กลับมากวนพรุ่งนี้เหมือนกระดิ่ง เพราะกระดิ่งเตือนเรื่องที่ "ยังค้างต้องทำ"
 * ส่วนข่าวที่เลือกจะยังไม่อ่าน ไม่ใช่เรื่องค้าง
 */
export async function dismissNoticeBar(): Promise<{ ok: boolean; error?: string }> {
  // CORRECTION C2: การที่แถบถูกเรนเดอร์ ไม่ใช่หลักฐานว่าใครเรียกมา
  const session = await getSessionContext();
  const supabase = await createClient();

  const { error } = await supabase.from('user_notice_state').upsert(
    {
      user_id: session.userId,
      dismissed_release: CURRENT_RELEASE,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) return { ok: false, error: error.message };
  // แถบอยู่บนทุกหน้า จึงต้องหายจากทุกหน้า ไม่ใช่เฉพาะหน้าที่กด
  revalidatePath('/', 'layout');
  return { ok: true };
}

/**
 * เปิดอ่านหน้า "มีอะไรใหม่" แล้ว — ทั้งจุดสีและแถบหายพร้อมกัน.
 *
 * เรียกจากหน้านั้นเอง ไม่ใช่จากปุ่ม เพราะ "อ่านแล้ว" หมายถึงเปิดดู ไม่ใช่กด
 * ยืนยันว่าอ่าน — ปุ่มยืนยันคือสิ่งที่คนกดโดยไม่อ่านอยู่ดี
 */
export async function markNoticesSeen(): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  const supabase = await createClient();

  const { error } = await supabase.from('user_notice_state').upsert(
    {
      user_id: session.userId,
      seen_release: CURRENT_RELEASE,
      dismissed_release: CURRENT_RELEASE,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) return { ok: false, error: error.message };
  revalidatePath('/', 'layout');
  return { ok: true };
}

/* ────────────────────── ประกาศจากร้าน (0094) ────────────────────── */

export type NoticeInput = {
  /** 0 หรือไม่ส่ง = ประกาศใหม่. */
  id?: number;
  /** ว่าง = ทุกสาขา. */
  shopId?: string;
  title: string;
  body?: string;
  urgent?: boolean;
  /** YYYY-MM-DD. */
  startsOn: string;
  /** YYYY-MM-DD — ว่าง = ไม่หมดอายุเอง. */
  endsOn?: string;
};

/**
 * แอดมินเท่านั้น (ร้านตอบ 1 ธ.ค. 2569).
 *
 * ไม่ใช่ capability ที่เปิดให้บทบาทอื่นได้ในหน้าจัดการสิทธิ์ เพราะประกาศขึ้น
 * หน้าจอของทุกคนในร้าน การให้สิทธิ์นี้คือการให้สิทธิ์พูดแทนร้าน
 *
 * ด่านจริงคือ RLS ของ 0094 ที่ฐานข้อมูล ตรงนี้ตรวจซ้ำเพื่อให้ได้ข้อความที่
 * อ่านรู้เรื่อง แทนที่จะเป็น error ของ PostgREST
 */
export async function saveNoticeAction(
  input: NoticeInput,
): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (session.roleId !== 'admin') return { ok: false, error: 'เฉพาะแอดมินเท่านั้นที่ประกาศได้' };

  const title = input.title.trim();
  if (!title) return { ok: false, error: 'ต้องมีหัวข้อประกาศ' };
  if (!isDay(input.startsOn)) return { ok: false, error: 'วันที่เริ่มไม่ถูกต้อง' };
  const endsOn = (input.endsOn ?? '').trim();
  if (endsOn && !isDay(endsOn)) return { ok: false, error: 'วันหมดอายุไม่ถูกต้อง' };
  /*
    ประกาศที่หมดอายุก่อนวันที่เริ่ม จะไม่ปรากฏที่ไหนเลย และคนพิมพ์จะไม่รู้ว่า
    ทำไม — ปฏิเสธตั้งแต่ตอนบันทึก ดีกว่าให้ไปงงบนหน้าจอว่าง ๆ
  */
  if (endsOn && endsOn < input.startsOn) return { ok: false, error: 'วันหมดอายุอยู่ก่อนวันเริ่ม' };

  const supabase = await createClient();
  const row = {
    shop_id: (input.shopId ?? '').trim() || null,
    title,
    body: (input.body ?? '').trim(),
    urgent: !!input.urgent,
    starts_on: input.startsOn,
    ends_on: endsOn || null,
    updated_at: new Date().toISOString(),
  };

  const { error } = input.id
    ? await supabase.from('shop_notices').update(row).eq('id', input.id)
    : await supabase.from('shop_notices').insert({ ...row, created_by: session.userId });
  if (error) return { ok: false, error: error.message };

  // ประกาศอยู่บนทุกหน้า จึงต้องขึ้นทุกหน้า ไม่ใช่เฉพาะหน้าที่พิมพ์
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** ลบประกาศทิ้งจริง ๆ — ไม่ใช่ถังขยะ ประกาศที่หมดอายุแล้วไม่มีค่าเป็นประวัติ. */
export async function deleteNoticeAction(id: number): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (session.roleId !== 'admin') return { ok: false, error: 'เฉพาะแอดมินเท่านั้นที่ลบประกาศได้' };

  const supabase = await createClient();
  const { error } = await supabase.from('shop_notices').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/', 'layout');
  return { ok: true };
}

/**
 * "รับทราบ" บนประกาศ — ของคนนี้คนเดียว.
 *
 * ต่างจาก "ไว้ก่อน" ของแถบข่าว: ตรงนี้เป็นการอ่านจริง ประกาศด่วนจึงหายจาก
 * แถบแดงถาวร ถ้าให้กดผ่านได้โดยไม่นับว่าอ่าน แถบแดงจะกลับมาทุกหน้าจนคนเลิก
 * มองมันไปเลย ซึ่งทำให้ประกาศด่วนใบถัดไปไม่มีใครเห็น
 */
export async function acknowledgeNoticeAction(
  id: number,
): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  const supabase = await createClient();

  const { error } = await supabase
    .from('user_notice_reads')
    .upsert({ user_id: session.userId, notice_id: id }, { onConflict: 'user_id,notice_id' });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** วันที่แบบ YYYY-MM-DD ที่มีอยู่จริงบนปฏิทิน — `2569-13-45` ต้องไม่ผ่าน. */
function isDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
