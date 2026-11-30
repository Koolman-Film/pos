-- supabase/release-0091.sql
--
-- ของที่ใช้ไปกับงานแก้ แยกออกจากของที่ใช้ตอนงานแรก
--
-- รันต่อจาก release-0090.sql
--
-- ปลอดภัยเมื่อรันซ้ำ: add column if not exists, drop function if exists,
-- create or replace function
--
-- ร้านขอรายงานสต็อกที่แยก "ใช้ปกติ / งานแก้ไข" (30 พ.ย. 2569) แต่ระบบไม่เคย
-- บันทึกไว้ว่าฟิล์มที่ตัดไปกี่ตารางฟุตเป็นของงานไหน มันรู้แค่ว่าใบงานใบนี้
-- ติ๊ก "แก้งาน" ไว้หรือเปล่า ซึ่งเป็นธงของทั้งใบ
--
-- ทางเลือกที่ไม่เลือก: เดาเอาจากธงนั้น — ใบที่ติ๊กแก้งานก็นับเป็นงานแก้ทั้งใบ
-- ซึ่งจะนับฟิล์มของงานแรกเป็นงานแก้ไปด้วย ตัวเลขฝั่งงานแก้จึงสูงกว่าความจริง
-- เสมอ และยิ่งสูงมากกับใบที่งานแรกใหญ่ รายงานที่ตัวเลขผิดทางเดียวตลอด คือ
-- รายงานที่คนเลิกใช้ภายในเดือนเดียว
--
-- อีกทางที่ไม่เลือก: แยกด้วยวันที่ (ของที่ตัดหลังวันรับงานแก้ = งานแก้) ซึ่ง
-- พังทันทีกับใบที่ช่างกรอก "ใช้จริง" ครั้งเดียวตอนปิดงาน — ซึ่งเป็นวิธีที่ใช้
-- กันอยู่จริง ทุกอย่างจะไปกองอยู่ฝั่งงานแก้
--
-- ร้านเลือกให้ช่างกรอกเอง (30 พ.ย. 2569) — เป็นตัวเลขเดียวที่ถูกจริง
--
-- รูปร่างเดียวกับ `actual_qty` ทุกอย่าง: แมปจากชื่อสินค้าไปหาจำนวน ในหน่วยที่
-- ขาย (ม้วนสำหรับฟิล์มม้วน, ตร.ฟ. สำหรับฟิล์มที่ขายเป็นตารางฟุต) เพราะสองช่อง
-- นี้ถูกกรอกคู่กันและถูกอ่านคู่กัน การเก็บคนละหน่วยคือการเชิญให้ลืมหาร
--
-- เป็น "ส่วนหนึ่งของ" ไม่ใช่ "เพิ่มจาก" — ช่างกรอก `actual_qty` เป็นยอดรวมที่
-- ตัดไปจริงทั้งหมดเหมือนเดิม แล้วบอกว่าในนั้นเป็นของงานแก้เท่าไหร่ สต็อกจึงยัง
-- เดินตาม `actual_qty` ตัวเดียวเหมือนก่อน 0091 ทุกประการ ไม่มีการตัดสต็อกซ้ำ

set search_path = pos, public, extensions;

alter table ticket_items
  add column if not exists rework_qty jsonb not null default '{}'::jsonb;

comment on column ticket_items.rework_qty is
  'ในจำนวนที่ใช้จริง เป็นของงานแก้เท่าไหร่ — แมปชื่อสินค้า → จำนวน หน่วยเดียวกับ actual_qty (0091). ว่าง = ไม่มีงานแก้.';

