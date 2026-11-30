-- supabase/merge-duplicate-categories.sql
--
-- รวมชนิดสินค้าที่ซ้ำกัน: บริการ → งานบริการ · ลำโพง → เครื่องเสียง
--
-- ร้านยืนยัน 30 พ.ย. 2569 ว่าสองคู่นี้คือของเดียวกัน และให้ใช้ชื่อ "งานบริการ"
-- กับ "เครื่องเสียง" เป็นตัวหลัก
--
-- ━━ ทำไมไม่ใช่แค่ update ตารางสินค้า ━━
--
-- ชื่อชนิดสินค้าไม่ได้ถูกเก็บไว้ที่เดียว มันถูกเก็บเป็น "ข้อความ" ไว้แปดที่
-- และบางที่เป็น "คีย์" ของ jsonb ไม่ใช่ค่าในคอลัมน์ การแก้แค่ตารางสินค้าจะทำให้
-- ชื่อช่าง หมายเหตุ และกฎค่าคอมของหมวดเก่า กลายเป็นของกำพร้าที่ไม่มีหน้าไหน
-- อ่านเจออีกเลย — หายเงียบ ๆ โดยไม่มีอะไรฟ้อง
--
--   1. option_lists                       รายการตัวเลือกที่ร้านดูแลเอง
--   2. stock.category                     ทะเบียนสินค้า
--   3. ticket_items.category              บรรทัดสินค้าในใบงาน (ของเก่าด้วย)
--   4. tickets.tech_by_category           ช่างที่รับผิดชอบ — คีย์ของ jsonb
--   5. tickets.extras.__meta.notesByCategory  หมายเหตุรายหมวด — คีย์ของ jsonb
--   6. tickets.extras.แก้งาน.category      หมวดที่งานแก้นั้นเป็นของ
--   7. commission_rules.category          กฎค่าคอมมิชชั่น
--   8. film_price_matrix.category         ตารางราคาฟิล์ม
--
-- ━━ ที่ไม่แตะ ━━
--
-- `expenses.category` กับ `money_transfers.fee_category` เป็นหมวด "ค่าใช้จ่าย"
-- คนละชุดกับชนิดสินค้า บังเอิญชื่อคอลัมน์เหมือนกันเท่านั้น
--
-- ปลอดภัยเมื่อรันซ้ำ: รอบสองไม่เหลือชื่อเก่าให้แก้ ทุกคำสั่งจึงกระทบ 0 แถว
-- ไม่มีการลบข้อมูล มีแต่การเปลี่ยนชื่อและรวมของที่ชนกัน

set search_path = pos, public, extensions;

do $$
declare
  -- คู่ที่จะรวม: [ชื่อเก่า, ชื่อที่ใช้ต่อ]
  v_pairs text[][] := array[['บริการ', 'งานบริการ'], ['ลำโพง', 'เครื่องเสียง']];
  v_from text;
  v_to text;
  v_n int;
  i int;
