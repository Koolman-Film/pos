import {
  AccountingModule,
  type ExpenseView,
  type PettyCashView,
} from '@/components/accounting/AccountingModule';
import { getSessionContext } from '@/lib/auth/session';
import { fmtThaiDate } from '@/lib/domain/format';
import { pagedData } from '@/lib/supabase/fetchAll';
import { createClient } from '@/lib/supabase/server';

import { setExpenseCategoryGroupAction, updateOptionListAction } from '../optionListActions';

import {
  addExpense,
  addExpenseAttachments,
  deleteExpenseAttachment,
  deleteExpense,
  exportExpenses,
  getExpenseAttachmentUrl,
  topupCash,
  updateExpense,
} from './actions';

/**
 * Accounting route — Server Component. Fetches expenses, petty cash and the two
 * config lists (expense categories, payment sources) plus the caller's shops,
 * maps them to the prototype's flat shape, then renders the (client) module.
 *
 * `getSessionContext()` gates rendering; per C2 each Server Action re-checks on
 * its own. Capabilities are evaluated here to serializable booleans because a
 * closure cannot cross into a Client Component (see the module's note and the
 * Sidebar/Commission precedent).
 */
/** The expense projection below; the attachments embed defeats inference. */
type ExpenseRow = {
  id: number;
  doc_no: string | null;
  shop_id: string;
  description: string;
  category: string;
  source: string;
  amount: number;
  status: string;
  expense_kind: string;
  paid_at: string | null;
  due_at: string | null;
  expense_attachments:
    { id: number; file_name: string; storage_path: string; mime_type: string | null }[] | null;
};

