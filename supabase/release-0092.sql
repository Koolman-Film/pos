-- supabase/release-0092.sql
--
-- กติกาค่าคอมเซลล์ขายส่ง — คิดจากเงินที่เก็บได้ ไม่ใช่จากยอดขาย
--
-- รันต่อจาก release-0091.sql
--
-- ปลอดภัยเมื่อรันซ้ำ: create table / create index if not exists, drop policy ก่อน create
--
-- ร้านขอ 1 ธ.ค. 2569: สิ้นเดือนต้องคิดค่าคอมให้เซลล์ จากเงินและเช็คที่เก็บได้
-- ในเดือนนั้น "โดยที่เช็คอาจจะยังไม่ได้เคลียร์ริ่งเลย"
--
-- ━━ ทำไมไม่ใช่ `commission_rules` ที่มีอยู่ ━━
--
-- กฎเดิมคิดจาก "ยอดขาย" (percent_of_sale) และผูกกับชนิดสินค้า+สาขา ส่วนอันนี้
-- คิดจาก "ยอดเงินที่เก็บได้" ซึ่งเป็นฐานคนละตัว และอัตราขึ้นกับ "ระยะเวลาของ
-- เช็ค" ซึ่งกฎเดิมไม่มีที่ให้เก็บ การยัดลงตารางเดิมแปลว่าคอลัมน์ `value` ตัว
-- เดียวต้องหมายถึงสองอย่างแล้วแต่ `type` ซึ่งอ่านงบไม่ออกตั้งแต่แถวที่สอง
--
-- ━━ ขั้นอัตราเก็บเป็น jsonb ━━
--
-- ร้านบอกว่ากติกา "อาจเปลี่ยนแปลงเรื่อย ๆ เช่น ได้ 2% จากยอดเงินที่เก็บได้
-- หรือ % ลดลงเรื่อย ๆ ตามระยะเวลาของเช็คที่เก็บได้" — ทั้งสองแบบคือเรื่อง
-- เดียวกัน: เปอร์เซ็นต์ของเงินที่เก็บได้ โดยเปอร์เซ็นต์ขึ้นกับช่วงอายุเช็ค
-- แบบแรกคือกรณีที่มีขั้นเดียวครอบทุกอายุ
--
--   [{"upToDays": 30, "percent": 2}, {"upToDays": 60, "percent": 1.5},
--    {"upToDays": null, "percent": 1}]
--
-- หนึ่งแถว = หนึ่งกติกาที่ครบในตัว ถ้าแยกขั้นเป็นอีกตาราง การอ่านกติกาของ
-- เดือนหนึ่งจะต้องประกอบจากหลายแถวที่อาจมาไม่ครบ และกติกาที่มาไม่ครบคือ
-- ค่าคอมที่คำนวณผิดโดยไม่มีอะไรฟ้อง
--
-- ━━ `effective_from` มีไว้ไม่ให้เดือนที่ปิดไปแล้วเปลี่ยนตัวเลข ━━
--
-- กติกาที่เปลี่ยนวันนี้ ต้องไม่ย้อนไปแก้ค่าคอมเดือนที่จ่ายไปแล้ว การคำนวณจึง
-- เลือกกติกาที่มีผล ณ "วันที่เก็บเงิน" ของแต่ละรายการ ไม่ใช่กติกาล่าสุดเสมอ
--
-- ━━ เช็คเด้ง ━━
--
-- ร้านบอกว่า "อาจมีการหักคืนเดือนที่เด้ง หรือไม่ต้องหักเลย ก็ได้" — ยังไม่ได้
-- ตัดสิน จึงเป็นสวิตช์ในกติกา ไม่ใช่สิ่งที่ฝังตายไว้ในโค้ด ค่าตั้งต้นคือหัก
-- เพราะเงินที่เด้งคือเงินที่ไม่เคยเก็บได้จริง

set search_path = pos, public, extensions;

create table if not exists ws_commission_schemes (
  id bigserial primary key,
  -- null = ใช้กับทุกสาขา เหมือน commission_rules
  shop_id text references shops(id) on delete cascade,
  effective_from date not null,
  tiers jsonb not null default '[]'::jsonb,
  deduct_bounced boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  created_by_name text not null default ''
);

comment on table ws_commission_schemes is
  'กติกาค่าคอมเซลล์ขายส่ง คิดจากเงินที่เก็บได้ อัตราขึ้นกับอายุเช็ค (0092).';
comment on column ws_commission_schemes.tiers is
  'ขั้นอัตรา เรียงจากอายุน้อยไปมาก [{"upToDays": 30, "percent": 2}, ...] — upToDays null = ขั้นสุดท้าย ไม่จำกัด.';
comment on column ws_commission_schemes.effective_from is
  'มีผลกับเงินที่เก็บได้ตั้งแต่วันนี้เป็นต้นไป — เดือนที่ปิดไปแล้วจึงไม่เปลี่ยนตัวเลขเมื่อกติกาเปลี่ยน.';
comment on column ws_commission_schemes.deduct_bounced is
  'true = หักค่าคอมคืนในเดือนที่เช็คเด้ง · false = ไม่หัก (ร้านยังไม่ตัดสิน 1 ธ.ค. 2569).';

/*
  หนึ่งสาขา หนึ่งวันที่เริ่มใช้ ได้กติกาเดียว.

  `nulls not distinct` เพราะ null ไม่เท่ากับ null ในดัชนี unique — ถ้าไม่ใส่ กติกา
  "ทุกสาขา" ของวันเดียวกันจะซ้ำกันได้ไม่จำกัด แล้วการคำนวณจะหยิบอันไหนก็ได้
  ใช้ `coalesce(shop_id, '')` ไม่ได้ — upsert จากแอปอ้างดัชนีที่เป็นนิพจน์ไม่ได้ (42P10)
*/
drop index if exists ws_commission_schemes_key;
create unique index ws_commission_schemes_key
  on ws_commission_schemes (shop_id, effective_from) nulls not distinct;

create index if not exists ws_commission_schemes_from_idx
  on ws_commission_schemes (effective_from desc);

alter table ws_commission_schemes enable row level security;

-- กติกาของสาขาที่ตัวเองเข้าได้ และกติกากลาง — ชุดเดียวกับ commission_rules
drop policy if exists ws_commission_schemes_rw on ws_commission_schemes;
create policy ws_commission_schemes_rw on ws_commission_schemes for all
  to authenticated
  using (shop_id is null or shop_id in (select current_user_shops()))
  with check (shop_id is null or shop_id in (select current_user_shops()));

grant select, insert, update, delete on ws_commission_schemes to authenticated;
grant usage, select on sequence ws_commission_schemes_id_seq to authenticated;

insert into supabase_migrations.schema_migrations(version, name) values ('0092', 'ws_commission_scheme') on conflict (version) do nothing;
