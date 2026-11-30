'use client';

import { fmtThaiDayString } from '@/lib/domain/format';
import { FILM_SUB_UNIT } from '@/lib/domain/unitSize';
import { REORDER_CATEGORY, type StockReport, type StockReportRow } from '@/lib/domain/stockReport';

/**
 * รายงานสต็อก: ยกมา · รับเข้า · ใช้ไป · คงเหลือ (ร้านขอ 30 พ.ย. 2569).
 *
 * ━━ หน้าตาเดียวกับรายงานขายส่ง (ร้านตีกลับรอบแรก 30 พ.ย. 2569) ━━
 *
 * รอบแรกเป็นตารางยาวใบเดียว มีชื่อหมวดคั่นเป็นบรรทัดเล็ก ๆ ร้านบอกว่า "ดูยากไป
 * ไม่เป็นหมวดหมู่ สัดส่วนยังไม่พอดี" ซึ่งถูก — หัวข้อที่เป็นแค่ข้อความบรรทัด
 * หนึ่ง ไม่ได้แยกอะไรออกจากกันเลยเมื่อกวาดตา
 *
 * รายงานขายส่งแก้ปัญหาเดียวกันนี้ไปแล้วและร้านอ่านมันออก จึงยืมมาทั้งชุด:
 *
 *   1. การ์ดหนึ่งใบต่อหนึ่งชนิดสินค้า — ขอบการ์ดคือสิ่งที่แยกหมวด ไม่ใช่ตัวหนา
 *   2. หัวการ์ดเป็นแถบสีอ่อน ชื่อหมวดตัวใหญ่ซ้าย ยอดสรุปของหมวดอยู่ขวา
 *   3. แถวหัวข้อใหญ่ที่ใช้ colSpan แบ่งคอลัมน์เป็นสามเรื่อง พร้อมกรอบสี
 *      (`.report-sections` ใน globals.css — ชุดเดียวกับที่ขายส่งใช้ ทั้งบนจอ
 *      และบนกระดาษ จึงไม่มีสีสองชุดให้ต้องจำว่าต้องแก้ทั้งคู่)
 *   4. แถวรวมของหมวดปิดท้ายทุกการ์ด
 *
 * ━━ หน่วยอยู่ที่หัวการ์ด ไม่ใช่ต่อท้ายทุกตัวเลข ━━
 *
 * สินค้าในหมวดเดียวกันวัดด้วยหน่วยเดียวกันทั้งหมด — ฟิล์มเป็นตารางฟุต ลำโพง
 * เป็นชิ้น การเขียนหน่วยกำกับทุกช่องจึงเป็นคำซ้ำที่เบียดตัวเลขให้แคบลง
 * (รอบแรกเขียนว่า "6 หน่วยย่อย" ต่อท้ายจำนวนลำโพง ซึ่งไม่ใช่คำที่ใครใช้พูด)
 */

const cell = { padding: '6px 8px', verticalAlign: 'top' as const };
const num = { ...cell, textAlign: 'right' as const, whiteSpace: 'nowrap' as const };

