import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * MECHANICAL PARITY GUARD against reference/v0.4/finnix-film.html.
 *
 * The prototype is the behavioural source of truth for this port, and it is
 * entirely Thai-labelled. So every Thai string in it is a proxy for a
 * user-visible feature: a label, a button, a column heading, a status, a
 * confirmation. If a string exists there and nowhere in the port, that is
 * either a missing feature, a silently reworded one, or a divergence somebody
 * decided on and should have written down.
 *
 * This test is how the third possibility stays honest. Every accepted absence is
 * listed in ACCEPTED_ABSENCES with a reason; anything else fails. That makes the
 * check bidirectional — it catches a feature being dropped, and it also catches a
 * divergence being introduced without a note.
 *
 * It found real gaps when first written: the pre-installation QC checklist was
 * truncated to 6 of 20 electrical rows, the Permissions module had no
 * "รีเซ็ตค่าเริ่มต้น" button, the Stock module had lost its unsaved-changes guard,
 * and automatic stock movement was not persisted at all.
 *
 * If you are here because this test failed: either restore the feature, or add an
 * entry to ACCEPTED_ABSENCES explaining why the port deliberately differs.
 */

const ROOT = join(__dirname, '../../..');
const PROTOTYPE = join(ROOT, 'reference/v0.4/finnix-film.html');

/** Prototype module ranges → the port directories that could hold their labels. */
const MODULES: { name: string; from: number; to: number; dirs: string[] }[] = [
  { name: 'Sidebar', from: 402, to: 452, dirs: ['components/layout'] },
  { name: 'Header', from: 453, to: 498, dirs: ['components/layout'] },
  { name: 'Charts', from: 499, to: 570, dirs: ['components/charts'] },
  { name: 'JobCalendar', from: 571, to: 641, dirs: ['components/dashboard'] },
  {
    name: 'Dashboard',
    from: 642,
    to: 958,
    dirs: ['components/dashboard', 'app/(app)/dashboard'],
  },
  { name: 'TicketList', from: 959, to: 1149, dirs: ['components/tickets', 'app/(app)/tickets'] },
  { name: 'UIKit', from: 1150, to: 1309, dirs: ['components/ui', 'components/tickets'] },
  { name: 'TicketDetail', from: 1310, to: 2469, dirs: ['components/tickets', 'app/(app)/tickets'] },
  { name: 'StatusPillAndFilter', from: 2470, to: 2525, dirs: ['components/ui'] },
  {
    name: 'WholesaleList',
    from: 2526,
    to: 2689,
    dirs: ['components/wholesale', 'app/(app)/wholesale'],
  },
  {
    name: 'WholesaleDetail',
    from: 2690,
    to: 2979,
    dirs: ['components/wholesale', 'app/(app)/wholesale'],
  },
  { name: 'StockModule', from: 2980, to: 3462, dirs: ['components/stock', 'app/(app)/stock'] },
  {
    name: 'CommissionModule',
    from: 3463,
    to: 3527,
    dirs: ['components/commission', 'app/(app)/commission'],
  },
  {
    name: 'AccountingModule',
    from: 3528,
    to: 3902,
    dirs: ['components/accounting', 'app/(app)/accounting'],
  },
  {
    name: 'PermissionsModule',
    from: 3903,
    to: 4284,
    dirs: ['components/permissions', 'app/(app)/permissions'],
  },
  { name: 'LoginScreen', from: 4285, to: 4320, dirs: ['app/login', 'components/layout'] },
];

/**
 * Strings the port deliberately does not contain. Each needs a reason.
 *
 * Most entries are artifacts of matching raw Thai runs out of source: a fragment
 * of a code comment, or a label the regex clipped mid-way. Those are marked
 * `not-a-label`. The genuinely interesting ones are the behavioural divergences.
 */
