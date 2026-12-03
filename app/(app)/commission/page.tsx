import {
  CommissionModule,
  type CommissionRuleView,
} from '@/components/commission/CommissionModule';
import type { CommissionPayment, CommissionScheme } from '@/lib/domain/wholesaleCommission';
import { getSessionContext } from '@/lib/auth/session';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { createClient } from '@/lib/supabase/server';

import { addCommissionRule, saveWholesaleCommissionScheme } from './actions';

/**
 * Commission route — Server Component. Fetches the rule configuration and the
 * caller's accessible shops, then renders the (client) module.
 *
 * `getSessionContext()` gates rendering; per C2 the Server Action re-checks on
 * its own. The capability is evaluated here to a serializable boolean because a
 * closure cannot cross into the Client Component (see the module's note and the
 * Sidebar precedent).
 */
export default async function CommissionPage() {
  const session = await getSessionContext();
  const supabase = await createClient();

  const [{ data: ruleRows }, { data: shopRows }] = await Promise.all([
    supabase
      .from('commission_rules')
      .select(
        'id, category, name, type, value, shop_id, active, commission_rule_teams(team_member)',
      )
      .order('id'),
    supabase.from('shops').select('id, name').order('sort_order'),
  ]);

  const rules: CommissionRuleView[] = (ruleRows ?? []).map((r) => ({
    id: r.id,
    category: r.category,
    name: r.name,
    type: r.type,
    value: r.value,
    // null shop_id is the prototype's shop-wide 'all'.
    shop: r.shop_id ?? 'all',
    team: (r.commission_rule_teams ?? []).map((t) => t.team_member),
    active: r.active,
  }));

  // Only the shops this caller may see, in canonical sort order.
  const accessibleShops = (shopRows ?? []).filter((s) => session.accessibleShopIds.includes(s.id));

  /*
    ค่าคอมเซลล์ขายส่ง คิดจากเงินที่เก็บได้ (migration 0092, ร้านขอ 1 ธ.ค. 2569).

    อ่านการรับเงินทั้งหมดของ PO มาคำนวณฝั่งหน้าจอ แทนที่จะให้ฐานข้อมูลสรุปมา
    — เพราะเดือนที่เลือกเปลี่ยนได้ตลอดเวลาโดยไม่ต้องถามเซิร์ฟเวอร์ใหม่ และ
    กติกาค่าคอมเป็นเรื่องที่ต้องอ่านออกจากโค้ดที่เทสต์ได้ ไม่ใช่ SQL ก้อนเดียว

    RLS กรองสาขาให้เองอยู่แล้ว
  */
  const [payRows, { data: schemeRows, error: schemeError }] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from('order_payments')
          .select(
            'amount, paid_at, is_cheque, cheque_no, cheque_date, bounced_at, order_id, orders!inner(shop_id, sales_by)',
          )
          // PO ในถังขยะไม่ก่อให้เกิดค่าคอม
          .is('orders.deleted_at', null)
          .order('id')
          .range(from, to),
      'order_payments (commission)',
    ),
    supabase
      .from('ws_commission_schemes')
      .select('id, shop_id, effective_from, tiers, deduct_bounced, note')
      .order('effective_from', { ascending: false }),
  ]);
  if (schemeError) throw new Error(`ws_commission_schemes: ${schemeError.message}`);

  const wsPayments: CommissionPayment[] = payRows
    .filter((p) => p.orders)
    .map((p) => ({
      orderId: p.order_id,
      shopId: p.orders!.shop_id,
      salesBy: p.orders!.sales_by ?? '',
      amount: Number(p.amount || 0),
      paidAt: p.paid_at ?? '',
      isCheque: !!p.is_cheque,
      chequeNo: p.cheque_no ?? '',
      chequeDate: p.cheque_date ?? '',
      bouncedAt: p.bounced_at ?? '',
    }));

  const wsSchemes: CommissionScheme[] = (schemeRows ?? []).map((s) => ({
    id: s.id,
    shopId: s.shop_id,
    effectiveFrom: s.effective_from,
    tiers: (s.tiers as { upToDays: number | null; percent: number }[]) ?? [],
    deductBounced: s.deduct_bounced,
    note: s.note ?? '',
  }));

  return (
    <CommissionModule
      rules={rules}
      canAddRule={session.canDo('commission.addRule')}
      addRuleAction={addCommissionRule}
      accessibleShops={accessibleShops}
      canSeeAllShops={session.seesAllShops}
      wsPayments={wsPayments}
      wsSchemes={wsSchemes}
      saveSchemeAction={saveWholesaleCommissionScheme}
    />
  );
}
