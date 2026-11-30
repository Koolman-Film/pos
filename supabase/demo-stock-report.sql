-- supabase/demo-stock-report.sql
--
-- ข้อมูลตัวอย่างสำหรับ "ดูหน้าตารายงานสต็อก" — ไม่ใช่ข้อมูลจริง ไม่ต้องรันตอนขึ้นระบบ
--
-- มีไว้ให้ร้านเห็นภาพว่ารายงานหน้าตาเป็นยังไงเมื่อมีข้อมูลครบทุกแบบ: ฟิล์มที่
-- ขายเป็นม้วน ฟิล์มที่ขายเป็นตารางฟุต งานแก้ที่กรอกไว้ การปรับสต็อก และการ
-- เบิกใช้ในร้าน
--
-- ลบออกทั้งหมดได้ด้วย supabase/demo-stock-report-undo.sql
set search_path = pos, public, extensions;

-- ฟิล์มสองแบบ: ขายเป็นม้วน (มีขนาดท้ายชื่อ) และขายเป็นตารางฟุต
insert into stock (sku, name, short_name, category, shop_id, qty, min_qty, cost, sell_price, unit_size, unit_label)
values
  ('DEMO-FLM-3M60', 'ฟิล์ม 3M Crystalline 60% (250)', '3M-CR60', 'ฟิล์มกรองแสง', 'cm', 0, 2, 9000, 18000, 0, ''),
  ('DEMO-FLM-UV80', '(ตรฟ.) ฟิล์ม FINNIX UV Guard 80%', 'UV80', 'ฟิล์มกรองแสง', 'cm', 0, 100, 45, 95, 0, ''),
  ('DEMO-FLM-TPU',  'ฟิล์มกันรอย TPU Premium (150)', 'TPU-PM', 'ฟิล์มกันรอย', 'cm', 0, 1, 12000, 26000, 0, ''),
  ('DEMO-FLM-CER',  '(ตรฟ.) ฟิล์ม Ceramic 40%', 'CER40', 'ฟิล์มกรองแสง', 'cm', 0, 100, 38, 80, 0, '')
on conflict (sku) do nothing;

-- ใบงานสำหรับให้ "จำนวนคัน" มีที่มา และให้งานแก้มีที่เกาะ
insert into tickets (id, shop_id, customer_name, phone, plate, car_type, brand, model, color,
                     service_type, status, booking_channel, drop_off_date, pickup_date, extras)
values
  ('JT-CM-D001', 'cm', 'คุณ ก (ตัวอย่าง)', '0800000001', '1กก 1111', 'เก๋งเล็ก', 'Toyota', 'Yaris', 'ขาว',
   '', 'ส่งมอบแล้ว', 'Walk-in', '2026-11-04T09:00:00+07', '2026-11-04T17:00:00+07', '{}'),
  ('JT-CM-D002', 'cm', 'คุณ ข (ตัวอย่าง)', '0800000002', '2กก 2222', 'SUV เล็ก', 'Honda', 'CR-V', 'ดำ',
   '', 'ส่งมอบแล้ว', 'Walk-in', '2026-11-09T09:00:00+07', '2026-11-09T17:00:00+07', '{}'),
  ('JT-CM-D003', 'cm', 'คุณ ค (ตัวอย่าง)', '0800000003', '3กก 3333', 'เก๋งใหญ่', 'BMW', '320d', 'เทา',
   '', 'ส่งมอบแล้ว', 'Walk-in', '2026-11-14T09:00:00+07', '2026-11-14T17:00:00+07',
   '{"แก้งาน": {"checked": true, "detail": "ฟิล์มบานหน้าเป็นฟอง ตัดใหม่", "receivedAt": "2026-11-20", "deliveredAt": "2026-11-20"}}'),
  ('JT-CM-D004', 'cm', 'คุณ ง (ตัวอย่าง)', '0800000004', '4กก 4444', 'กระบะแคป(2ประตู)', 'Isuzu', 'D-Max', 'เงิน',
   '', 'ส่งมอบแล้ว', 'Walk-in', '2026-11-22T09:00:00+07', '2026-11-22T17:00:00+07', '{}')
on conflict (id) do nothing;

insert into ticket_items (ticket_id, category, booked, booked_price, sold, sold_price, actual_qty, rework_qty)
values
  ('JT-CM-D001', 'ฟิล์มกรองแสง', '', 0, '(ตรฟ.) ฟิล์ม FINNIX UV Guard 80%', 12000, '{}', '{}'),
  ('JT-CM-D002', 'ฟิล์มกันรอย',  '', 0, 'ฟิล์มกันรอย TPU Premium (150)',      26000, '{}', '{}'),
  -- ใบงานแก้: ตัดไป 95 ตร.ฟ. ในนั้นเป็นของงานแก้ 25
  ('JT-CM-D003', 'ฟิล์มกรองแสง', '', 0, '(ตรฟ.) ฟิล์ม Ceramic 40%',           9500,
   '{"(ตรฟ.) ฟิล์ม Ceramic 40%": 95}', '{"(ตรฟ.) ฟิล์ม Ceramic 40%": 25}'),
  ('JT-CM-D004', 'ฟิล์มกรองแสง', '', 0, 'ฟิล์ม 3M Crystalline 60% (250)',     18000, '{}', '{}')
