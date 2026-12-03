/**
 * ค่าคอมเซลล์ขายส่ง — คิดจากเงินที่เก็บได้ ไม่ใช่จากยอดขาย
 * (ร้านขอ 1 ธ.ค. 2569, migration 0092).
 *
 * ━━ ฐานคือเงินที่เก็บได้ และเช็คนับตั้งแต่วันที่รับ ━━
 *
 * ร้านบอกตรง ๆ ว่า "โดยที่เช็คอาจจะยังไม่ได้เคลียร์ริ่งเลย" — เซลล์ทำงานเสร็จ
 * ตอนที่เอาเงินหรือเช็คกลับมาได้ ไม่ใช่ตอนที่ธนาคารขึ้นเงินให้ การรอเคลียร์
 * ริ่งจะทำให้ค่าคอมของเดือนหนึ่งไปโผล่อีกสองเดือนข้างหน้า และเซลล์จะไม่มีทาง
 * ตรวจเองได้ว่าเดือนนี้ได้เท่าไหร่
 *
 * ค่าคอมจึงนับที่ `paid_at` (วันที่รับเงิน/รับเช็คไว้) ไม่ใช่ `cleared_at`
 *
 * ━━ อัตราขึ้นกับอายุเช็ค ━━
 *
 * "ได้ 2% จากยอดเงินที่เก็บได้ หรือ % ลดลงเรื่อย ๆ ตามระยะเวลาของเช็คที่เก็บได้"
 * — สองแบบนี้คือเรื่องเดียวกัน: เปอร์เซ็นต์ของเงินที่เก็บได้ โดยเปอร์เซ็นต์
 * ขึ้นกับช่วงอายุเช็ค แบบแรกคือกติกาที่มีขั้นเดียวครอบทุกอายุ
 *
 * เงินสด/เงินโอน อายุ 0 วัน จึงตกขั้นแรกเสมอ ซึ่งเป็นขั้นที่ % สูงสุด — ตรงกับ
 * เหตุผลของกติกานี้ คือเงินที่ร้านได้ใช้เร็วกว่า มีค่ามากกว่า
 */

/** หนึ่งขั้นของอัตรา — `upToDays` null = ขั้นสุดท้าย ไม่จำกัดอายุ. */
export type CommissionTier = { upToDays: number | null; percent: number };

export type CommissionScheme = {
  id?: number;
  /** null = ใช้กับทุกสาขา. */
  shopId: string | null;
  /** `YYYY-MM-DD`. */
  effectiveFrom: string;
  tiers: CommissionTier[];
  deductBounced: boolean;
  note?: string;
};

/** หนึ่งการรับเงินของ PO. */
export type CommissionPayment = {
  orderId: string;
  shopId: string;
  /** ชื่อเซลล์ที่ PO บันทึกไว้ — ว่าง = ไม่ได้ระบุเซลล์. */
  salesBy: string;
  amount: number;
  /** `YYYY-MM-DD` วันที่รับเงิน/รับเช็คไว้. */
  paidAt: string;
  isCheque: boolean;
  /** `YYYY-MM-DD` วันที่หน้าเช็ค — ว่าง = ไม่ใช่เช็ค หรือไม่ได้กรอก. */
  chequeDate: string;
  /** `YYYY-MM-DD` วันที่เช็คเด้ง — ว่าง = ไม่เด้ง. */
  bouncedAt: string;
  chequeNo?: string;
};

export type CommissionLine = {
  payment: CommissionPayment;
  /** อายุเช็คเป็นวัน — 0 สำหรับเงินสด/เงินโอน. */
  days: number;
  percent: number;
  amount: number;
};

export type CommissionRepRow = {
  salesBy: string;
  shops: string[];
  /** ยอดเงินที่เก็บได้ในเดือนนี้. */
  collected: number;
  commission: number;
  /** ค่าคอมที่หักคืนเพราะเช็คที่เคยนับไว้ เด้งในเดือนนี้ — เป็นเลขบวก. */
  clawback: number;
  /** commission − clawback. */
  net: number;
  lines: CommissionLine[];
  clawbackLines: CommissionLine[];
};

