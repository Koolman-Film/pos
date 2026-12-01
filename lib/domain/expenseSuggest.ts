/**
 * เดาหมวดค่าใช้จ่ายจากสิ่งที่เคยคีย์ไว้ (ร้านขอ 1 ธ.ค. 2569).
 *
 * > "ให้คุณจำหมวดค่าใช้จ่ายจากการบันทึกค่าใช้จ่ายเข้าระบบ บ่อยๆซ้ำๆกัน หรือ
 * > ใกล้เคียง ให้แนะนำหมวดค่าใช้จ่ายขึ้นมาเลยเพื่อให้ไม่เลือกเองแล้วพลาด"
 *
 * ━━ ทำไมต้องเดาจากของเก่า ไม่ใช่รายการคำที่เขียนไว้ตายตัว ━━
 *
 * รายการคำที่เขียนไว้ในโค้ดจะถูกที่สุดในวันที่เขียน แล้วก็ค่อย ๆ ผิดขึ้นเรื่อย ๆ
 * เพราะร้านเพิ่มหมวดใหม่ เปลี่ยนชื่อร้านค้า และเลิกใช้ของเก่า โดยที่โค้ดไม่รู้
 *
 * สิ่งที่ร้านเคยคีย์เอง คือคำตอบที่อัปเดตตัวเองทุกวัน และเป็นภาษาที่ร้านใช้จริง
 * ("ค่าไฟ" "กฟภ." "การไฟฟ้า" ชี้หมวดเดียวกันหมด โดยไม่ต้องมีใครไปสอนระบบ)
 *
 * ━━ แนะนำ ไม่ใช่เลือกให้ ━━
 *
 * ตัวช่วยที่เลือกให้เงียบ ๆ จะผิดเงียบ ๆ ด้วย — คนกรอกจะไม่เคยมองช่องนั้นอีก
 * เลย แล้ววันที่มันเดาผิด ไม่มีใครจับได้ จนกว่าจะถึงตอนปิดงบ
 *
 * ฟังก์ชันนี้จึงคืน "ข้อเสนอ" พร้อมเหตุผลว่าเดาจากรายการไหน ให้หน้าจอแสดงเป็น
 * ปุ่มให้กดรับ ไม่ใช่เซ็ตค่าลงช่องเอง
 */

/** รายการเก่าที่ใช้เป็นตัวอย่าง. */
export type PastExpense = {
  description: string;
  category: string;
  /** 'YYYY-MM-DD' — ของใหม่กว่าน่าเชื่อกว่า เพราะร้านอาจเปลี่ยนวิธีจัดหมวด. */
  paidOn?: string;
};

export type CategorySuggestion = {
  category: string;
  /** รายการเก่าที่ทำให้เดาแบบนี้ — เอาไปโชว์ว่า "เหมือนกับ …". */
  because: string;
  /** จำนวนรายการเก่าที่ตรงกันและเป็นหมวดนี้. */
  seen: number;
  /** 0–1 มั่นใจแค่ไหน. */
  score: number;
};

/**
 * ตัดคำแบบหยาบ ๆ ให้พอใช้กับข้อความสั้น ๆ ในช่องรายละเอียด.
 *
 * ภาษาไทยไม่เว้นวรรคระหว่างคำ การตัดคำจริงต้องใช้พจนานุกรม ซึ่งเกินความจำเป็น
 * ที่นี่ — สิ่งที่ต้องการคือ "ข้อความนี้เหมือนอันไหนที่เคยคีย์" ไม่ใช่ความหมาย
 * ของมัน จึงเทียบด้วยชิ้นส่วนตัวอักษรที่ซ้อนกัน (character n-gram) ซึ่งทำงาน
 * กับภาษาที่ไม่เว้นวรรคได้ดี และทนการพิมพ์ต่างกันเล็กน้อย
 */
function grams(text: string): Set<string> {
  const s = text
    .toLowerCase()
    .replace(/[\s​.,\-/()฿]+/g, '')
    .trim();
  const out = new Set<string>();
  if (!s) return out;
  if (s.length <= 2) {
    out.add(s);
    return out;
  }
  for (let i = 0; i + 2 <= s.length; i++) out.add(s.slice(i, i + 2));
  for (let i = 0; i + 3 <= s.length; i++) out.add(s.slice(i, i + 3));
  return out;
}

/**
 * ความเหมือนของสองข้อความ 0–1 — ค่าเฉลี่ยฮาร์มอนิกของการซ้อนทับสองทาง.
 *
 * ━━ ทำไมไม่เทียบกับข้อความที่สั้นกว่าอย่างเดียว ━━
 *
 * วิธีนั้นให้คะแนนเต็มกับรายการเก่าที่รายละเอียดสั้น ๆ เสมอ: รายการเดิมที่พิมพ์
 * ไว้แค่ "ค่าไฟฟ้า" จะได้ 1.00 กับทุกข้อความที่มีคำนั้นอยู่ แล้วมันจะชนะรายการ
 * ที่เหมือนกันจริง ๆ ทั้งประโยค ("ค่าไฟฟ้า กฟภ. เดือน ก.ย.") ตลอดกาล
 *
 * เจอตอนลองของจริง (1 ธ.ค. 2569): ระบบเสนอหมวดเก่าที่เลิกใช้แล้ว เพราะรายการ
 * เดิมของหมวดนั้นพิมพ์รายละเอียดไว้สั้นกว่า
 *
 * สองทางถ่วงกัน: ข้อความที่สั้นกว่ามากจะโดนหักจากทางที่สอง ส่วนข้อความที่
 * เหมือนกันทั้งประโยคได้คะแนนสูงทั้งคู่
 */
