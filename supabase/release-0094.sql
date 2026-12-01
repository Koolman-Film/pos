-- supabase/release-0094.sql
--
-- ประกาศจากร้าน — ร้านพิมพ์เอง ไม่ต้องรอขึ้นระบบใหม่
--
-- รันต่อจาก release-0093.sql
--
-- ปลอดภัยเมื่อรันซ้ำ: create table / create index if not exists, drop policy ก่อน create
--
-- ร้านตอบ 1 ธ.ค. 2569 สองข้อที่ docs/DESIGN-whats-new.md ค้างไว้
--
--   1. ใครมีสิทธิ์ประกาศ → "แอดมิน"
--   2. ประกาศด่วนควรเด่นกว่าแถบปกติไหม → "ใช่"
--
-- ━━ ทำไมไม่เก็บรวมกับ "มีอะไรใหม่" ━━
--
-- ข่าวการเปลี่ยนแปลงอยู่ในโค้ด (`lib/notices/releaseNotes.ts`) เพราะมันอธิบาย
-- โค้ดรุ่นนั้น มันจึงต้องขึ้นและถอยกลับไปพร้อมกับโค้ด
--
-- ประกาศของร้านตรงข้ามทุกข้อ: ร้านพิมพ์เอง ต้องขึ้นทันที และ **มีวันหมดอายุ**
-- ประกาศว่า "1 ธ.ค. ปิดปรับปรุงระบบ" ไม่มีประโยชน์อีกเลยหลังวันที่ 1 ธ.ค. และ
-- ประกาศเก่าที่ค้างอยู่บนจอ คือเหตุผลที่คนเลิกอ่านประกาศ
--
-- ที่เก็บแยก แต่ที่อ่านเป็นที่เดียวกัน (หน้า "มีอะไรใหม่") — ถ้าประกาศมีกระดิ่ง
-- ของตัวเอง แถบของตัวเอง และหน้าของตัวเอง พนักงานจะมีสามที่ต้องคอยดู แล้วจะมี
-- ที่หนึ่งที่ไม่มีใครดู
--
-- ━━ `urgent` ━━
--
-- ประกาศปกติไปรวมในแถบบาง ๆ ที่กดผ่านได้ ส่วนประกาศด่วนขึ้นเป็นแถบแดงบนทุกหน้า
-- และ **ไม่หายจนกว่าจะกดรับทราบ** ไม่ใช่หน้าต่างกลางจอ เพราะพนักงานเปิดระบบตอน
-- ลูกค้ายืนรออยู่ตรงหน้า หน้าต่างที่มาขวางในวินาทีแรกจะถูกกดปิดโดยไม่อ่าน
--
-- ━━ ใครเห็น ━━
--
-- `shop_id` ว่าง = ทุกสาขา มิฉะนั้นเฉพาะสาขานั้น ยังไม่มีการเจาะจงรายบทบาท
-- (เอกสารออกแบบเสนอไว้ แต่ร้านยังไม่ได้ขอ) — เพิ่มทีหลังได้โดยไม่ต้องย้ายข้อมูล

set search_path = pos, public, extensions;

