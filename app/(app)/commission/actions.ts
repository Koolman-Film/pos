'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';

import type { NewCommissionRuleInput } from '@/components/commission/CommissionModule';

/**
 * Create a commission rule (+ its team rows). Ports the prototype's `addRule`
 * (reference/v0.4/finnix-film.html:3473-3476), which is the module's ONLY
 * mutation — the prototype has no toggle/edit/delete UI, so none is ported.
 *
 * C2 — proxy auth is optimistic only; a Server Action is a bare POST to this
 * route and any client can call it without ever rendering the gated UI. So this
 * re-verifies the caller here, independent of `proxy.ts` and the UI gate:
 *   - `getSessionContext()` IS the auth check (revalidates against the Supabase
 *     auth server, redirects unauthenticated/unregistered/suspended callers).
 *   - `session.canDo('commission.addRule')` re-checks the capability server-side.
 * RLS (Task 7) remains the final backstop, not the only check.
 */
export async function addCommissionRule(input: NewCommissionRuleInput): Promise<void> {
  const session = await getSessionContext();
  if (!session.canDo('commission.addRule')) {
    throw new Error('forbidden');
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from('commission_rules')
    .insert({
      category: input.category,
      name: input.name,
      type: input.type,
      value: Number(input.value),
      // A concrete shop id (the module resolves 'all' to a shop before calling);
      // null persists a shop-wide rule, matching the prototype's `shop:'all'`.
      shop_id: input.shop === 'all' ? null : input.shop,
      active: true,
    })
    .select('id')
    .single();

  if (error) throw error;

  const team = input.team.map((s) => s.trim()).filter(Boolean);
  if (team.length > 0) {
    const { error: teamError } = await supabase
      .from('commission_rule_teams')
      .insert(team.map((member) => ({ commission_rule_id: data.id, team_member: member })));
    if (teamError) throw teamError;
  }

  revalidatePath('/commission');
}

/**
 * บันทึกกติกาค่าคอมเซลล์ขายส่ง (migration 0092).
 *
 * หนึ่งสาขา หนึ่งวันที่เริ่มใช้ ได้กติกาเดียว — บันทึกซ้ำวันเดิมคือการแก้กติกา
 * ของวันนั้น ไม่ใช่การเพิ่มอันใหม่ ซึ่งเป็นสิ่งที่คนคาดหวังเมื่อกดบันทึกสองครั้ง
 */
export async function saveWholesaleCommissionScheme(input: {
  shop: string;
  effectiveFrom: string;
  tiers: { upToDays: number | null; percent: number }[];
  deductBounced: boolean;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await getSessionContext();
  if (!session.canDo('commission.addRule')) {
    return { ok: false, error: 'ไม่มีสิทธิ์ตั้งกติกาค่าคอม' };
  }
  const supabase = await createClient();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom)) {
    return { ok: false, error: 'วันที่เริ่มใช้ไม่ถูกต้อง' };
  }
  /*
    ขั้นสุดท้ายต้องไม่จำกัด ไม่งั้นเช็คที่ยาวกว่าขั้นสุดท้ายจะไม่ตกขั้นไหนเลย
    แล้วค่าคอมของมันเป็นศูนย์เงียบ ๆ
  */
  const tiers = (input.tiers ?? [])
    .filter((t) => Number.isFinite(Number(t.percent)))
    .map((t) => ({
      upToDays: t.upToDays === null ? null : Math.max(0, Math.round(Number(t.upToDays))),
      percent: Math.max(0, Number(t.percent)),
    }))
    .sort((a, b) => (a.upToDays ?? Infinity) - (b.upToDays ?? Infinity));
  if (tiers.length === 0) return { ok: false, error: 'ต้องมีอย่างน้อยหนึ่งขั้น' };
  tiers[tiers.length - 1] = { ...tiers[tiers.length - 1], upToDays: null };

  const shopId = input.shop === 'all' ? null : input.shop;
  if (shopId && !session.accessibleShopIds.includes(shopId)) {
    return { ok: false, error: 'ไม่มีสิทธิ์ตั้งกติกาของสาขานี้' };
  }

  const { error } = await supabase.from('ws_commission_schemes').upsert(
    {
      shop_id: shopId,
      effective_from: input.effectiveFrom,
      tiers,
      deduct_bounced: !!input.deductBounced,
      note: (input.note ?? '').trim(),
      created_by_name: session.name,
    },
    { onConflict: 'shop_id,effective_from' },
  );
  if (error) return { ok: false, error: error.message };
  revalidatePath('/commission');
  return { ok: true };
}
