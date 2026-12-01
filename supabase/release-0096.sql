-- supabase/release-0096.sql
--
-- หมวดค่าใช้จ่าย: จัดเข้า 4 หมวดใหญ่ และเพิ่มหมวดย่อยให้ครบตามรายงานของร้าน
--
-- รันต่อจาก release-0095.sql
--
-- ปลอดภัยเมื่อรันซ้ำ: add column if not exists, insert … on conflict do nothing,
-- update ที่เขียนค่าเดิมทับ
--
-- ร้านส่งตัวอย่างรายงานการเงินรายเดือนที่ใช้อยู่มาให้ (LP 2569-09, 1 ธ.ค. 2569)
-- รายงานนั้นแบ่งค่าใช้จ่ายเป็น 4 หมวดใหญ่ แต่ละหมวดมีหมวดย่อย และคิด % ของ
-- ยอดขายให้ทุกหมวดใหญ่ ระบบมีหมวดค่าใช้จ่ายอยู่ 5 ค่า เรียงเฉย ๆ ไม่มีหมวดใหญ่
--
-- ร้านตอบ 1 ธ.ค. 2569: "เพิ่มให้ครบ 19 บรรทัดตามรายงานเลย"
--
-- ━━ ทำไมเก็บหมวดใหญ่ไว้ที่ตัวเลือก ไม่ใช่เดาจากชื่อ ━━
--
-- รายงานจะจับ "ค่าไฟฟ้า" เข้าหมวดสาธารณูปโภคจากชื่อก็ได้ จนกว่าจะมีคนเพิ่ม
-- "ค่าไฟสำนักงานใหญ่" แล้วมันเงียบ ๆ ไปอยู่ผิดหมวด โดยไม่มีอะไรฟ้อง
--
-- `group_name` อยู่บนตัวเลือกเอง คนที่เพิ่มหมวดใหม่จึงต้องบอกว่ามันอยู่หมวดใหญ่
-- ไหน และหมวดที่ยังไม่ได้บอก จะไปรวมอยู่ท้ายรายงานในกลุ่ม "อื่น ๆ" ให้เห็น
-- ไม่ใช่หายไป
--
-- ━━ ของเก่าไม่ถูกแตะ ━━
--
-- ห้าหมวดเดิม (ค่าเช่า / ค่าน้ำ-ไฟ / เงินเดือน / ค่าวัสดุสิ้นเปลือง / การตลาด)
-- ยังอยู่ชื่อเดิมทุกค่า เพราะรายการค่าใช้จ่ายที่คีย์ไว้แล้วอ้างชื่อพวกนี้อยู่
-- การเปลี่ยนชื่อ = ค่าใช้จ่ายเก่าหลุดหมวดทันที มีแต่การใส่หมวดใหญ่ให้
--
-- `ค่าน้ำ-ไฟ` เป็นหมวดเดียวที่รายงานแยกเป็นสองบรรทัด (ค่าไฟฟ้า / ค่าน้ำประปา)
-- ของเก่าแยกย้อนหลังให้ไม่ได้ เพราะไม่มีใครรู้ว่าบิลไหนเป็นน้ำเป็นไฟ มันจึงอยู่
-- ต่อเป็นบรรทัดของตัวเองในหมวดเดียวกัน และจะค่อย ๆ หายไปเองเมื่อไม่มีคนเลือก

set search_path = pos, public, extensions;

alter table option_lists
  add column if not exists group_name text not null default '';

comment on column option_lists.group_name is
  'หมวดใหญ่ที่ตัวเลือกนี้ไปรวมอยู่ในรายงาน — ว่าง = ยังไม่จัดหมวด (0096). ใช้กับ expense_categories เป็นที่แรก.';