-- ---------------------------------------------------------------------------
-- 1. ด่านล็อกของรายการสินค้า รับคอลัมน์นี้เพิ่ม
-- ---------------------------------------------------------------------------
/*
  0073's body with `rework_qty` on the list.

  เหตุผลเดียวกับที่ `actual_qty` อยู่บนรายการนั้นอยู่แล้ว (0066): การล็อกมีไว้
  กันยอดขายกับค่าคอมมิชชั่นเปลี่ยน ส่วนของที่ช่างใช้ไปจริงกับการแยกว่าเป็นของ
  งานแก้เท่าไหร่ ไม่ขยับเงินสักบาท และเป็นสิ่งที่ช่างกรอกหลังปิดงานเป็นปกติ
*/
create or replace function enforce_ticket_item_lock()
returns trigger
language plpgsql
security invoker
set search_path = pos
as $$
begin
  if exists (select 1 from tickets where id = new.ticket_id and locked)
     and not current_user_can('list.unlock') then
    if to_jsonb(new) - 'actual_qty' - 'finnix_doc_no' - 'rework_qty'
       = to_jsonb(old) - 'actual_qty' - 'finnix_doc_no' - 'rework_qty' then
      return new;
    end if;
    raise exception 'ใบงานนี้ปิดงานแล้วและถูกล็อก แก้ไขรายการสินค้าไม่ได้ (ต้องให้แอดมินปลดล็อกก่อน)'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. หน้าช่างบันทึกได้
-- ---------------------------------------------------------------------------
/*
  `p_rework_qty` มีค่าตั้งต้น จึงเรียกแบบสี่พารามิเตอร์เหมือนเดิมได้.

  ลำดับการขึ้นระบบคือรัน SQL ก่อน แล้วค่อยอัปเดตแอป ระหว่างนั้นแอปรุ่นเก่ายัง
  เรียกด้วยสี่ตัวอยู่ — ถ้าไม่มีค่าตั้งต้น หน้าช่างจะบันทึกไม่ได้ทั้งช่วงนั้น

  ตัวเก่าถูก drop ทิ้ง ไม่ใช่ปล่อยไว้: สองตัวที่ชื่อเดียวกันและเรียกด้วยสี่ตัว
  ได้ทั้งคู่ คือการเรียกที่กำกวม PostgreSQL จะปฏิเสธเอง
*/
drop function if exists save_ticket_tech(text, jsonb, jsonb, jsonb);

create or replace function save_ticket_tech(
  p_ticket_id text,
  p_extras jsonb,
  p_tech_by_category jsonb,
  p_actual_qty jsonb,
  p_rework_qty jsonb default '[]'::jsonb
)
returns void
language plpgsql
security invoker
set search_path = pos
as $$
declare
  v_items bigint;
  v_given int;
begin
  select count(*) into v_items from ticket_items where ticket_id = p_ticket_id;
  v_given := jsonb_array_length(coalesce(p_actual_qty, '[]'::jsonb));

  if v_given <> v_items then
    raise exception 'รายการสินค้าในใบงานเปลี่ยนไปแล้ว กรุณาเปิดใบงานใหม่แล้วบันทึกอีกครั้ง'
      using errcode = '55000';
  end if;

  update tickets
     set extras           = coalesce(p_extras, '{}'::jsonb),
         tech_by_category = coalesce(p_tech_by_category, '{}'::jsonb)
   where id = p_ticket_id;
  if not found then
    raise exception 'ไม่พบใบงานนี้' using errcode = 'P0002';
  end if;

  /*
    งานแก้ไม่ถูกบังคับให้ส่งมาครบเท่าจำนวนรายการ.

    แอปรุ่นเก่าไม่ส่งมาเลย บรรทัดที่ไม่มีคู่จึงใช้ค่าเดิมของตัวเอง ไม่ใช่ถูก
    ล้างเป็นว่าง — ไม่งั้นการกดบันทึกจากแอปรุ่นเก่าจะลบตัวเลขงานแก้ที่กรอกไว้
    แล้วทิ้งเงียบ ๆ
  */
  with ord as (
    select id, row_number() over (order by id) as seq
      from ticket_items
     where ticket_id = p_ticket_id
  ), given as (
    select value, n
      from jsonb_array_elements(coalesce(p_actual_qty, '[]'::jsonb)) with ordinality as e(value, n)
  ), rework as (
    select value, n
      from jsonb_array_elements(coalesce(p_rework_qty, '[]'::jsonb)) with ordinality as e(value, n)
  )
  update ticket_items i
     set actual_qty = coalesce(given.value, '{}'::jsonb),
         rework_qty = coalesce(rework.value, i.rework_qty, '{}'::jsonb)
    from ord
    join given on given.n = ord.seq
    left join rework on rework.n = ord.seq
   where i.id = ord.id;