export default async function AccountingPage() {
  const session = await getSessionContext();
  const supabase = await createClient();

  const [
    { data: shopRows },
    { data: expenseRows },
    { data: pettyRows },
    { data: optionRows },
    { data: accountRows },
  ] = await Promise.all([
    supabase.from('shops').select('id, name').order('sort_order'),
    pagedData(
      (from, to) =>
        supabase
          .from('expenses')
          .select(
            'id, doc_no, shop_id, description, category, source, amount, status, expense_kind, paid_at, due_at, ' +
              'expense_attachments(id, file_name, storage_path, mime_type)',
          )
          .order('id', { ascending: false })
          .range(from, to),
      'expenses',
    ),
    pagedData(
      (from, to) =>
        supabase
          .from('petty_cash')
          .select('id, shop_id, type, amount, note, entry_at')
          .order('id')
          .range(from, to),
      'petty_cash',
    ),
    supabase
      .from('option_lists')
      .select('list_key, value, sort_order, group_name')
      .in('list_key', ['expense_categories', 'payment_sources'])
      .order('sort_order'),
    /*
      ทะเบียนแหล่งเงิน — เอาชื่อบัญชีมาเป็นตัวเลือกใน "จ่ายจาก" ด้วย.

      An expense records the LABEL it was paid from, and the money register
      matches that label back to an account to work out a balance. A label
      no account answers to lands in no balance at all: the expense saves,
      the list shows it, and the dashboard is quietly short by that amount.

      Offering the real account names is what stops that happening in the
      first place — the obvious pick is then one that reconciles. The option
      list stays, because branches have labels that predate the register and
      a saved expense must keep showing what it was actually paid from.
    */
    supabase
      .from('money_accounts')
      .select('id, name, shop_id, kind, sort_order')
      .eq('active', true)
      .order('sort_order'),
  ]);

  const accessibleShops = (shopRows ?? []).filter((s) => session.accessibleShopIds.includes(s.id));

  const expenses: ExpenseView[] = ((expenseRows ?? []) as unknown as ExpenseRow[]).map((e) => ({
    id: e.id,
    docNo: e.doc_no ?? '',
    shop: e.shop_id,
    desc: e.description,
    category: e.category,
    source: e.source,
    amount: Number(e.amount),
    status: e.status,
    paidForFinnix: e.expense_kind === 'จ่ายแทน',
    dateObj: e.paid_at ? new Date(e.paid_at) : null,
    date: e.paid_at ? fmtThaiDate(new Date(e.paid_at)) : '-',
    due: e.due_at ? fmtThaiDate(new Date(e.due_at)) : undefined,
    dueObj: e.due_at ? new Date(e.due_at) : null,
    attachments: (e.expense_attachments ?? []).map((a) => ({
      id: a.id,
      fileName: a.file_name,
      path: a.storage_path,
      mimeType: a.mime_type ?? '',
    })),
  }));

  const pettyCash: PettyCashView[] = (pettyRows ?? []).map((p) => ({
    id: p.id,
    shop: p.shop_id,
    type: p.type,
    amount: Number(p.amount),
    date: fmtThaiDate(new Date(p.entry_at)),
    dateObj: new Date(p.entry_at),
    note: p.note,
  }));

  const expenseCategories = (optionRows ?? [])
    .filter((o) => o.list_key === 'expense_categories')
    .map((o) => o.value);
  /*
    หมวดใหญ่ของงบกำไรขาดทุน สำหรับแสดงข้างตัวเลือก (0098).

    รายการเรียงตาม sort_order ซึ่งคือลำดับในงบอยู่แล้ว ป้ายนี้จึงเป็นหัวข้อ
    ของกลุ่มที่กำลังไล่อ่าน ไม่ใช่ข้อมูลซ้ำ
  */
  /*
    ตัวอย่างเก่าสำหรับเดาหมวด (ร้านขอ 1 ธ.ค. 2569).

    เอาเฉพาะรายละเอียดกับหมวด ไม่เอายอดเงินหรือเลขเอกสาร — ตัวช่วยเดาต้องการ
    แค่ "ข้อความแบบนี้ เคยลงหมวดไหน" และของที่ไม่ส่งไปฝั่งเบราว์เซอร์ ก็รั่วไม่ได้

    ดูเฉพาะรายการที่คีย์แล้วจริง ไม่ใช่ทุกแถวในฐานข้อมูล: รายการซ้ำ ๆ เดือนละครั้ง
    ย้อนหลังสองปีก็ยังไม่ถึงพันแถว และของใหม่กว่าสะท้อนวิธีจัดหมวดปัจจุบันดีกว่า
  */
  const pastExpenses = ((expenseRows ?? []) as unknown as ExpenseRow[])
    .filter((e) => e.description && e.category)
    .slice(0, 600)
    .map((e) => ({
      description: e.description as string,
      category: e.category as string,
      paidOn: (e.paid_at as string) ?? '',
    }));

  const expenseCategoryGroups = Object.fromEntries(
    (optionRows ?? [])
      .filter((o) => o.list_key === 'expense_categories' && o.group_name)
      .map((o) => [o.value, o.group_name]),
  );
  /*
    ชื่อบัญชีมาก่อน แล้วค่อยตามด้วยรายการเดิม.

    Accounts first because those are the picks that reconcile, and duplicates
    are dropped so an account whose name is already in the option list does
    not appear twice. Shop-wide rather than per-branch: the form chooses its
    branch separately, and a name from the wrong branch is a mistake the
    register will show as an unmatched label rather than hide.
  */
  const paymentSources = [
    ...new Set([
      ...(accountRows ?? []).map((a) => a.name),
      ...(optionRows ?? []).filter((o) => o.list_key === 'payment_sources').map((o) => o.value),
    ]),
  ];

  return (
    <AccountingModule
      expenses={expenses}
      pettyCash={pettyCash}
      expenseCategories={expenseCategories}
      expenseCategoryGroups={expenseCategoryGroups}
      pastExpenses={pastExpenses}
      paymentSources={paymentSources}
      canAddExpense={session.canDo('accounting.addExpense')}
      canTopupCash={session.canDo('accounting.topupCash')}
      canExport={session.canDo('accounting.export')}
      canManageOptions={session.canDo('options.manage')}
      addExpenseAction={addExpense}
      topupCashAction={topupCash}
      updateExpenseAction={updateExpense}
      deleteExpenseAction={deleteExpense}
      exportAction={exportExpenses}
      attachmentUrlAction={getExpenseAttachmentUrl}
      attachAction={addExpenseAttachments}
      detachAction={deleteExpenseAttachment}
      updateOptionListAction={updateOptionListAction}
      setExpenseCategoryGroupAction={setExpenseCategoryGroupAction}
      accessibleShops={accessibleShops}
      moneyAccounts={(accountRows ?? []).map((a) => ({
        id: a.id,
        shop: a.shop_id,
        name: a.name,
        kind: a.kind,
      }))}
      canSeeAllShops={session.seesAllShops}
    />
  );
}