function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let hit = 0;
  for (const g of a) if (b.has(g)) hit++;
  if (hit === 0) return 0;
  const pa = hit / a.size;
  const pb = hit / b.size;
  return (2 * pa * pb) / (pa + pb);
}

/** ข้อความสั้นกว่านี้ยังไม่พอให้เดา — "ค่า" ตรงกับทุกอย่าง. */
const MIN_CHARS = 3;

/**
 * ความยาวที่นับได้จริง — ไม่นับวรรณยุกต์และสระที่ลอยอยู่บนตัวอักษร.
 *
 * "ค่า" ยาว 3 ตัวในสายตาของ JavaScript (ค + ไม้เอก + า) แต่สำหรับคนอ่านมันคือ
 * คำเดียวสั้น ๆ ที่ขึ้นต้นค่าใช้จ่ายแทบทุกรายการ ถ้านับ 3 แล้วเริ่มเดา ระบบจะ
 * เสนอหมวดตั้งแต่ยังไม่มีใครพิมพ์อะไรที่ชี้เฉพาะเลย
 */
function visibleLength(s: string): number {
  // เครื่องหมายไทยที่ไม่กินที่: ไม้หันอากาศ สระบน/ล่าง วรรณยุกต์ การันต์
  return s.replace(/[ัิ-ฺ็-๎\s]+/g, '').length;
}
/** ต่ำกว่านี้ถือว่าไม่เหมือน. */
const MIN_MATCH = 0.4;
/** ต่ำกว่านี้ไม่เสนอ — ข้อเสนอที่ผิดบ่อย แย่กว่าไม่มีข้อเสนอ. */
const MIN_SCORE = 0.5;

/**
 * หมวดที่น่าจะใช่ จากรายละเอียดที่กำลังพิมพ์.
 *
 * คะแนนของแต่ละหมวด = ความเหมือนที่ดีที่สุดที่เจอ บวกโบนัสเล็กน้อยตามจำนวน
 * ครั้งที่เคยคีย์แบบนั้น — ร้านที่คีย์ "ค่าไฟ" เดือนละครั้งมาสิบเดือน ควรชนะ
 * รายการเดียวที่บังเอิญเหมือนกว่านิดหน่อย
 *
 * คืน null เมื่อยังพิมพ์สั้นเกินไป หรือไม่มีอะไรใกล้พอ
 */
export function suggestCategory(
  description: string,
  past: PastExpense[],
  options?: { allowed?: readonly string[] },
): CategorySuggestion | null {
  const text = (description ?? '').trim();
  if (visibleLength(text) < MIN_CHARS) return null;

  const allowed = options?.allowed ? new Set(options.allowed) : null;
  const target = grams(text);
  if (target.size === 0) return null;

  type Acc = { best: number; seen: number; because: string; recent: string };
  const byCategory = new Map<string, Acc>();

  for (const p of past) {
    const cat = (p.category ?? '').trim();
    const desc = (p.description ?? '').trim();
    if (!cat || !desc) continue;
    if (allowed && !allowed.has(cat)) continue;
    const sim = similarity(target, grams(desc));
    if (sim < MIN_MATCH) continue;
    const acc = byCategory.get(cat) ?? { best: 0, seen: 0, because: desc, recent: '' };
    acc.seen += 1;
    if (sim > acc.best) {
      acc.best = sim;
      acc.because = desc;
    }
    if ((p.paidOn ?? '') > acc.recent) acc.recent = p.paidOn ?? '';
    byCategory.set(cat, acc);
  }
  if (byCategory.size === 0) return null;

  let winner: CategorySuggestion | null = null;
  for (const [category, acc] of byCategory) {
    /*
      โบนัสความถี่ตันที่ +0.15 โดยตั้งใจ.

      ถ้าปล่อยให้จำนวนครั้งโตได้เรื่อย ๆ หมวดที่ใช้บ่อยที่สุดในร้านจะชนะทุก
      ข้อความในที่สุด แม้แต่ข้อความที่ไม่เหมือนมันเลย ความเหมือนต้องเป็นตัวหลัก
      เสมอ ความถี่เป็นแค่ตัวตัดสินเมื่อสูสี
    */
    const score = Math.min(1, acc.best + Math.min(0.15, acc.seen * 0.03));
    if (score < MIN_SCORE) continue;
    if (!winner || score > winner.score) {
      winner = {
        category,
        because: acc.because,
        seen: acc.seen,
        score: Math.round(score * 100) / 100,
      };
    }
  }
  return winner;
}