const ACCEPTED_ABSENCES: Record<string, string> = {
  // --- ปรับราคาขายส่ง: กรอกราคาใหม่ ไม่ใช่ส่วนต่าง ---
  จำนวนที่ปรับลด:
    'divergence: ร้านขอ 8 ธ.ค. 2569 — "การใส่ยอดส่วนต่างยุ่งยากเกินไป ปรับเป็นใส่ยอดเงินใหม่ที่จะเรียกเก็บดีกว่า". ช่องนี้จึงรับราคาใหม่และให้ระบบคิดส่วนต่างเอง ป้ายกำกับคือ "ราคาใหม่ที่จะเรียกเก็บ" ส่วนที่เก็บลงฐานข้อมูลยังเป็นส่วนต่างเหมือนเดิม',
  'ใส่ตัวเลขบวกเพื่อลดยอดเรียกเก็บ ใส่ค่าติดลบหากต้องปรับเพิ่ม (เช่น เก็บเงินขาดตอนแรก)':
    'divergence: เครื่องหมายบวก/ลบไม่ต้องให้คนคิดแล้ว (ร้านขอ 8 ธ.ค. 2569) — คนกรอกราคาใหม่ ระบบบอกผลกลับเป็นคำว่า "จากยอดเดิม X — เก็บน้อยลง/เก็บเพิ่มขึ้น Y บาท"',

  // --- pickers that are typed now, so their hints say so ---
  'เลือกลูกค้าจากทะเบียน หรือเพิ่มใหม่...':
    'divergence: the ticket customer picker is a typed search now (ร้านขอ 18 ก.ย. 2569) — the registry runs to hundreds of names — so its placeholder invites typing: "เลือกลูกค้าจากทะเบียน หรือพิมพ์ชื่อ/เบอร์เพื่อค้นหา..."',

  // --- Service: a start date and a schedule, not one date ---
  // The prototype's "วันที่เข้า Service" is read in two clipped runs, cut at "Service".
  วันที่เข้า:
    'divergence: the Service extra had one date. It is now วันที่เริ่มเข้า Service (14 วันหลังส่งมอบงาน) with a drafted appointment every 6 months (lib/domain/serviceSchedule.ts), so the old label would name the wrong thing',
  'ครั้ง วันที่เข้า':
    'divergence: the printed line "จำนวน N ครั้ง วันที่เข้า Service" now says วันที่เริ่มเข้า Service, for the same reason as the entry above',

  // --- search boxes that now search everything, so their hints say so ---
  '08X-XXX-XXXX':
    'phones are typed without dashes now (ร้านขอ 15 ก.ย. 2569); the ticket phone field shows 0812345678 and the rule beside its label',
  'ช่องทางการชำระเงิน (แสดงในใบแจ้งหนี้)':
    'since migration 0064 the branch payment channels are printed text only; every payment picker lists the แหล่งเงิน, so the setting is relabelled ข้อความช่องทางการชำระเงินในใบแจ้งหนี้ and says so',
  รายละเอียดการชำระเงิน:
    'divergence: ใบเสร็จและใบกำกับภาษีเลิกพิมพ์แหล่งรับเงิน (ร้านขอ 27 ต.ค. 2569) — บัญชีที่เงินไปลงเป็นเรื่องฝั่งร้าน ไม่ใช่สิ่งที่ใบเสร็จรับรอง เหลือหัวข้อเดียวคือ การชำระเงิน แล้วไล่วันที่กับจำนวนเงิน จึงไม่มีหัวข้อย่อยให้ตั้งชื่ออีก',
  ราคาที่เสนอ:
    'ร้านขอคำที่ตรงกับที่ใช้คุยกันจริง (7 พ.ย. 2569) — ช่องราคาในใบ PO อ่านว่า ราคาขายมาตรฐาน กับ ราคาขายที่เสนอ เพราะคำว่า ราคา เฉย ๆ ในใบ PO อ่านได้ทั้งราคาซื้อและราคาขาย',
  'เลือกวิธีชำระ...':
    'a wholesale payment now picks the แหล่งเงิน the money lands in (migration 0064), in Book งาน and ขายส่ง alike, so the prompt reads เลือกแหล่งเงินที่เงินเข้า; เช็ค is its own tick box',
  'เลือกแหล่งจ่ายเงิน...':
    'จ่ายจาก on an expense now lists the branch แหล่งเงิน (migration 0064) instead of a shared free-text list; the prompt reads เลือกแหล่งเงินที่จ่าย',
  'ค้นหาที่นี่...':
    'header search was decorative in the prototype; it now searches the list on screen and its placeholder names what it matches',
  'ค้นหา ชื่อ / ทะเบียนรถ/เลขถัง':
    'ticket search now matches phone, ใบงาน number, car, products, technicians and total, and the placeholder lists them (lib/domain/search.ts)',

  // --- prototype source comments, not UI ---
  'ลูกหนี้)': 'not-a-label: fragment of the prototype comment above the AR/AP block',
  'เจ้าหนี้)': 'not-a-label: same comment',
  'ใบงาน / ขายส่ง / บัญชี ----': 'not-a-label: prototype section comment',

  // --- clipped by the Thai-run regex; the label is assembled, not literal ---
  // `ตัดสต็อก...` happens to appear verbatim in migration 0010's comment, so it is
  // NOT exempt — only the return direction needs one.
  'คืนสต็อกจากใบงาน (':
    'clipped: assembled as `คืนสต็อก` + `จาก${kind}` in lib/stock/movements.ts, so no literal exists',
  'คืนสต็อกจากขายส่ง (': 'clipped: same template as the ticket variant above',

  // --- รับของทั้งใบส่งของในครั้งเดียว (ร้านขอ 24 พ.ย. 2569) ---
  'เพิ่มสินค้าเข้าสต็อก / ขึ้นทะเบียนสินค้าใหม่':
    'divergence: แผงนี้รับของทีละตัวไม่ได้แล้ว มันคือใบส่งของหนึ่งใบที่มีสินค้าหลายรายการ ผู้ขายกับเลขที่ใบอยู่หัวฟอร์ม ส่วนโหมด "ของเดิม / ขึ้นทะเบียนใหม่" ย้ายไปอยู่ที่แต่ละรายการ หัวข้อจึงอ่านว่า รับสินค้าเข้าสต็อก และมีคำอธิบายใต้หัวข้อบอกว่าทำอะไรได้บ้าง',
  'เลือกหมวดหมู่...':
    'divergence: ทั้งระบบเรียกสิ่งนี้ว่า "ชนิดสินค้า" มาตั้งแต่พอร์ต (NAV, ใบงาน, รายงาน) เหลือคำว่า หมวดหมู่ อยู่ที่ช่องนี้ช่องเดียว ตอนเขียนแผงใหม่จึงเปลี่ยนให้ตรงกับที่เหลือ — ป้ายเหนือช่องก็เขียนว่า ชนิดสินค้า อยู่แล้ว',

  // --- real, deliberate divergences ---
  'เร็วๆ นี้':
    'divergence: the prototype greys out unbuilt nav entries with a "coming soon" badge. Every entry is built in the port, so the state cannot occur.',
  'ระบบนี้ยืนยันตัวตนด้วยอีเมลที่แอดมินลงทะเบียนไว้เท่านั้น (ยังไม่มีรหัสผ่านจริง':
    'divergence: the prototype had no real auth and said so on the login card. The port authenticates against Supabase with real passwords, so the disclaimer would be false.',
  'เป็นระบบทดลอง)': 'divergence: tail of the same prototype-only disclaimer.',
  'คุณ (ผ่านระบบ)':
    'divergence: the prototype stamped manual withdrawals with the literal "คุณ (ผ่านระบบ)" because it had no user identity. The port records the real signed-in user name.',
  'สินค้าที่จอง...':
    'divergence: the ticket form had TWO cheer-up baselines — this "สินค้าที่จองไว้ตอนแรก" picker and สินค้าที่สนใจ — which fed two figures that could disagree with each other. The trial run asked for the duplicate to go; สินค้าที่สนใจ is the only baseline now. `ticket_items.booked` is still read and written so older tickets keep what they recorded.',
  'ในสินค้า/การติดตั้งให้อัตโนมัติแล้ว':
    'divergence: ticking ประกัน used to add a ticket_item at ราคา 0, and this was the note that said so. ประกัน is its own record now (migration 0023) because the cover is often bought months after the ticket closed, and a ticket line would have moved that finished job’s revenue. Nothing is added to สินค้า/การติดตั้ง any more, so the note would be a lie.',
  'เลือกบริการ...':
    'divergence: งานบริการ picked its product from the `service_items` option list through a ManagedDropdown, which was the last place in Book งาน where a product name could be invented on the spot — a name with no stock record, no cost and no price, printed straight onto a customer ใบงานขาย. Every ชนิดสินค้า now picks from สต็อกสินค้า through the same ProductPicker, whose placeholder is "สินค้าที่ขาย...". Existing services move into stock via supabase/repair-categories-and-services.sql.',
  รายการที่จ่ายจากเงินสดย่อย:
    'divergence: the panel listed only what was spent, which is half a cash book — the เงินสดย่อยคงเหลือ figure above it moves on top-ups too, so the two could not be reconciled from what was on screen. It now lists both directions and is titled รายการที่รับ-จ่ายจากเงินสดย่อย.',
  ไม่มีรายการที่จ่ายจากเงินสดย่อยในช่วงเวลานี้:
    'divergence: empty state of the same panel, reworded to รายการรับ-จ่าย to match.',
  'ประวัติการตัดสต็อก (เบิก / ใบงาน / ขายส่ง)':
    'divergence: the heading promised three sources and the panel under it listed one — it is fed by `withdrawals`, which only ever holds internal withdrawals. ใบงาน and ขายส่ง movements live in `stock_movements` and have their own ledger panel on the same page, so the shop read an empty box here and concluded wholesale had never deducted anything. Renamed to ประวัติการเบิกใช้ภายใน, which is what it shows.',
  'ที่อยู่ (นิติบุคคล)':
    "divergence: this was a row label in the financial document's old key/value table. The redesigned document prints the corporate address inside the ข้อมูลลูกค้า column without a row label, the way the shop's own invoice sample does. The address itself is still printed on a ใบกำกับภาษี.",
};

