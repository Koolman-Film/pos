'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { reportActionError } from '@/lib/observability/reportError';
import { createClient } from '@/lib/supabase/server';
import { isExpenseGroup } from '@/lib/domain/monthlyFinance';
import { OPTION_LIST_PATHS, isOptionListKey } from '@/lib/domain/optionLists';

/**
 * Make one value list in `option_lists` hold exactly these values.
 *
 * Shared by every module with a "+ เพิ่มตัวเลือกใหม่..." picker. Only Book งาน
 * ever had one: สต็อกสินค้า, บัญชี and ขายส่ง passed a plain `useState` setter
 * as their `setOptions`, so a category added there lived in React state and was
 * gone on the next load — while the product saved with it kept a category that
 * no longer appeared in any dropdown. That is the "ชนิดสินค้าเป็น จอ แต่ในรายละเอียด
 * ไม่มี" the trial run hit.
 *
 * Every route that renders a list is revalidated, not just the caller's: the
 * lists are global, so a ชนิดสินค้า invented in สต็อกสินค้า has to show up in the
 * ticket form as well.
 */
export async function updateOptionListAction(
  listKey: string,
  values: string[],
): Promise<{ ok: boolean; error?: string }> {
  // Authenticate before mutating. These lists are shared by every shop and every
  // ticket, so extending one is an administrative act, not part of doing a job.
  // The pickers hide their add/remove controls without this capability; this is
  // the actual gate.
  const session = await getSessionContext();
  if (!session.canDo('options.manage')) {
    return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขรายการตัวเลือก (เฉพาะแอดมิน)' };
  }
  if (!isOptionListKey(listKey)) return { ok: false, error: 'invalid list' };

  // Blank and duplicate entries would each cost a row.
  const clean = [...new Set(values.map((v) => v.trim()).filter(Boolean))];

  const supabase = await createClient();
  try {
    /*
      Touch only the rows that changed. This used to delete the whole list and
      insert it again, which dropped every column the pickers do not send: one
      new expense category blanked `group_name` on all of them, and the monthly
      report then left every branch expense out of profit.
    */
    const { data: existing, error: readError } = await supabase
      .from('option_lists')
      .select('id, value, sort_order')
      .eq('list_key', listKey)
      .is('shop_id', null);
    if (readError) throw new Error(readError.message);

    const have = new Set(existing.map((r) => r.value));
    const added = clean.filter((v) => !have.has(v));
    const removed = existing.filter((r) => !clean.includes(r.value)).map((r) => r.id);
    const last = Math.max(0, ...existing.map((r) => r.sort_order));

    if (added.length) {
      const { error } = await supabase.from('option_lists').insert(
        added.map((value, i) => ({
          list_key: listKey,
          value,
          shop_id: null,
          sort_order: last + i + 1,
        })),
      );
      if (error) throw new Error(error.message);
    }
    if (removed.length) {
      const { error } = await supabase.from('option_lists').delete().in('id', removed);
      if (error) throw new Error(error.message);
    }
    for (const path of OPTION_LIST_PATHS) revalidatePath(path);
    return { ok: true };
  } catch (e) {
    reportActionError('options.updateOptionListAction', e, session.userId);
    return { ok: false, error: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
  }
}

/**
 * Choose which line of the monthly report an expense category counts in.
 *
 * `group` is one of EXPENSE_GROUPS, or '' to leave the category out of profit.
 * Only the category changes; the expenses filed under it are not touched.
 */
export async function setExpenseCategoryGroupAction(
  category: string,
  group: string,
): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('options.manage')) {
    return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขรายการตัวเลือก (เฉพาะแอดมิน)' };
  }
  if (group !== '' && !isExpenseGroup(group)) return { ok: false, error: 'ไม่มีหมวดใหญ่นี้' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('option_lists')
    .update({ group_name: group })
    .eq('list_key', 'expense_categories')
    .eq('value', category)
    .select('id');
  if (error) {
    reportActionError('options.setExpenseCategoryGroupAction', error, session.userId);
    return { ok: false, error: 'บันทึกไม่สำเร็จ' };
  }
  // Someone else removed it since this page loaded.
  if (!data.length) return { ok: false, error: 'ไม่พบกลุ่มค่าใช้จ่ายนี้แล้ว ลองรีเฟรชหน้า' };

  for (const path of ['/accounting', '/finance-report']) revalidatePath(path);
  return { ok: true };
}
