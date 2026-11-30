-- supabase/demo-stock-report-undo.sql
--
-- ลบข้อมูลตัวอย่างของ demo-stock-report.sql ออกให้หมด
--
-- ปลอดภัยเมื่อรันซ้ำ และไม่แตะข้อมูลจริง — ทุกเงื่อนไขผูกกับเครื่องหมายของ
-- ข้อมูลตัวอย่างเท่านั้น (ชื่อผู้บันทึก 'ตัวอย่าง', sku ขึ้นต้น DEMO-,
-- เลขใบงานขึ้นต้น JT-CM-D00)

set search_path = pos, public, extensions;

delete from stock_movement_batches
 where movement_id in (select id from stock_movements where moved_by_name = 'ตัวอย่าง');
delete from stock_movements where moved_by_name = 'ตัวอย่าง';
delete from stock_batches where stock_id in (select id from stock where sku like 'DEMO-%');

delete from ticket_item_positions
 where ticket_item_id in (select id from ticket_items where ticket_id like 'JT-CM-D00%');
delete from ticket_items where ticket_id like 'JT-CM-D00%';
delete from ticket_payments where ticket_id like 'JT-CM-D00%';
delete from ticket_status_history where ticket_id like 'JT-CM-D00%';
delete from tickets where id like 'JT-CM-D00%';

delete from stock where sku like 'DEMO-%';

select
  (select count(*) from stock where sku like 'DEMO-%') demo_products,
  (select count(*) from stock_movements where moved_by_name = 'ตัวอย่าง') demo_movements,
  (select count(*) from tickets where id like 'JT-CM-D00%') demo_tickets;
