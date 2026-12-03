-- supabase/snippets/revert-0091-0100-categories.sql
--
-- Undoes what 0096–0099 did to expense data on 2026-12-03, from pos_backup_20261203:
-- the expenses relabelled ขนส่ง/ไปรษณีย์ → ไปรษณีย์/เอกสาร, and the category list.
-- Only rows still carrying the new label are touched, so later edits are kept.
-- The added columns and tables stay: the previous app ignores them.
--
-- Rehearsed on production on 2026-12-03 in a rolled-back block: all 94 labels restored, one
-- extra category left in the list.

set search_path = pos, public, extensions;

update expenses e set category = b.category
  from pos_backup_20261203.expenses b
 where b.id = e.id and b.category = 'ขนส่ง/ไปรษณีย์' and e.category = 'ไปรษณีย์/เอกสาร';

update option_lists o set value = b.value, sort_order = b.sort_order, group_name = ''
  from pos_backup_20261203.option_lists b
 where b.id = o.id and o.list_key = 'expense_categories';

delete from option_lists o
 where o.list_key = 'expense_categories'
   and not exists (select 1 from pos_backup_20261203.option_lists b where b.id = o.id)
   and not exists (select 1 from expenses e where e.category = o.value);