const fmtNum = (n: number) =>
  n.toLocaleString('th-TH', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** จำนวนในหน่วยที่สั่งซื้อ — บรรทัดเล็กใต้ตัวเลขหลัก มีเฉพาะของที่สั่งเป็นม้วน. */
function SellQty({ main, qty, unit }: { main: number; qty: number; unit: string }) {
  if (!unit || Math.abs(main - qty) < 0.005) return null;
  return (
    <span className="block" style={{ color: 'var(--ink-faint)', fontWeight: 400 }}>
      {fmtNum(qty)} {unit}
    </span>
  );
}

function Qty({
  main,
  qty,
  unit,
  className,
  bold,
  tone,
}: {
  main: number;
  qty: number;
  unit: string;
  className: string;
  bold?: boolean;
  tone?: string;
}) {
  return (
    <td className={className} style={{ ...num, fontWeight: bold ? 800 : undefined, color: tone }}>
      {main ? fmtNum(main) : <span style={{ color: 'var(--ink-faint)' }}>—</span>}
      {!!main && <SellQty main={main} qty={qty} unit={unit} />}
    </td>
  );
}

export function StockReportView({
  report,
  from,
  to,
  shopLabel,
  lowSqft,
}: {
  report: StockReport;
  from: string;
  to: string;
  shopLabel: string;
  lowSqft: number;
}) {
  const { rows, totals, reorderCount } = report;
  const categories = [...new Set(rows.map((r) => r.product.category))].sort((a, b) =>
    a.localeCompare(b, 'th'),
  );

  return (
    <div>
      <div className="flex items-baseline gap-2 flex-wrap mb-3">
        <p className="text-base font-bold">รายงานสต็อกสินค้า</p>
        <span className="text-xs" style={{ color: 'var(--ink-soft)' }}>
          {shopLabel} · {fmtThaiDayString(from)} – {fmtThaiDayString(to)}
        </span>
      </div>

      {/* ตัวเลขที่คนเปิดรายงานนี้มาหา อยู่บนสุดก่อนตาราง */}
      <div className="flex gap-2 flex-wrap mb-3">
        <Stat label="คงเหลือรวม (ฟิล์ม)" value={`${fmtNum(totals.closingSqft)} ตร.ฟ.`} strong />
        <Stat label="รับเข้า" value={`${fmtNum(totals.receivedSqft)} ตร.ฟ.`} />
        <Stat label="ใช้ไป" value={`${fmtNum(totals.usedSqft)} ตร.ฟ.`} />
        <Stat
          label={`ต้องเบิก (${REORDER_CATEGORY} ต่ำกว่า ${lowSqft} ตร.ฟ.)`}
          value={`${reorderCount} รายการ`}
          warn={reorderCount > 0}
        />
      </div>

      {rows.length === 0 && (
        <p className="card p-4 text-sm" style={{ color: 'var(--ink-soft)' }}>
          ไม่มีสินค้าที่ตรงกับตัวกรองนี้
        </p>
      )}

      <div className="flex flex-col gap-3">
        {categories.map((cat) => (
          <CategoryCard key={cat} cat={cat} rows={rows.filter((r) => r.product.category === cat)} />
        ))}
      </div>

      {rows.length > 0 && <CarSummary rows={rows} categories={categories} />}

      <p className="text-xs mt-2" style={{ color: 'var(--ink-faint)' }}>
        สินค้าที่ไม่มีความเคลื่อนไหวในช่วงนี้ แสดงยอดคงเหลือ ณ ปัจจุบัน · เตือน “ให้เบิก” เฉพาะ
        {REORDER_CATEGORY}ที่เหลือต่ำกว่า {lowSqft} ตร.ฟ.
      </p>
    </div>
  );
}

/**
 * จำนวนคัน/ใบงาน อยู่ท้ายรายงาน ไม่ใช่ในแถวสินค้า (ร้านแจ้ง 30 พ.ย. 2569).
 *
 * รถคันเดียวติดได้ทั้งฟิล์มกรองแสง ฟิล์มกันรอย และเครื่องเสียง การเขียน "1 คัน"
 * ไว้ในแถวของสินค้าแต่ละตัว ทำให้ตัวเลขถูกอ่านว่าเป็นของสินค้านั้น แล้วพอกวาด
 * ตาลงมาก็เหมือนมีรถสามคัน ทั้งที่เป็นคันเดียว — และไม่มีใครรู้ว่ามันบวกกัน
 * ไม่ได้จนกว่าจะมีคนบวกแล้วเอาไปใช้
 *
 * ย้ายลงมาข้างล่างเป็นบล็อกของตัวเอง ที่นับใบงานที่ไม่ซ้ำกันจริง ๆ — ทั้งราย
 * หมวดและรวมทั้งรายงาน
 *
 * "ทั้งหมด" ไม่เท่ากับ ใช้ปกติ + งานแก้ เพราะรถที่ทั้งติดของใหม่และต้องแก้
 * อยู่ในทั้งสองฝั่ง ตัวเลขที่สามจึงต้องมี ไม่ใช่ให้คนบวกเอง
 */
function CarSummary({ rows, categories }: { rows: StockReportRow[]; categories: string[] }) {
  const count = (list: StockReportRow[], pick: (r: StockReportRow) => string[]) =>
    new Set(list.flatMap(pick)).size;
  const line = (list: StockReportRow[]) => ({
    normal: count(list, (r) => r.ticketsNormal),
    rework: count(list, (r) => r.ticketsRework),
    all: count(list, (r) => [...r.ticketsNormal, ...r.ticketsRework]),
  });
  const totals = line(rows);
  if (totals.all === 0) return null;

  return (
    <div className="card p-4 mt-3">
      <div
        className="flex items-baseline justify-between gap-3 flex-wrap mb-2 rounded-xl px-3 py-2"
        style={{ background: 'var(--surface-2, rgba(127,127,127,0.08))' }}
      >
        <p className="text-base font-bold">
          จำนวนคัน / ใบงาน
          <span className="text-xs font-normal ml-2" style={{ color: 'var(--ink-faint)' }}>
            นับใบงานที่ไม่ซ้ำกัน
          </span>
        </p>
        <p className="text-sm">
          <span style={{ color: 'var(--ink-soft)' }}>ทั้งหมด</span> <b>{totals.all}</b>{' '}
          <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
            คัน
          </span>
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs" style={{ borderCollapse: 'collapse', minWidth: 420 }}>
          <thead>
            <tr style={{ color: 'var(--ink-soft)', textAlign: 'left' }}>
              <th style={cell}>ชนิดสินค้า</th>
              <th style={num}>ใช้ปกติ</th>
              <th style={num}>งานแก้ไข/ของเสีย</th>
              <th style={num}>ทั้งหมด</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => {
              const l = line(rows.filter((r) => r.product.category === cat));
              if (l.all === 0) return null;
              return (
                <tr key={cat} style={{ borderTop: '1px solid var(--line)' }}>
                  <td style={cell}>{cat}</td>
                  <td style={num}>{l.normal || '—'}</td>
                  <td style={{ ...num, color: l.rework ? '#8A4B12' : undefined }}>
                    {l.rework || '—'}
                  </td>
                  <td style={{ ...num, fontWeight: 700 }}>{l.all}</td>
                </tr>
              );
            })}
            <tr style={{ borderTop: '1.5px solid var(--line-strong)', fontWeight: 700 }}>
              <td style={cell}>รวมทุกหมวด</td>
              <td style={num}>{totals.normal || '—'}</td>
              <td style={num}>{totals.rework || '—'}</td>
              <td style={{ ...num, fontWeight: 800 }}>{totals.all}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs mt-2" style={{ color: 'var(--ink-faint)' }}>
        รถคันเดียวใช้สินค้าได้หลายชนิด ตัวเลขรายหมวดจึงบวกกันไม่ได้ · รถที่ทั้งติดของใหม่และต้องแก้
        อยู่ในทั้งสองช่อง “ทั้งหมด” จึงไม่เท่ากับผลบวก
      </p>
    </div>
  );
}