end;
$$;

revoke all on function save_ticket_tech(text, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function save_ticket_tech(text, jsonb, jsonb, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. หน้าใบงานบันทึกได้
-- ---------------------------------------------------------------------------
/*
  ตัวเดิมของ 0089 ทั้งดุ้น เพิ่มแค่ `rework_qty` ในคำสั่ง insert สองบรรทัด —
  ด่านล็อก, การปฏิเสธ uid ซ้ำ, การคืนวันที่เดิมของ uid (0060) และรูปร่างของ
  attachments ยังเป็นของเดิมทุกตัวอักษร ไม่ได้พิมพ์ขึ้นใหม่
*/
create or replace function save_ticket_children(
  p_ticket_id text,
  p_items jsonb,
  p_payments jsonb
)
returns void
language plpgsql
security invoker
set search_path = pos
as $$
declare
  v_item jsonb;
  v_item_id bigint;
  v_prior_paid jsonb;
  v_dupe_count int;
  v_net numeric;
  v_finnix numeric;
begin
  if exists (select 1 from tickets where id = p_ticket_id and locked)
     and not current_user_can('list.unlock') then
    raise exception 'ใบงานนี้ปิดงานแล้วและถูกล็อก แก้ไขไม่ได้ (ต้องให้แอดมินปลดล็อกก่อน)'
      using errcode = '42501';
  end if;

  -- uid ซ้ำใน payload เดียวกันไม่ใช่การพิมพ์ผิดของผู้ใช้ — หน้าจอสร้าง uid ใหม่
  -- ทุกครั้งที่กดเพิ่มรายการ ถ้าซ้ำแปลว่า payload ถูกแก้มา จึงปฏิเสธทั้งชุด
  select count(*) into v_dupe_count
    from (
      select pay->>'uid' as uid
        from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) as pay
       where coalesce(pay->>'uid', '') <> ''
       group by 1
      having count(*) > 1
    ) d;

  if v_dupe_count > 0 then
    raise exception 'รายการรับเงินมี uid ซ้ำกัน บันทึกไม่ได้';
  end if;

  -- วันที่ของสิ่งที่เก็บอยู่แล้ว คีย์ด้วย uid เก็บไว้ก่อนที่ delete ข้างล่างจะทิ้ง
  select coalesce(jsonb_object_agg(uid, paid_at), '{}'::jsonb)
    into v_prior_paid
    from ticket_payments
   where ticket_id = p_ticket_id and uid <> '';

  -- Positions cascade from ticket_items, so deleting the items clears them too.
  delete from ticket_items where ticket_id = p_ticket_id;
  delete from ticket_payments where ticket_id = p_ticket_id;

  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    v_net := ticket_item_net(
      coalesce((v_item->>'soldPrice')::numeric, 0),
      v_item->>'discountType',
      (v_item->>'discountValue')::numeric
    );
    /*
      ไม่ส่ง finnixAmount มาเลย = หน้าจอรุ่นเก่า อ่านจากธงเดิมแทน
      ส่งมา = ตัวเลขคือคำตอบ และธงถูกคำนวณจากมัน
    */
    v_finnix := case
      when v_item ? 'finnixAmount'
        then least(greatest(coalesce((v_item->>'finnixAmount')::numeric, 0), 0), v_net)
      when v_item->>'revenueKind' = 'รับแทน' then v_net
      else 0
    end;

    insert into ticket_items (
      ticket_id, category, booked, booked_price, sold, sold_price,
      interested, interested_price, discount_type, discount_value, actual_qty,
      rework_qty,
      revenue_kind, finnix_doc_no, finnix_amount, received_at, delivered_at
    ) values (
      p_ticket_id,
      coalesce(v_item->>'category', ''),
      coalesce(v_item->>'booked', ''),
      coalesce((v_item->>'bookedPrice')::numeric, 0),
      coalesce(v_item->>'sold', ''),
      coalesce((v_item->>'soldPrice')::numeric, 0),
      coalesce(v_item->>'interested', ''),
      coalesce((v_item->>'interestedPrice')::numeric, 0),
      -- Both nullable: absent or JSON null must stay NULL, not become 0/''.
      v_item->>'discountType',
      (v_item->>'discountValue')::numeric,
      coalesce(v_item->'actualQty', '{}'::jsonb),
      -- ว่าง = ไม่มีงานแก้ (0091)
      coalesce(v_item->'reworkQty', '{}'::jsonb),
      /*
        ธงคำนวณจากตัวเลข ไม่รับจากหน้าจอ — บรรทัดที่แบ่งกันเป็น 'รายได้'
        เพราะคำถามที่คอลัมน์นี้ถูกถามจริง ๆ คือ "ใบนี้มีอะไรเป็นของสาขาไหม"
      */
      case
        -- บรรทัดที่ยังไม่มีราคาไม่มีเงินให้แบ่ง ธงที่ส่งมาจึงเป็นคำตอบเดียวที่มี
        when v_net <= 0 then (case when v_item->>'revenueKind' = 'รับแทน' then 'รับแทน' else 'รายได้' end)
        when v_finnix >= v_net - 0.005 then 'รับแทน'
        else 'รายได้'
      end,
      coalesce(btrim(v_item->>'finnixDocNo'), ''),
      v_finnix,
      -- ว่าง = ใช้วันของใบงาน (0089)
      nullif(v_item->>'receivedAt', '')::date,
      nullif(v_item->>'deliveredAt', '')::date
    )
    returning id into v_item_id;

    insert into ticket_item_positions (ticket_item_id, "position", product, price)
    select
      v_item_id,
      coalesce(pos->>'position', ''),
      coalesce(pos->>'product', ''),
      coalesce((pos->>'price')::numeric, 0)
    from jsonb_array_elements(coalesce(v_item->'positions', '[]'::jsonb)) as pos;
  end loop;

  insert into ticket_payments (ticket_id, type, method, amount, paid_at, uid, attachments)
  select
    p_ticket_id,
    coalesce(pay->>'type', ''),
    coalesce(pay->>'method', ''),
    coalesce((pay->>'amount')::numeric, 0),
    -- วันที่ที่ส่งมา → วันที่เดิมของ uid นี้ → วันนี้. ลำดับกลางคือสิ่งที่ 0060
    -- เพิ่ม: การบันทึกที่ไม่ได้ส่งวันที่มา จะไม่ย้ายเงินมาไว้วันนี้อีกต่อไป
    coalesce(
      nullif(pay->>'paidAt', '')::date,
      (v_prior_paid ->> coalesce(pay->>'uid', ''))::date,
      current_date
    ),
    coalesce(pay->>'uid', ''),
    -- `jsonb_array_elements_text` over an absent key yields no rows, which
    -- aggregates to NULL — coalesce keeps the NOT NULL default shape.
    coalesce(
      (select array_agg(value) from jsonb_array_elements_text(coalesce(pay->'attachments', '[]'::jsonb))),
      '{}'
    )
  from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) as pay;
end;
$$;

revoke all on function save_ticket_children(text, jsonb, jsonb) from public, anon;
grant execute on function save_ticket_children(text, jsonb, jsonb) to authenticated;
insert into supabase_migrations.schema_migrations(version, name) values ('0091', 'item_rework_qty') on conflict (version) do nothing;