begin
  for i in 1 .. array_length(v_pairs, 1) loop
    v_from := v_pairs[i][1];
    v_to := v_pairs[i][2];

    -- 2. ทะเบียนสินค้า
    update stock set category = v_to where category = v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: สินค้า % รายการ', v_from, v_to, v_n;

    -- 3. บรรทัดสินค้าในใบงาน รวมของเก่าที่ปิดไปแล้ว
    --    ใบงานเก่าต้องอ่านได้เหมือนเดิม — ชื่อที่เปลี่ยนคือชื่อของสิ่งเดียวกัน
    --    ไม่ใช่การแก้ว่าขายอะไรไป
    update ticket_items set category = v_to where category = v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: บรรทัดในใบงาน % รายการ', v_from, v_to, v_n;

    /*
      4. ช่างที่รับผิดชอบ — คีย์ของ jsonb

      ใบที่มีทั้งสองคีย์ ต้องรวมรายชื่อช่างเข้าด้วยกัน ไม่ใช่ให้คีย์หนึ่งทับ
      อีกคีย์ — ช่างที่หายไปจากใบงาน คือค่าคอมที่หายไปด้วย
    */
    update tickets t
       set tech_by_category =
             (t.tech_by_category - v_from)
             || jsonb_build_object(
                  v_to,
                  coalesce(
                    (select jsonb_agg(distinct x)
                       from jsonb_array_elements_text(
                              coalesce(t.tech_by_category -> v_to, '[]'::jsonb)
                              || coalesce(t.tech_by_category -> v_from, '[]'::jsonb)
                            ) as e(x)),
                    '[]'::jsonb
                  )
                )
     where t.tech_by_category ? v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: ช่างในใบงาน % ใบ', v_from, v_to, v_n;

    /*
      5. หมายเหตุรายหมวด — คีย์ของ jsonb ที่ซ้อนอยู่ใน extras.__meta

      ใบที่มีหมายเหตุทั้งสองหมวด เอามาต่อกันคั่นด้วยเว้นวรรค ไม่ใช่ทิ้งอันหนึ่ง
      — ข้อความที่ช่างพิมพ์ไว้ ไม่ควรหายเพราะการเปลี่ยนชื่อหมวด
    */
    update tickets t
       set extras = jsonb_set(
             t.extras,
             '{__meta,notesByCategory}'::text[],
             ((t.extras -> '__meta' -> 'notesByCategory') - v_from)
             || jsonb_build_object(
                  v_to,
                  btrim(
                    coalesce(t.extras -> '__meta' -> 'notesByCategory' ->> v_to, '')
                    || ' '
                    || coalesce(t.extras -> '__meta' -> 'notesByCategory' ->> v_from, '')
                  )
                )
           )
     where (t.extras -> '__meta' -> 'notesByCategory') ? v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: หมายเหตุรายหมวด % ใบ', v_from, v_to, v_n;

    -- 6. หมวดที่งานแก้นั้นเป็นของ — เป็น "ค่า" ไม่ใช่คีย์
    update tickets t
       set extras = jsonb_set(t.extras, '{แก้งาน,category}'::text[], to_jsonb(v_to))
     where t.extras -> 'แก้งาน' ->> 'category' = v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: งานแก้ที่ผูกกับหมวดนี้ % ใบ', v_from, v_to, v_n;

    -- 7. กฎค่าคอมมิชชั่น
    update commission_rules set category = v_to where category = v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: กฎค่าคอม % ข้อ', v_from, v_to, v_n;

    /*
      8. ตารางราคาฟิล์ม — มีดัชนีห้ามซ้ำ (category, product, ตำแหน่ง, ประเภทรถ)

      แถวของหมวดเก่าที่ย้ายแล้วจะชนกับแถวที่มีอยู่ของหมวดใหม่ ให้ทิ้งแถวของ
      หมวดเก่า: ราคาที่ร้านตั้งไว้ใต้ชื่อที่จะใช้ต่อ คือราคาที่ร้านใช้อยู่จริง
    */
    delete from film_price_matrix old
     where old.category = v_from
       and exists (
         select 1 from film_price_matrix keep
          where keep.category = v_to
            and keep.product = old.product
            and keep."position" = old."position"
            and keep.car_type = old.car_type
            and keep.shop_id is not distinct from old.shop_id
       );
    get diagnostics v_n = row_count;
    if v_n > 0 then
      raise notice '% → %: ราคาฟิล์มที่ซ้ำกับของเดิม ถูกทิ้ง % แถว', v_from, v_to, v_n;
    end if;

    update film_price_matrix set category = v_to where category = v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: ราคาฟิล์ม % แถว', v_from, v_to, v_n;

    /*
      1. รายการตัวเลือก — ทำท้ายสุด

      ถ้าลบชื่อเก่าออกก่อน แล้วคำสั่งใดคำสั่งหนึ่งข้างบนพัง จะเหลือสินค้าที่
      อยู่ในหมวดที่ไม่มีในรายการตัวเลือกอีกแล้ว
    */
    insert into option_lists (list_key, value, shop_id, sort_order)
    select 'product_categories', v_to, null,
           (select coalesce(max(sort_order), 0) + 1 from option_lists where list_key = 'product_categories')
     where not exists (
       select 1 from option_lists
        where list_key = 'product_categories' and value = v_to and shop_id is null
     );

    delete from option_lists where list_key = 'product_categories' and value = v_from;
    get diagnostics v_n = row_count;
    raise notice '% → %: ลบออกจากรายการตัวเลือก % แถว', v_from, v_to, v_n;
  end loop;
end $$;

-- ตรวจผล: ไม่ควรเหลือชื่อเก่าที่ไหนเลย
select 'option_lists' as "ที่", count(*) as "เหลือ"
  from option_lists where list_key = 'product_categories' and value in ('บริการ', 'ลำโพง')
union all
select 'stock', count(*) from stock where category in ('บริการ', 'ลำโพง')
union all
select 'ticket_items', count(*) from ticket_items where category in ('บริการ', 'ลำโพง')
union all
select 'tech_by_category', count(*) from tickets
 where tech_by_category ? 'บริการ' or tech_by_category ? 'ลำโพง'
union all
select 'notesByCategory', count(*) from tickets
 where extras -> '__meta' -> 'notesByCategory' ? 'บริการ'
    or extras -> '__meta' -> 'notesByCategory' ? 'ลำโพง'
union all
select 'extras.แก้งาน', count(*) from tickets
 where extras -> 'แก้งาน' ->> 'category' in ('บริการ', 'ลำโพง')
union all
select 'commission_rules', count(*) from commission_rules where category in ('บริการ', 'ลำโพง')
union all
select 'film_price_matrix', count(*) from film_price_matrix where category in ('บริการ', 'ลำโพง');

/*
  กฎค่าคอมที่ชื่อซ้ำกันหลังรวม — ไม่ได้ลบให้ เพราะการลบกฎค่าคอมเงียบ ๆ แย่กว่า
  การเหลือไว้ให้คนเห็น ถ้ามีแถวขึ้นมา ให้ไปดูที่หน้าค่าคอมมิชชั่นแล้วลบตัวที่
  ไม่ใช้เอง
*/
select category as "ชนิดสินค้า", name as "ชื่อกฎ", coalesce(shop_id, '(ทุกสาขา)') as "สาขา",
       count(*) as "จำนวนกฎที่ซ้ำกัน"
  from commission_rules
 where category in ('งานบริการ', 'เครื่องเสียง')
 group by 1, 2, 3
having count(*) > 1;