function walk(dir: string): string[] {
  const abs = join(ROOT, dir);
  let entries: string[];
  try {
    entries = readdirSync(abs);
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const rel = join(dir, entry);
    if (statSync(join(ROOT, rel)).isDirectory()) return walk(rel);
    return /\.(ts|tsx|sql)$/.test(entry) ? [rel] : [];
  });
}

/** A run of Thai text, optionally containing digits/punctuation, at least 3 chars. */
const THAI_RUN = /[฀-๿][฀-๿0-9\s./%()-]{2,}/g;
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

const prototypeLines = readFileSync(PROTOTYPE, 'utf8').split('\n');

// Config-driven labels (statuses, option lists, permission keys) became table rows,
// so the migrations and the seed are part of the corpus, as is the shared lib.
const SHARED_DIRS = ['supabase/migrations', 'supabase', 'lib', 'components/ui'];

function corpusFor(dirs: string[]): string {
  const files = [...new Set([...dirs, ...SHARED_DIRS].flatMap(walk))];
  return collapse(files.map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n'));
}

function thaiStringsIn(from: number, to: number): string[] {
  const src = prototypeLines.slice(from - 1, to).join('\n');
  const found = new Set<string>();
  for (const match of src.match(THAI_RUN) ?? []) {
    const s = collapse(match);
    if (s.length >= 3) found.add(s);
  }
  return [...found];
}

describe('prototype parity — every prototype label exists in the port', () => {
  for (const mod of MODULES) {
    it(`${mod.name} has no unexplained missing labels`, () => {
      const corpus = corpusFor(mod.dirs);
      const missing = thaiStringsIn(mod.from, mod.to)
        .filter((s) => !corpus.includes(s))
        .filter((s) => !(s in ACCEPTED_ABSENCES));

      expect(
        missing,
        missing.length
          ? `${mod.name}: ${missing.length} prototype label(s) missing from the port.\n` +
              missing.map((m) => `  - ${JSON.stringify(m)}`).join('\n') +
              `\n\nEither restore the feature, or add each string to ACCEPTED_ABSENCES with a reason.`
          : '',
      ).toEqual([]);
    });
  }

  it('every ACCEPTED_ABSENCES entry carries a reason', () => {
    for (const [text, reason] of Object.entries(ACCEPTED_ABSENCES)) {
      expect(reason.length, `"${text}" needs a real reason`).toBeGreaterThan(20);
    }
  });

  it('ACCEPTED_ABSENCES has no stale entries', () => {
    // If a string is now present everywhere, the exemption is dead weight and
    // should be deleted so the list stays meaningful.
    const wholeCorpus = corpusFor(MODULES.flatMap((m) => m.dirs));
    const allPrototypeStrings = new Set(MODULES.flatMap((m) => thaiStringsIn(m.from, m.to)));
    const stale = Object.keys(ACCEPTED_ABSENCES).filter(
      (s) => allPrototypeStrings.has(s) && wholeCorpus.includes(s),
    );
    expect(stale, `these exemptions are no longer needed: ${stale.join(', ')}`).toEqual([]);
  });
});

describe('prototype parity — the QC checklist is complete', () => {
  /**
   * The pre-installation inspection sheet is a paper document the shop relies on,
   * and it was truncated in an earlier port (6 of 20 electrical rows, 3 of 7 audio).
   * Rather than restate the lists, parse them out of the prototype and compare, so
   * this test cannot drift from the source it is checking.
   */
  const parsePrototypeSections = () => {
    const src = prototypeLines.slice(2100, 2106).join('\n');
    const sections: { title: string; items: string[] }[] = [];
    const re = /\{\s*title\s*:\s*'([^']+)'\s*,\s*items\s*:\s*\[([^\]]+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const items = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
      sections.push({ title: m[1], items });
    }
    return sections;
  };

  it('matches the prototype section-for-section and row-for-row', async () => {
    const { QC_CHECKLIST_SECTIONS } = await import('@/components/tickets/PrintJobSheet');
    const expected = parsePrototypeSections();

    // Guard the parser itself: if the prototype layout changes, fail loudly here
    // rather than silently comparing against an empty list.
    expect(expected.length, 'could not parse the prototype checklist').toBe(4);
    expect(expected[0].items.length).toBe(20);

    expect(QC_CHECKLIST_SECTIONS.map((s) => s.title)).toEqual(expected.map((s) => s.title));
    for (const [i, section] of expected.entries()) {
      expect(QC_CHECKLIST_SECTIONS[i].items, `section "${section.title}"`).toEqual(section.items);
    }
  });
});
