// tests/rls/ws_commission_schemes.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminClient, assertNoError } from './_helpers';

/**
 * กติกาค่าคอมเซลล์ขายส่ง (0092): บันทึกซ้ำสาขาเดิมวันเดิม = แก้ของเดิม.
 *
 * Goes through the same `onConflict` the Server Action uses. The first version
 * of the index was on an expression, which PostgREST cannot target, so every
 * save failed with 42P10.
 */
const admin = adminClient();
const DAY = '2099-01-01';
const clear = () => admin.from('ws_commission_schemes').delete().eq('effective_from', DAY);

beforeAll(async () => void (await clear()));
afterAll(async () => void (await clear()));

describe('ws_commission_schemes', () => {
  it.each([null, 'cm'])('สาขา %s: บันทึกสองครั้งได้แถวเดียว ค่าล่าสุดชนะ', async (shop_id) => {
    for (const percent of [1, 2]) {
      const { error } = await admin
        .from('ws_commission_schemes')
        .upsert(
          { shop_id, effective_from: DAY, tiers: [{ upToDays: null, percent }] },
          { onConflict: 'shop_id,effective_from' },
        );
      assertNoError('save scheme', error);
    }
    const q = admin.from('ws_commission_schemes').select('tiers').eq('effective_from', DAY);
    const { data } = await (shop_id === null ? q.is('shop_id', null) : q.eq('shop_id', shop_id));
    expect(data).toEqual([{ tiers: [{ upToDays: null, percent: 2 }] }]);
  });
});