create table if not exists shop_notices (
  id bigserial primary key,
  -- ว่าง = ทุกสาขา. on delete cascade เพราะประกาศของสาขาที่ถูกลบ ไม่มีใครเห็น
  shop_id text references shops(id) on delete cascade,
  title text not null,
  body text not null default '',
  urgent boolean not null default false,
  -- วันแบบ date ไม่ใช่ timestamptz: ร้านคิดเป็น "ถึงวันที่ 1 ธ.ค." ไม่ใช่
  -- "ถึง 1 ธ.ค. เวลา 00:00 UTC" ซึ่งคือ 7 โมงเช้าบ้านเรา
  starts_on date not null default current_date,
  -- ว่าง = ไม่มีวันหมดอายุ ต้องไปปิดเอง
  ends_on date,
  created_by uuid references app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table shop_notices is
  'ประกาศจากร้าน — แอดมินพิมพ์เอง มีวันหมดอายุ อ่านที่หน้า "มีอะไรใหม่" (0094).';
comment on column shop_notices.shop_id is
  'ว่าง = ทุกสาขาเห็น มิฉะนั้นเฉพาะคนที่เข้าถึงสาขานั้นได้ (0094).';
comment on column shop_notices.urgent is
  'ด่วน = ขึ้นแถบแดงบนทุกหน้า ไม่หายจนกว่าจะกดรับทราบ (ร้านตอบ 1 ธ.ค. 2569).';
comment on column shop_notices.ends_on is
  'วันสุดท้ายที่ยังแสดง (รวมวันนั้น) — ว่าง = ไม่หมดอายุเอง.';

create index if not exists shop_notices_window_idx
  on shop_notices (starts_on desc, ends_on);

-- ━━ ใครกดรับทราบประกาศไหนแล้ว ━━
--
-- รายเรื่อง ไม่ใช่รายรุ่นเหมือน `user_notice_state` (0090) เพราะประกาศไม่ได้มา
-- เป็นชุด มันมาทีละใบและหมดอายุไม่พร้อมกัน
--
-- อยู่ในฐานข้อมูล ไม่ใช่ในเบราว์เซอร์ ด้วยเหตุผลเดียวกับ 0090 และ 0058:
-- เครื่องหน้าร้านใช้ร่วมกันหลายคน คนแรกที่กดปิดจะปิดแทนทุกคนที่มาใช้ต่อ
create table if not exists user_notice_reads (
  user_id uuid not null default auth.uid()
    references app_users(id) on delete cascade,
  notice_id bigint not null references shop_notices(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, notice_id)
);

comment on table user_notice_reads is
  'ใครกดรับทราบประกาศจากร้านใบไหนแล้ว — รายเรื่อง ไม่ใช่รายรุ่น (0094).';

alter table shop_notices enable row level security;
alter table user_notice_reads enable row level security;

-- อ่าน: ประกาศของทุกสาขา หรือของสาขาที่ตัวเองเข้าถึงได้
--
-- ไม่กรองวันหมดอายุที่ชั้นนี้ — แอดมินต้องเห็นประกาศที่หมดอายุแล้วเพื่อแก้วันที่
-- หรือเอากลับมาใช้ การกรองวันเกิดที่ชั้นแอป ซึ่งรู้ว่า "วันนี้" ตามเวลาไทยคือวันไหน
drop policy if exists shop_notices_read on shop_notices;
create policy shop_notices_read on shop_notices
  for select to authenticated
  using (shop_id is null or shop_id in (select current_user_shops()));

-- เขียน: แอดมินเท่านั้น (ร้านตอบ 1 ธ.ค. 2569)
--
-- ไม่ใช่ capability ที่เปิดให้บทบาทอื่นได้ในหน้าจัดการสิทธิ์ เพราะประกาศขึ้น
-- หน้าจอของทุกคนในร้าน การให้สิทธิ์นี้คือการให้สิทธิ์พูดแทนร้าน
drop policy if exists shop_notices_write on shop_notices;
create policy shop_notices_write on shop_notices
  for all to authenticated
  using (current_user_role() = 'admin')
  with check (current_user_role() = 'admin');

-- ของตัวเองเท่านั้น — ไม่มีใครต้องอ่าน และปลอมแล้วก็ไม่ได้อะไร
drop policy if exists user_notice_reads_own on user_notice_reads;
create policy user_notice_reads_own on user_notice_reads
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on shop_notices to authenticated;
grant usage, select on sequence shop_notices_id_seq to authenticated;
grant select, insert, delete on user_notice_reads to authenticated;

insert into supabase_migrations.schema_migrations(version, name) values ('0094', 'shop_notices') on conflict (version) do nothing;