-- ━━ หมวดย่อยทั้งหมด พร้อมหมวดใหญ่ ━━
--
-- sort_order เรียงตามลำดับในรายงานของร้าน ไม่ใช่ตามตัวอักษร — คนที่เปิดฟอร์ม
-- ค่าใช้จ่ายกับคนที่อ่านรายงาน เป็นคนเดียวกัน และเห็นลำดับเดียวกันแล้วหาเร็วกว่า
insert into option_lists (list_key, value, shop_id, sort_order, group_name) values
  -- 1. ต้นทุนขาย — ของที่ซื้อเข้าสต็อก ไม่ใช่ต้นทุนของที่ขายไป (ดู 0027)
  ('expense_categories', 'ซื้อฟิล์มกรองแสง',        null, 101, 'ต้นทุนขาย'),
  ('expense_categories', 'ซื้อฟิล์มกันรอย',          null, 102, 'ต้นทุนขาย'),
  ('expense_categories', 'ซื้อเครื่องเสียง',         null, 103, 'ต้นทุนขาย'),
  -- 2. ค่าใช้จ่ายบุคลากร
  ('expense_categories', 'ค่าคอมฯ พนักงาน',          null, 202, 'ค่าใช้จ่ายบุคลากร'),
  ('expense_categories', 'สมทบประกันสังคม',          null, 203, 'ค่าใช้จ่ายบุคลากร'),
  ('expense_categories', 'สวัสดิการพนักงาน',         null, 204, 'ค่าใช้จ่ายบุคลากร'),
  -- 3. ค่าใช้จ่ายในการดำเนินงาน/สาธารณูปโภค
  ('expense_categories', 'ค่าไฟฟ้า',                 null, 302, 'ค่าดำเนินงาน/สาธารณูปโภค'),
  ('expense_categories', 'ค่าน้ำประปา',              null, 303, 'ค่าดำเนินงาน/สาธารณูปโภค'),
  ('expense_categories', 'ค่าอินเทอร์เน็ต',          null, 304, 'ค่าดำเนินงาน/สาธารณูปโภค'),
  ('expense_categories', 'ค่าโทรศัพท์',              null, 305, 'ค่าดำเนินงาน/สาธารณูปโภค'),
  -- 4. ค่าใช้จ่ายบริหาร
  ('expense_categories', 'ค่าธรรมเนียม',             null, 401, 'ค่าใช้จ่ายบริหาร'),
  ('expense_categories', 'วัสดุ/อุปกรณ์สำนักงาน',    null, 403, 'ค่าใช้จ่ายบริหาร'),
  ('expense_categories', 'วัสดุ/อุปกรณ์เครื่องมือช่าง', null, 404, 'ค่าใช้จ่ายบริหาร'),
  ('expense_categories', 'ซ่อมแซมอาคาร/เครื่องมือ',  null, 405, 'ค่าใช้จ่ายบริหาร'),
  ('expense_categories', 'ขนส่ง/ไปรษณีย์',           null, 407, 'ค่าใช้จ่ายบริหาร'),
  ('expense_categories', 'จ้างอื่น',                 null, 408, 'ค่าใช้จ่ายบริหาร'),
  ('expense_categories', 'ค่าภาษี (ณ ที่จ่าย)',      null, 409, 'ค่าใช้จ่ายบริหาร')
on conflict do nothing;

-- ━━ ห้าหมวดเดิม: ใส่หมวดใหญ่ให้ ไม่เปลี่ยนชื่อ ━━
update option_lists set group_name = 'ค่าใช้จ่ายบุคลากร', sort_order = 201
  where list_key = 'expense_categories' and value = 'เงินเดือน' and shop_id is null;
update option_lists set group_name = 'ค่าดำเนินงาน/สาธารณูปโภค', sort_order = 301
  where list_key = 'expense_categories' and value = 'ค่าเช่า' and shop_id is null;
-- บรรทัดที่รายงานแยกเป็นสองอัน — ของเก่ายังต้องมีที่อยู่ ดูหัวไฟล์
update option_lists set group_name = 'ค่าดำเนินงาน/สาธารณูปโภค', sort_order = 306
  where list_key = 'expense_categories' and value = 'ค่าน้ำ-ไฟ' and shop_id is null;
update option_lists set group_name = 'ค่าใช้จ่ายบริหาร', sort_order = 402
  where list_key = 'expense_categories' and value = 'ค่าวัสดุสิ้นเปลือง' and shop_id is null;
update option_lists set group_name = 'ค่าใช้จ่ายบริหาร', sort_order = 406
  where list_key = 'expense_categories' and value = 'การตลาด' and shop_id is null;

insert into supabase_migrations.schema_migrations(version, name) values ('0096', 'expense_category_groups') on conflict (version) do nothing;