on conflict do nothing;

-- รับเข้า แล้วค่อยตัดใช้ — qty_before/qty_after เดินต่อกันเหมือนของจริง
do $$
declare
  v_3m   bigint := (select id from stock where sku = 'DEMO-FLM-3M60');
  v_uv   bigint := (select id from stock where sku = 'DEMO-FLM-UV80');
  v_tpu  bigint := (select id from stock where sku = 'DEMO-FLM-TPU');
  v_cer  bigint := (select id from stock where sku = 'DEMO-FLM-CER');
begin
  delete from stock_movements where moved_by_name = 'ตัวอย่าง';

  insert into stock_movements (stock_id, item_name, shop_id, kind, document_id, change, qty_before, qty_after, cost_total, note, moved_at, moved_by_name)
  values
    -- ยกมาต้นเดือน (รับเข้าวันที่ 1)
    (v_3m,  'ฟิล์ม 3M Crystalline 60% (250)',   'cm', 'รับเข้า', 'INV-6911-01',  6,   0,   6, 54000, '', '2026-11-01T09:00:00+07', 'ตัวอย่าง'),
    (v_uv,  '(ตรฟ.) ฟิล์ม FINNIX UV Guard 80%', 'cm', 'รับเข้า', 'INV-6911-01', 900,  0, 900, 40500, '', '2026-11-01T09:00:00+07', 'ตัวอย่าง'),
    (v_tpu, 'ฟิล์มกันรอย TPU Premium (150)',    'cm', 'รับเข้า', 'INV-6911-01',  3,   0,   3, 36000, '', '2026-11-01T09:00:00+07', 'ตัวอย่าง'),
    (v_cer, '(ตรฟ.) ฟิล์ม Ceramic 40%',         'cm', 'รับเข้า', 'INV-6911-01', 400,  0, 400, 15200, '', '2026-11-01T09:00:00+07', 'ตัวอย่าง'),

    -- ใบงานตัดของ
    (v_uv,  '(ตรฟ.) ฟิล์ม FINNIX UV Guard 80%', 'cm', 'ใบงาน', 'JT-CM-D001', -140, 900, 760, 6300, '', '2026-11-04T15:00:00+07', 'ตัวอย่าง'),
    (v_tpu, 'ฟิล์มกันรอย TPU Premium (150)',    'cm', 'ใบงาน', 'JT-CM-D002',   -1,   3,   2, 12000, '', '2026-11-09T15:00:00+07', 'ตัวอย่าง'),
    (v_cer, '(ตรฟ.) ฟิล์ม Ceramic 40%',         'cm', 'ใบงาน', 'JT-CM-D003',  -70, 400, 330, 2660, '', '2026-11-14T15:00:00+07', 'ตัวอย่าง'),
    -- รถคันเดิมกลับมาแก้ ตัดเพิ่มอีก 25 ตร.ฟ. (ใบเดียวกัน จึงยังเป็นรถคันเดียว)
    (v_cer, '(ตรฟ.) ฟิล์ม Ceramic 40%',         'cm', 'ใบงาน', 'JT-CM-D003',  -25, 330, 305, 950,  '', '2026-11-20T11:00:00+07', 'ตัวอย่าง'),
    (v_3m,  'ฟิล์ม 3M Crystalline 60% (250)',   'cm', 'ใบงาน', 'JT-CM-D004',   -1,   6,   5, 9000, '', '2026-11-22T15:00:00+07', 'ตัวอย่าง'),

    -- รับเข้ารอบสอง และการนับสต็อกที่พบว่าหายไปนิดหน่อย
    (v_uv,  '(ตรฟ.) ฟิล์ม FINNIX UV Guard 80%', 'cm', 'รับเข้า',   'INV-6911-02', 300, 760, 1060, 13500, '', '2026-11-18T10:00:00+07', 'ตัวอย่าง'),
    (v_uv,  '(ตรฟ.) ฟิล์ม FINNIX UV Guard 80%', 'cm', 'ใบงาน',    'JT-CM-D004', -220, 1060, 840, 9900, '', '2026-11-22T16:00:00+07', 'ตัวอย่าง'),
    (v_cer, '(ตรฟ.) ฟิล์ม Ceramic 40%',         'cm', 'ปรับสต็อก', '',            -5, 305,  300, 0,    'นับสต็อกสิ้นเดือน', '2026-11-28T18:00:00+07', 'ตัวอย่าง'),
    -- เบิกไปใช้ในร้าน (ไม่ใช่รถลูกค้า จึงไม่นับเป็นคัน)
    (v_cer, '(ตรฟ.) ฟิล์ม Ceramic 40%',         'cm', 'เบิกใช้',   'WD-DEMO',   -220, 300,   80, 8360, 'ติดกระจกหน้าร้าน', '2026-11-29T10:00:00+07', 'ตัวอย่าง');

  -- ยอดคงเหลือให้ตรงกับแถวสุดท้ายของแต่ละตัว
  update stock set qty = 5    where id = v_3m;
  update stock set qty = 840  where id = v_uv;
  update stock set qty = 2    where id = v_tpu;
  update stock set qty = 80   where id = v_cer;  -- ต่ำกว่า 100 ตร.ฟ. → ให้เบิก
end $$;

select s.name, s.qty from stock s where s.sku like 'DEMO-%' order by s.name;