export type CommissionReport = {
  rows: CommissionRepRow[];
  totals: { collected: number; commission: number; clawback: number; net: number };
  /** เงินที่เก็บได้แต่ไม่รู้ว่าเป็นของเซลล์คนไหน — ไม่เข้าใครเลย. */
  unassigned: { collected: number; count: number };
  /** เดือนนี้มีรายการที่ไม่มีกติกาครอบคลุม — ค่าคอมของมันเป็น 0. */
  missingScheme: number;
};

const DAY_MS = 86_400_000;
const round2 = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

/** `YYYY-MM` ของวันนั้น — ตัดจากสตริงตรง ๆ ไม่ผ่าน Date เพื่อไม่ให้เขตเวลาขยับเดือน. */
export function monthOf(day: string): string {
  return (day ?? '').slice(0, 7);
}

/**
 * อายุเช็คเป็นวัน — จากวันที่รับเช็คไว้ ถึงวันที่หน้าเช็ค.
 *
 * ไม่ใช่เช็ค หรือไม่ได้กรอกวันหน้าเช็ค = 0 วัน คือเงินที่ใช้ได้ทันที ซึ่งเป็น
 * ความจริงสำหรับเงินสดและเงินโอน ส่วนเช็คที่ลืมกรอกวันหน้าเช็ค จะได้อัตราสูง
 * ที่สุดไว้ก่อน — ให้คนเห็นว่าผิดแล้วไปกรอก ดีกว่าหักเงินเซลล์เงียบ ๆ จากช่อง
 * ที่ยังไม่มีใครกรอก
 *
 * วันหน้าเช็คที่อยู่ก่อนวันรับ (กรอกผิด) นับเป็น 0 ไม่ใช่ติดลบ
 */
