import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { adminClient, assertNoError } from '../rls/_helpers';

/*
  Saving the expense category list used to delete and reinsert every row, which
  blanked `group_name` on all of them: one new category took every branch
  expense out of the monthly report's profit.
*/

const admin = adminClient();
const session = vi.hoisted(() => ({ allowed: true }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({
  getSessionContext: async () => ({ userId: 'u-test', canDo: () => session.allowed }),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => adminClient() }));

import {
  setExpenseCategoryGroupAction,
  updateOptionListAction,
} from '@/app/(app)/optionListActions';

const NEW = 'ทดสอบกลุ่มใหม่';

async function rows() {
  const { data, error } = await admin
    .from('option_lists')
    .select('id, value, sort_order, group_name')
    .eq('list_key', 'expense_categories')
    .is('shop_id', null)
    .order('sort_order')
    .order('id');
  assertNoError('read categories', error);
  return data!;
}
const cleanUp = async () => {
  const { error } = await admin.from('option_lists').delete().eq('value', NEW);
  assertNoError('clean up', error);
};

beforeAll(cleanUp);
afterAll(cleanUp);

describe('expense category groups', () => {
  it('adding and removing a category leaves every other row as it was', async () => {
    const before = await rows();
    expect(before.some((r) => r.group_name)).toBe(true);
    const values = before.map((r) => r.value);

    expect(await updateOptionListAction('expense_categories', [...values, NEW])).toEqual({
      ok: true,
    });
    const withNew = await rows();
    expect(withNew.slice(0, -1)).toEqual(before);
    expect(withNew.at(-1)).toMatchObject({ value: NEW, group_name: '' });

    expect(await updateOptionListAction('expense_categories', values)).toEqual({ ok: true });
    expect(await rows()).toEqual(before);
  });

  it('sets and clears a group, and refuses bad input', async () => {
    const values = (await rows()).map((r) => r.value);
    await updateOptionListAction('expense_categories', [...values, NEW]);
    const group = async () => (await rows()).find((r) => r.value === NEW)?.group_name;

    expect((await setExpenseCategoryGroupAction(NEW, 'ต้นทุนทางการเงิน')).ok).toBe(true);
    expect(await group()).toBe('ต้นทุนทางการเงิน');

    expect((await setExpenseCategoryGroupAction(NEW, 'ไม่มีจริง')).ok).toBe(false);
    expect((await setExpenseCategoryGroupAction('ไม่มีกลุ่มนี้', '')).ok).toBe(false);
    session.allowed = false;
    expect((await setExpenseCategoryGroupAction(NEW, '')).ok).toBe(false);
    session.allowed = true;
    expect(await group()).toBe('ต้นทุนทางการเงิน');

    expect((await setExpenseCategoryGroupAction(NEW, '')).ok).toBe(true);
    expect(await group()).toBe('');
  });
});
