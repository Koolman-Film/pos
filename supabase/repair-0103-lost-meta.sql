-- supabase/repair-0103-lost-meta.sql
--
-- กู้หมายเหตุ/ของแถม/ผู้บันทึก ที่หายไปเพราะบั๊กก่อน 0103
--
-- ทางเขียนแคบ `save_ticket_extras` เคยเขียนทับ `extras` ทั้งคอลัมน์ด้วยก้อนที่
-- หน้าจอถืออยู่ ซึ่งไม่มี `__meta` ทุกครั้งที่มีคนกด "บันทึกข้อมูลเพิ่มเติม"
-- หรือบันทึกวันนัด Service ข้อมูลครึ่งนั้นจึงหายไปเงียบ ๆ
--
-- โชคดีที่ `activity_log` เก็บค่าเดิมของทั้งคอลัมน์ไว้ (`changes->'extras'->0`)
-- ของที่หายจึงกู้คืนได้ทั้งหมด
--
-- ━━ ใช้ยังไง ━━
--
-- รันส่วน (1) ก่อน มันอ่านอย่างเดียว ดูว่ามีกี่ใบและหายอะไรไปบ้าง
-- แล้วค่อยรันส่วน (2) ซึ่งเป็นตัวกู้จริง
--
-- (2) กู้ทีละฟิลด์ และกู้เฉพาะฟิลด์ที่ "ตอนนี้ว่าง แต่เมื่อก่อนไม่ว่าง" เท่านั้น
-- ใบที่คนไปพิมพ์หมายเหตุใหม่หลังจากของเก่าหายแล้ว จะไม่ถูกทับ

set search_path = pos, public, extensions;

-- ===========================================================================
-- (1) ตรวจก่อน — อ่านอย่างเดียว
-- ===========================================================================

with wipe as (
  select distinct on (al.record_id)
         al.record_id,
         al.at,
         al.actor_name,
         al.changes -> 'extras' -> 0 -> '__meta' as old_meta
    from activity_log al
   where al.entity = 'tickets'
     and al.action = 'แก้ไข'
     and al.changes ? 'extras'
     and (al.changes -> 'extras' -> 0) ? '__meta'
     and not ((al.changes -> 'extras' -> 1) ? '__meta')
   order by al.record_id, al.id desc
)
select w.record_id                                as ใบงาน,
       w.at                                       as ตอนที่หาย,
       w.actor_name                               as คนที่กด,
       w.old_meta ->> 'notes'                     as หมายเหตุที่หาย,
       w.old_meta ->> 'createdBy'                 as ผู้บันทึกที่หาย,
       w.old_meta -> 'wrapOptions'                as ของแถมที่หาย,
       w.old_meta -> 'notesByCategory'            as หมายเหตุรายชนิดที่หาย,
       w.old_meta ->> 'qcBy'                      as qc_ที่หาย,
       coalesce(t.extras -> '__meta' ->> 'notes', '') as หมายเหตุตอนนี้
  from wipe w
  join tickets t on t.id = w.record_id
 where t.deleted_at is null
 order by w.at desc;

-- ===========================================================================
-- (2) กู้คืน — รันเมื่อดู (1) แล้วพอใจ
-- ===========================================================================
--
-- `||` ต่อกันทีละชั้น: เริ่มจาก __meta ที่มีอยู่ตอนนี้ (หรือว่าง) แล้วใส่คืน
-- เฉพาะฟิลด์ที่ตอนนี้ว่างและเมื่อก่อนไม่ว่าง

with wipe as (
  select distinct on (al.record_id)
         al.record_id,
         al.changes -> 'extras' -> 0 -> '__meta' as old_meta
    from activity_log al
   where al.entity = 'tickets'
     and al.action = 'แก้ไข'
     and al.changes ? 'extras'
     and (al.changes -> 'extras' -> 0) ? '__meta'
     and not ((al.changes -> 'extras' -> 1) ? '__meta')
   order by al.record_id, al.id desc
),
fixed as (
  select t.id,
         t.extras as before_extras,
         t.extras || jsonb_build_object(
           '__meta',
           coalesce(t.extras -> '__meta', '{}'::jsonb)
           || case when coalesce(t.extras -> '__meta' ->> 'notes', '') = ''
                    and coalesce(w.old_meta ->> 'notes', '') <> ''
                   then jsonb_build_object('notes', w.old_meta -> 'notes') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' ->> 'createdBy', '') = ''
                    and coalesce(w.old_meta ->> 'createdBy', '') <> ''
                   then jsonb_build_object('createdBy', w.old_meta -> 'createdBy') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' ->> 'qcBy', '') = ''
                    and coalesce(w.old_meta ->> 'qcBy', '') <> ''
                   then jsonb_build_object('qcBy', w.old_meta -> 'qcBy') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' ->> 'qcAlbumUrl', '') = ''
                    and coalesce(w.old_meta ->> 'qcAlbumUrl', '') <> ''
                   then jsonb_build_object('qcAlbumUrl', w.old_meta -> 'qcAlbumUrl') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' -> 'wrapOptions', '[]'::jsonb) = '[]'::jsonb
                    and coalesce(w.old_meta -> 'wrapOptions', '[]'::jsonb) <> '[]'::jsonb
                   then jsonb_build_object('wrapOptions', w.old_meta -> 'wrapOptions') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' -> 'qcPhotos', '[]'::jsonb) = '[]'::jsonb
                    and coalesce(w.old_meta -> 'qcPhotos', '[]'::jsonb) <> '[]'::jsonb
                   then jsonb_build_object('qcPhotos', w.old_meta -> 'qcPhotos') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' -> 'notesByCategory', '{}'::jsonb) = '{}'::jsonb
                    and coalesce(w.old_meta -> 'notesByCategory', '{}'::jsonb) <> '{}'::jsonb
                   then jsonb_build_object('notesByCategory', w.old_meta -> 'notesByCategory') else '{}'::jsonb end
           || case when coalesce(t.extras -> '__meta' ->> 'installConfirmed', 'false') = 'false'
                    and coalesce(w.old_meta ->> 'installConfirmed', 'false') = 'true'
                   then jsonb_build_object(
                          'installConfirmed', w.old_meta -> 'installConfirmed',
                          'installConfirmedAt', coalesce(w.old_meta -> 'installConfirmedAt', '""'::jsonb))
                   else '{}'::jsonb end
         ) as after_extras
    from wipe w
    join tickets t on t.id = w.record_id
   where t.deleted_at is null
)
update tickets t
   set extras = f.after_extras
  from fixed f
 where t.id = f.id
   and f.after_extras is distinct from f.before_extras;

-- ===========================================================================
-- (3) ตรวจผล — ควรเหลือ 0 แถว
-- ===========================================================================

with wipe as (
  select distinct on (al.record_id)
         al.record_id,
         al.changes -> 'extras' -> 0 -> '__meta' as old_meta
    from activity_log al
   where al.entity = 'tickets'
     and al.action = 'แก้ไข'
     and al.changes ? 'extras'
     and (al.changes -> 'extras' -> 0) ? '__meta'
     and not ((al.changes -> 'extras' -> 1) ? '__meta')
   order by al.record_id, al.id desc
)
select w.record_id as ยังไม่ได้กู้, w.old_meta ->> 'notes' as หมายเหตุที่ยังหาย
  from wipe w
  join tickets t on t.id = w.record_id
 where t.deleted_at is null
   and coalesce(w.old_meta ->> 'notes', '') <> ''
   and coalesce(t.extras -> '__meta' ->> 'notes', '') = '';