function CategoryCard({ cat, rows }: { cat: string; rows: StockReportRow[] }) {
  const unit = rows[0]?.subUnit === FILM_SUB_UNIT ? FILM_SUB_UNIT : 'ชิ้น';
  const reorder = rows.filter((r) => r.reorder).length;
  const sum = (pick: (r: StockReportRow) => number) => rows.reduce((a, r) => a + pick(r), 0);
  const closing = sum((r) => r.sqft.closing);

  return (
    <div className="card p-4">
      {/*
        ชื่อหมวดต้องเห็นว่าเป็นหัวเรื่อง ไม่ใช่ข้อความบรรทัดหนึ่ง — หลักเดียวกับ
        หัวการ์ดของรายงานขายส่ง รายงานยาวถูกอ่านด้วยการกวาดตาหาหมวด
      */}
      <div
        className="flex items-baseline justify-between gap-3 flex-wrap mb-2 rounded-xl px-3 py-2"
        style={{ background: 'var(--surface-2, rgba(127,127,127,0.08))' }}
      >
        <p className="text-base font-bold">
          {cat}
          <span className="text-xs font-normal ml-2" style={{ color: 'var(--ink-faint)' }}>
            {rows.length} รายการ · ตัวเลขเป็น {unit}
          </span>
        </p>
        <p className="text-sm">
          <span style={{ color: 'var(--ink-soft)' }}>คงเหลือ</span> <b>{fmtNum(closing)}</b>{' '}
          <span className="text-xs" style={{ color: 'var(--ink-faint)' }}>
            {unit}
          </span>
          {reorder > 0 && (
            <span className="text-xs ml-2 font-bold" style={{ color: '#B23A48' }}>
              · ต้องเบิก {reorder} รายการ
            </span>
          )}
        </p>
      </div>

      <div className="overflow-x-auto">
        {/*
          แปดคอลัมน์ต้องการที่ขั้นต่ำ ไม่ใช่บีบให้พอดีจอ — เหตุผลเดียวกับตาราง
          ของขายส่ง: ชื่อฟิล์มที่ถูกหั่นเป็นห้าบรรทัด อ่านยากกว่าการเลื่อนตาราง
        */}
        <table
          className="report-sections w-full text-xs"
          style={{ borderCollapse: 'collapse', minWidth: 760 }}
        >
          <thead>
            {/*
              colSpan ไม่ใช่การตกแต่ง มันคือสิ่งที่บอกว่าช่องเหล่านี้เป็นเรื่อง
              เดียวกัน และกรอบสีคือชุดเดียวกับที่ขายส่งใช้ทั้งบนจอและบนกระดาษ
            */}
            <tr className="section-head" style={{ textAlign: 'center' }}>
              <th style={cell}></th>
              <th className="sec-order" colSpan={2} style={cell}>
                1. ของเข้า
              </th>
              <th className="sec-pay" colSpan={2} style={cell}>
                2. ใช้ไป
              </th>
              <th className="sec-bal" colSpan={2} style={cell}>
                3. คงเหลือ
              </th>
            </tr>
            <tr style={{ color: 'var(--ink-soft)', textAlign: 'left' }}>
              <th style={cell}>สินค้า</th>
              <th className="sec-order" style={num}>
                ยกมา
              </th>
              <th className="sec-order" style={num}>
                รับเข้า
              </th>
              <th className="sec-pay" style={num}>
                ใช้ปกติ
              </th>
              <th className="sec-pay" style={num}>
                งานแก้ไข/ของเสีย
              </th>
              <th className="sec-bal" style={num}>
                คงเหลือ
              </th>
              <th className="sec-bal" style={{ ...cell, width: 72 }}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={`${r.product.shop}-${r.product.id}`}
                style={{
                  borderTop: '1px solid var(--line)',
                  // แถบทั้งแถว — คนกวาดตาหาของที่ต้องสั่ง ไม่ได้อ่านทีละบรรทัด
                  background: r.reorder ? '#FDF0E2' : undefined,
                }}
              >
                <td style={cell}>
                  <span className="block font-medium">{r.product.name}</span>
                  {r.product.shortName && (
                    <span className="block" style={{ color: 'var(--ink-faint)' }}>
                      {r.product.shortName}
                    </span>
                  )}
                </td>
                <Qty
                  main={r.sqft.opening}
                  qty={r.opening}
                  unit={r.sellUnit}
                  className="sec-order"
                />
                <Qty
                  main={r.sqft.received}
                  qty={r.received}
                  unit={r.sellUnit}
                  className="sec-order"
                />
                <Qty
                  main={r.sqft.usedNormal}
                  qty={r.usedNormal}
                  unit={r.sellUnit}
                  className="sec-pay"
                />
                <Qty
                  main={r.sqft.usedRework}
                  qty={r.usedRework}
                  unit={r.sellUnit}
                  className="sec-pay"
                  tone={r.sqft.usedRework > 0 ? '#8A4B12' : undefined}
                />
                <Qty
                  main={r.sqft.closing}
                  qty={r.closing}
                  unit={r.sellUnit}
                  className="sec-bal"
                  bold
                />
                <td className="sec-bal" style={{ ...cell, whiteSpace: 'nowrap' }}>
                  {r.reorder && (
                    <span className="font-bold" style={{ color: '#B23A48' }}>
                      <i className="fa-solid fa-triangle-exclamation" /> ให้เบิก
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {/*
              แถวรวมของหมวด — กรอบสีวิ่งต่อถึงแถวนี้ด้วย กรอบที่ขาดตรงแถวสุดท้าย
              ทำให้ยอดรวมดูเหมือนหลุดออกมาจากกลุ่มที่มันสรุป
            */}
            <tr style={{ borderTop: '1.5px solid var(--line-strong)', fontWeight: 700 }}>
              <td style={cell}>รวม {cat}</td>
              <td className="sec-order" style={num}>
                {fmtNum(sum((r) => r.sqft.opening))}
              </td>
              <td className="sec-order" style={num}>
                {fmtNum(sum((r) => r.sqft.received))}
              </td>
              <td className="sec-pay" style={num}>
                {fmtNum(sum((r) => r.sqft.usedNormal))}
              </td>
              <td className="sec-pay" style={num}>
                {fmtNum(sum((r) => r.sqft.usedRework))}
              </td>
              <td className="sec-bal" style={{ ...num, fontWeight: 800 }}>
                {fmtNum(closing)}
              </td>
              <td className="sec-bal" style={cell}></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  strong,
  warn,
}: {
  label: string;
  value: string;
  strong?: boolean;
  warn?: boolean;
}) {
  return (
    <div
      className="rounded-xl px-3 py-2"
      style={{
        border: `1.5px solid ${warn ? '#D8A83A' : 'var(--line)'}`,
        background: warn ? '#FDF0E2' : strong ? 'var(--paper)' : undefined,
        minWidth: 120,
      }}
    >
      <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
        {label}
      </p>
      <p className={`mt-0.5 ${strong ? 'text-lg font-extrabold' : 'text-sm font-semibold'}`}>
        {value}
      </p>
    </div>
  );
}
