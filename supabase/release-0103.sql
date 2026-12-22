-- supabase/release-0103.sql — idempotent twin of migration 0103
--
-- หมายเหตุในใบงานหายไปเอง โดยไม่มีใครลบ
--
-- ร้านแจ้ง 22 ธ.ค. 2569 พร้อมภาพประวัติการใช้งานของใบ JT-CM-00233: รายการ
-- "แก้ไข ใบงาน" รายการเดียวแสดง `__meta` เปลี่ยนจากก้อนเต็ม ๆ — หมายเหตุ
-- ผู้บันทึก ของแถม หมายเหตุแยกตามชนิดสินค้า ยืนยันการติดตั้ง — ไปเป็นค่าว่าง
-- ในขณะที่ `Service` เพิ่งถูกเพิ่มเข้ามาในรายการเดียวกัน ไม่มีใครตั้งใจลบอะไร
--
-- ━━ เกิดจากอะไร ━━
--
-- ตารางใบงานไม่มีคอลัมน์สำหรับหมายเหตุ ผู้บันทึก รูป QC ฯลฯ ของพวกนี้จึงถูก
-- เก็บไว้ในคีย์สงวนชื่อ `__meta` ข้างใน `extras` ตัวโหลดฝั่งหน้าจอ **แกะ
-- `__meta` ออก** แล้วกระจายเป็นฟิลด์ของใบงาน แปลว่า `extras` ที่หน้าจอถืออยู่
-- ไม่มี `__meta` อยู่เลย
--
-- `save_ticket_extras` เขียนทับทั้งคอลัมน์ (`set extras = p_extras`) ดังนั้น
-- ทุกครั้งที่หน้าจอส่ง extras ของตัวเองกลับมา — กดปุ่ม "บันทึกข้อมูลเพิ่มเติม"
-- บนใบที่ล็อกแล้ว หรือบันทึกวันนัด Service — `__meta` ที่ฝั่งหน้าจอไม่เคยเห็น
-- ก็หายไปทั้งก้อน เงียบ ๆ
--
-- ━━ แก้ที่ไหน ━━
--
-- ฝั่งหน้าจอถูกแก้ให้ประกอบ `__meta` กลับเข้าไปก่อนส่งแล้ว (extrasForSave)
-- แต่ฟังก์ชันนี้ถูกอธิบายไว้ตั้งแต่ 0022 ว่าเป็น "ทางเขียนแคบ ที่เขียนอย่างอื่น
-- ไม่ได้" — ทางเขียนที่ทำลายครึ่งหนึ่งของสิ่งที่มันไม่ได้รับอนุญาตให้แตะ ไม่ใช่
-- ทางเขียนแคบ ด่านนี้จึงอยู่ในฐานข้อมูล ที่ซึ่งแท็บเก่าค้างในเบราว์เซอร์ หรือ
-- โค้ดที่เขียนขึ้นใหม่ในอนาคต ก็ข้ามไม่ได้
--
-- ไม่มี `__meta` มาในก้อนที่ส่ง = ไม่ได้ตั้งใจแตะมัน ไม่ใช่ตั้งใจลบ — ของเดิม
-- ที่เก็บไว้จึงอยู่ต่อ ส่วนก้อนที่ส่ง `__meta` มาด้วย (การบันทึกใบงานเต็มใบ และ
-- หน้าจอที่แก้แล้ว) ยังเขียนทับได้ตามปกติ

set search_path = pos, public, extensions;

create or replace function save_ticket_extras(
  p_ticket_id text,
  p_extras jsonb
)
returns void
language plpgsql
security invoker
set search_path = pos
as $$
declare
  v_next jsonb := coalesce(p_extras, '{}'::jsonb);
begin
  update tickets
     set extras = case
           when v_next ? '__meta' or not (extras ? '__meta') then v_next
           else v_next || jsonb_build_object('__meta', extras -> '__meta')
         end
   where id = p_ticket_id;
  if not found then
    raise exception 'ไม่พบใบงานนี้' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function save_ticket_extras(text, jsonb) from public, anon;
grant execute on function save_ticket_extras(text, jsonb) to authenticated;

comment on function save_ticket_extras(text, jsonb) is
  'เขียน tickets.extras อย่างเดียว; ก้อนที่ไม่มี __meta จะไม่ลบ __meta ที่เก็บไว้ (0103)';