export function chequeDays(
  p: Pick<CommissionPayment, 'isCheque' | 'paidAt' | 'chequeDate'>,
): number {
  if (!p.isCheque || !p.chequeDate || !p.paidAt) return 0;
  const from = Date.parse(`${p.paidAt}T00:00:00Z`);
  const to = Date.parse(`${p.chequeDate}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.max(0, Math.round((to - from) / DAY_MS));
}

/**
 * กติกาที่มีผล ณ วันที่เก็บเงิน — ของสาขานั้นก่อน แล้วค่อยกติกากลาง.
 *
 * เลือกตามวันที่ของรายการ ไม่ใช่กติกาล่าสุดเสมอ ไม่งั้นการแก้อัตราวันนี้จะ
 * ย้อนไปเปลี่ยนค่าคอมเดือนที่จ่ายไปแล้ว
 *
 * กติกาเฉพาะสาขาชนะกติกากลางเมื่อมีผลทั้งคู่ — สาขาที่ตั้งของตัวเองไว้ ตั้งใจ
 * จะไม่ใช้ของกลาง
 */
export function schemeFor(
  schemes: CommissionScheme[],
  shopId: string,
  onDate: string,
): CommissionScheme | null {
  const usable = schemes
    .filter((s) => s.effectiveFrom <= onDate && (s.shopId === shopId || s.shopId === null))
    .sort((a, b) => {
      if (a.effectiveFrom !== b.effectiveFrom)
        return b.effectiveFrom.localeCompare(a.effectiveFrom);
      // วันเดียวกัน: ของสาขาชนะของกลาง
      return (b.shopId ? 1 : 0) - (a.shopId ? 1 : 0);
    });
  return usable[0] ?? null;
}

/**
 * ขั้นที่อายุนี้ตกอยู่ — ขั้นแรกที่ `upToDays` ยังครอบถึง.
 *
 * ขั้นถูกเรียงจากอายุน้อยไปมากก่อนเทียบ เพื่อให้กติกาที่กรอกสลับลำดับมา ยัง
 * ให้ผลเดียวกับที่คนอ่านตารางแล้วคาดไว้
 */
export function tierFor(tiers: CommissionTier[], days: number): CommissionTier | null {
  const sorted = [...tiers].sort((a, b) => {
    if (a.upToDays === null) return 1;
    if (b.upToDays === null) return -1;
    return a.upToDays - b.upToDays;
  });
  return sorted.find((t) => t.upToDays === null || days <= t.upToDays) ?? null;
}

/**
 * ค่าคอมของเดือนหนึ่ง แยกตามเซลล์.
 *
 * `month` เป็น `YYYY-MM` — เงินที่เก็บได้ในเดือนนั้นเข้าค่าคอมเดือนนั้น และ
 * เช็คที่เด้งในเดือนนั้น (ซึ่งอาจรับไว้ตั้งแต่เดือนก่อน) เป็นยอดหักของเดือนนี้
 * ถ้ากติกาที่คุมเช็คใบนั้นสั่งให้หัก
 */
export function buildCommission(input: {
  payments: CommissionPayment[];
  schemes: CommissionScheme[];
  month: string;
}): CommissionReport {
  const { payments, schemes, month } = input;

  const lineFor = (p: CommissionPayment): CommissionLine => {
    const days = chequeDays(p);
    const scheme = schemeFor(schemes, p.shopId, p.paidAt);
    const tier = scheme ? tierFor(scheme.tiers, days) : null;
    const percent = tier?.percent ?? 0;
    return { payment: p, days, percent, amount: round2((p.amount * percent) / 100) };
  };

  const byRep = new Map<string, CommissionRepRow>();
  const row = (salesBy: string): CommissionRepRow => {
    let r = byRep.get(salesBy);
    if (!r) {
      r = {
        salesBy,
        shops: [],
        collected: 0,
        commission: 0,
        clawback: 0,
        net: 0,
        lines: [],
        clawbackLines: [],
      };
      byRep.set(salesBy, r);
    }
    return r;
  };

  const unassigned = { collected: 0, count: 0 };
  let missingScheme = 0;

  for (const p of payments) {
    const collectedThisMonth = monthOf(p.paidAt) === month;
    const bouncedThisMonth = !!p.bouncedAt && monthOf(p.bouncedAt) === month;
    if (!collectedThisMonth && !bouncedThisMonth) continue;

    const rep = (p.salesBy ?? '').trim();
    if (!rep) {
      /*
        PO ที่ไม่ได้ระบุเซลล์ ไม่ถูกยัดให้ใคร.

        การเฉลี่ยหรือโยนให้คนแรกในรายการ คือการจ่ายเงินให้คนที่ไม่ได้ขาย
        แสดงแยกไว้ให้เห็นว่ามีเงินก้อนนี้อยู่ แล้วให้ร้านไปเติมชื่อเซลล์ใน PO
      */
      if (collectedThisMonth) {
        unassigned.collected = round2(unassigned.collected + p.amount);
        unassigned.count += 1;
      }
      continue;
    }

    const line = lineFor(p);
    if (line.percent === 0 && !schemeFor(schemes, p.shopId, p.paidAt)) missingScheme += 1;

    const r = row(rep);
    if (!r.shops.includes(p.shopId)) r.shops.push(p.shopId);

    if (collectedThisMonth) {
      r.collected = round2(r.collected + p.amount);
      r.commission = round2(r.commission + line.amount);
      r.lines.push(line);
    }

    /*
      เช็คเด้ง — หักคืนในเดือนที่เด้ง ตามกติกาที่คุมเช็คใบนั้นตอนรับไว้.

      ใช้กติกา ณ วันที่รับเช็ค ไม่ใช่กติกาของเดือนที่เด้ง เพราะยอดที่หักต้อง
      เท่ากับยอดที่เคยจ่ายไป ไม่งั้นการเปลี่ยนอัตราระหว่างนั้นจะทำให้หักเกิน
      หรือหักขาดโดยไม่มีใครตั้งใจ
    */
    if (bouncedThisMonth) {
      const scheme = schemeFor(schemes, p.shopId, p.paidAt);
      if (scheme?.deductBounced) {
        r.clawback = round2(r.clawback + line.amount);
        r.clawbackLines.push(line);
      }
    }
  }

  const rows = [...byRep.values()]
    .map((r) => ({ ...r, net: round2(r.commission - r.clawback) }))
    .filter((r) => r.lines.length > 0 || r.clawbackLines.length > 0)
    .sort((a, b) => b.net - a.net || a.salesBy.localeCompare(b.salesBy, 'th'));

  const sum = (pick: (r: CommissionRepRow) => number) =>
    round2(rows.reduce((a, r) => a + pick(r), 0));

  return {
    rows,
    totals: {
      collected: sum((r) => r.collected),
      commission: sum((r) => r.commission),
      clawback: sum((r) => r.clawback),
      net: sum((r) => r.net),
    },
    unassigned,
    missingScheme,
  };
}
