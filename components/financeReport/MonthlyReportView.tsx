'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';

import { captureElement, downloadDataUrl } from '@/lib/print/captureScreen';

import { fmt } from '@/lib/domain/format';
import {
  changePct,
  PL_GROUPS,
  NON_PL_GROUPS,
  UNSPLIT_SALARY,
  type MonthSummary,
} from '@/lib/domain/monthlyFinance';

/**
 * รายงานการเงินรายเดือน — หน้าจอ (docs/DESIGN-monthly-finance-report.md).
 *
 * โครงยึดตามรายงานที่ร้านใช้อยู่ (LP 2569-09) แล้วเพิ่มคอลัมน์เทียบเดือนก่อน
 * ทุกตาราง เพราะสิ่งที่ร้านขอคือ "เปรียบเทียบความเคลื่อนไหว" ซึ่งรายงานเดิมที่
 * มีเดือนเดียวตอบไม่ได้
 *
 * ทุกบรรทัดที่ตัวเลขอาจถูกอ่านผิด มีคำอธิบายพิมพ์ติดไว้ ไม่ใช่ให้ไปถามเอา —
 * รายงานฉบับนี้ถูกเอาไปเสนอผู้บริหาร โดยที่คนทำรายงานอาจไม่ได้อยู่ในห้อง
 */

const MONTH_TH = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function monthLabel(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  if (!y || !mo) return m;
  return `${MONTH_TH[mo - 1]} ${y + 543}`;
}

export function MonthlyReportView({
  month,
  shopIds,
  shops,
  split,
  now,
  prev,
  byShop,
  partialMonth,
  exportAction,
}: {
  month: string;
  shopIds: string[];
  shops: { id: string; name: string }[];
  split: boolean;
  now: MonthSummary;
  prev: MonthSummary;
  byShop: { shop: string; name: string; summary: MonthSummary }[];
  partialMonth: boolean;
  exportAction?: (payload: {
    fileNameBase: string;
    sheets: { sheetName: string; rows: Record<string, string | number>[] }[];
  }) => Promise<{ fileName: string; base64: string } | null>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  function go(next: Record<string, string>) {
    const q = new URLSearchParams(sp.toString());
    q.set('tab', 'monthly');
    for (const [k, v] of Object.entries(next)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    router.push(`${pathname}?${q.toString()}`);
  }

  function toggleShop(id: string) {
    const set = new Set(shopIds);
    if (id === 'all') return go({ shop: '' });
    if (set.has(id)) set.delete(id);
    else set.add(id);
    go({ shop: [...set].join('~') });
  }

  /*
    PDF = ภาพของหน้าจอ ไม่ใช่การจัดหน้าใหม่ให้คล้ายหน้าจอ (ร้านขอ 1 ธ.ค. 2569:
    "ให้แสดงผลเหมือนหน้าเว็บเลย").

    วิธีเดียวกับรายงานรายวันซึ่งร้านเคยบอกว่าตารางเปล่าของเดิม "ดูยากกว่าที่
    เห็นบนหน้าจอ" ผลพลอยได้ที่สำคัญกว่าความง่าย: ภาพกับหน้าจอมาจากการวาดครั้ง
    เดียวกัน จึงไม่มีทางพูดตัวเลขคนละชุด
  */
  const sheetRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [captured, setCaptured] = useState('');
  const [capturedFor, setCapturedFor] = useState('');
  const fileBase = `รายงานการเงินรายเดือน-${month}`;
  const captureKey = `${month}|${[...shopIds].sort().join(',')}`;
  const printReady = captured !== '' && capturedFor === captureKey;

  async function capture(): Promise<string> {
    const node = sheetRef.current;
    if (!node) throw new Error('ยังไม่มีรายงานให้บันทึก');
    const shot = await captureElement(node);
    return shot.dataUrl;
  }

  async function savePdf() {
    setBusy('pdf');
    setErr('');
    try {
      downloadDataUrl(await capture(), `${fileBase}.png`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'บันทึกไฟล์ไม่สำเร็จ');
    } finally {
      setBusy('');
    }
  }

  /*
    พิมพ์ = พิมพ์ "รูปของหน้าจอ" ไม่ใช่พิมพ์หน้าจอตรง ๆ.

    เคยลองซ่อนทุกอย่างรอบ ๆ ด้วย visibility แล้วให้แผ่นรายงานโชว์ ผลคือกระดาษ
    ว่างเปล่า (ร้านแจ้ง 2 ธ.ค. 2569) เพราะ `@media print` ของแอปตั้ง
    `.app-shell { display: none }` ไว้ และ `visibility: visible` ปลุกของที่
    บรรพบุรุษเป็น display:none ไม่ได้

    ทางที่ใช้ได้คือทางเดียวกับรายงานรายวัน: แคปแผ่นรายงานเป็นรูป แล้ววางรูปนั้น
    ไว้ใน `.print-area` ซึ่งเป็นบล็อกเดียวที่สไตล์พิมพ์ของแอปเปิดให้ — และได้
    สิ่งที่ร้านขอพอดี คือ "แสดงผลเหมือนหน้าเว็บเลย"
  */
  /*
    พิมพ์เป็นสองจังหวะ: แตะแรกเตรียมรูป แตะที่สองสั่งพิมพ์.

    การวาดรูปต้อง `await` และพอมี await คั่น Safari บน iPhone ก็ทิ้งคำสั่ง
    พิมพ์ไปเงียบ ๆ (เหตุผลเต็ม: lib/print/userGesture.ts) แตะที่สองจึงสั่ง
    `window.print()` ตรง ๆ ในจังหวะที่นิ้วแตะ

    รูปที่เตรียมไว้ไม่ถูกทิ้งหลังพิมพ์ ครั้งต่อไปจึงเหลือแตะเดียว และจะถูกเตรียม
    ใหม่เมื่อเปลี่ยนเดือนหรือเปลี่ยนสาขา (`capturedFor`)
  */
  async function printSheet() {
    if (printReady) {
      window.print();
      return;
    }
    setBusy('print');
    setErr('');
    try {
      setCaptured(await capture());
      setCapturedFor(captureKey);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'เตรียมไฟล์พิมพ์ไม่สำเร็จ');
    } finally {
      setBusy('');
    }
  }

  async function saveExcel() {
    if (!exportAction) return;
    setBusy('excel');
    setErr('');
    try {
      const res = await exportAction({ fileNameBase: fileBase, sheets: excelSheets() });
      if (res) downloadBase64(res.base64, res.fileName);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'สร้างไฟล์ Excel ไม่สำเร็จ');
    } finally {
      setBusy('');
    }
  }

  /** ชีตใน Excel เรียงตามหัวข้อบนหน้าจอ ชีตละหัวข้อ. */
  function excelSheets() {
    const cmp = (label: string, a: number, b: number) => ({
      รายการ: label,
      เดือนนี้: a,
      เดือนก่อน: b,
      เปลี่ยนแปลง: Number((a - b).toFixed(2)),
      'เปลี่ยนแปลง %': changePct(a, b) ?? '',
    });
    return [
      {
        sheetName: 'ภาพรวม',
        rows: [
          cmp('รายได้สุทธิ', now.revenue.net, prev.revenue.net),
          cmp('ต้นทุนขายและบริการ', now.costOfSales, prev.costOfSales),
          cmp('กำไรขั้นต้น', now.grossProfit, prev.grossProfit),
          cmp('ค่าใช้จ่ายดำเนินงาน', now.expenses.operating, prev.expenses.operating),
          cmp('กำไรจากการดำเนินงาน', now.operatingProfit, prev.operatingProfit),
          cmp('ต้นทุนทางการเงิน', now.expenses.finance, prev.expenses.finance),
          cmp('กำไรก่อนภาษี', now.preTaxProfit, prev.preTaxProfit),
        ],
      },
      {
        sheetName: 'รายได้',
        rows: [
          cmp('ยอดขายก่อนหักส่วนลด', now.revenue.gross, prev.revenue.gross),
          cmp('ส่วนลดที่ให้ลูกค้า', now.revenue.discount, prev.revenue.discount),
          cmp('ยอดที่เรียกเก็บลูกค้า (รวม VAT)', now.revenue.billed, prev.revenue.billed),
          cmp('VAT ที่ต้องนำส่ง', now.revenue.vat, prev.revenue.vat),
          cmp('รายได้สุทธิ', now.revenue.net, prev.revenue.net),
        ],
      },
      {
        sheetName: 'ขายแยกชนิดสินค้า',
        rows: cats.map((c) => ({
          ชนิดสินค้า: c.name,
          งาน: c.docs,
          เดือนนี้: c.amount,
          เดือนก่อน: c.prev,
          'เปลี่ยนแปลง %': changePct(c.amount, c.prev) ?? '',
        })),
      },
      {
        sheetName: 'ค่าใช้จ่าย',
        rows: now.expenses.groups.flatMap((g) => [
          { หมวดใหญ่: g.name, หมวดย่อย: '', เดือนนี้: g.total, เดือนก่อน: prevTotalOf(g.name) },
          ...g.lines.map((l) => ({
            หมวดใหญ่: g.name,
            หมวดย่อย: l.category,
            เดือนนี้: l.amount,
            เดือนก่อน: prevLineOf(g.name, l.category),
          })),
        ]),
      },
      {
        sheetName: 'ลูกหนี้เจ้าหนี้',
        rows: [
          cmp('ค้างรับ', now.outstanding.receivable, prev.outstanding.receivable),
          cmp(
            '— ในนั้นเป็นเช็ครอเคลียริ่ง',
            now.outstanding.unclearedCheques,
            prev.outstanding.unclearedCheques,
          ),
          cmp('ค่าใช้จ่ายค้างจ่าย', now.payables, prev.payables),
          cmp('รายได้รับล่วงหน้า', now.outstanding.deferred, prev.outstanding.deferred),
          cmp(
            '— ในนั้นเป็นมัดจำงานที่ยังไม่ส่งมอบ',
            now.outstanding.deposits,
            prev.outstanding.deposits,
          ),
        ],
      },
      ...(byShop.length
        ? [
            {
              sheetName: 'แยกรายสาขา',
              rows: byShop.map((b) => ({
                สาขา: b.name,
                รายได้สุทธิ: b.summary.revenue.net,
                ต้นทุนขายและบริการ: b.summary.costOfSales,
                กำไรขั้นต้น: b.summary.grossProfit,
                ค่าใช้จ่ายดำเนินงาน: b.summary.expenses.operating,
                กำไรจากการดำเนินงาน: b.summary.operatingProfit,
              })),
            },
          ]
        : []),
    ];
  }

  const scope =
    shopIds.length === 0
      ? 'ทุกสาขา'
      : shopIds.map((id) => shops.find((s) => s.id === id)?.name ?? id).join(' · ');

  const revenueRows = [
    { label: 'ยอดขายก่อนหักส่วนลด', now: now.revenue.gross, prev: prev.revenue.gross },
    {
      label: 'หัก ส่วนลดที่ให้ลูกค้า',
      now: -now.revenue.discount,
      prev: -prev.revenue.discount,
    },
    {
      label: 'ยอดที่เรียกเก็บลูกค้า (รวม VAT)',
      now: now.revenue.billed,
      prev: prev.revenue.billed,
      rule: true,
    },
    { label: 'หัก VAT ที่ต้องนำส่ง', now: -now.revenue.vat, prev: -prev.revenue.vat },
    {
      label: 'รายได้สุทธิ (ฐานคิดกำไร)',
      now: now.revenue.net,
      prev: prev.revenue.net,
      total: true,
    },
  ];

  const cats = (() => {
    const keys = new Set([
      ...Object.keys(now.revenue.byCategory),
      ...Object.keys(prev.revenue.byCategory),
    ]);
    return [...keys]
      .map((k) => ({
        name: k,
        amount: now.revenue.byCategory[k]?.amount ?? 0,
        docs: now.revenue.byCategory[k]?.docs ?? 0,
        prev: prev.revenue.byCategory[k]?.amount ?? 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  })();

  // กลุ่มที่เงินออกจริงแต่ไม่เข้างบ (ซื้อสต็อก, สินทรัพย์ถาวร) ไม่อยู่ในตารางนี้
  const opGroups = now.expenses.groups.filter(
    (g) => !NON_PL_GROUPS.includes(g.name) && g.name !== 'ต้นทุนขายและบริการ',
  );
  const prevTotalOf = (name: string) =>
    prev.expenses.groups.find((g) => g.name === name)?.total ?? 0;
  const prevLineOf = (group: string, category: string) =>
    prev.expenses.groups.find((g) => g.name === group)?.lines.find((l) => l.category === category)
      ?.amount ?? 0;

  const miscShare = (() => {
    const total = now.expenses.operating;
    if (!total) return 0;
    const misc =
      now.expenses.groups
        .find((g) => g.name === 'ค่าใช้จ่ายในการบริหาร')
        ?.lines.find((l) => l.category === 'ค่าใช้จ่ายเบ็ดเตล็ด')?.amount ?? 0;
    return (misc / total) * 100;
  })();

  return (
    <div className="fade-page">
      {/* ───────────────────── แถบควบคุม ───────────────────── */}
      <div className="card p-4 mb-4 flex flex-wrap gap-4 items-end">
        <div>
          <label className="text-xs block mb-1" style={{ color: 'var(--ink-soft)' }}>
            เดือน
          </label>
          <input
            type="month"
            aria-label="เลือกเดือน"
            value={month}
            onChange={(e) => go({ m: e.target.value })}
            className="field text-sm px-3 py-2"
          />
        </div>

        <div className="min-w-0">
          <span className="text-xs block mb-1" style={{ color: 'var(--ink-soft)' }}>
            สาขา
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => toggleShop('all')}
              aria-pressed={shopIds.length === 0}
              className="text-xs px-3 py-1.5 rounded-full font-semibold"
              style={chipStyle(shopIds.length === 0)}
            >
              ทุกสาขา
            </button>
            {shops.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleShop(s.id)}
                aria-pressed={shopIds.includes(s.id)}
                className="text-xs px-3 py-1.5 rounded-full font-semibold"
                style={chipStyle(shopIds.includes(s.id))}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="text-xs block mb-1" style={{ color: 'var(--ink-soft)' }}>
            การแสดงผล
          </span>
          <div className="flex">
            {[
              { id: '', label: 'รวมเป็นยอดเดียว' },
              { id: '1', label: 'แยกคอลัมน์รายสาขา' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => go({ split: m.id })}
                aria-pressed={split === (m.id === '1')}
                className="text-xs px-3 py-1.5 font-semibold first:rounded-l-full last:rounded-r-full"
                style={chipStyle(split === (m.id === '1'))}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ml-auto flex gap-2 items-end">
          <button
            type="button"
            onClick={saveExcel}
            disabled={!exportAction || busy !== ''}
            className="btn-outline text-xs px-3 py-2 rounded-lg font-semibold"
          >
            <i className="fa-solid fa-file-excel mr-1.5" style={{ color: '#1D6F42' }} />
            {busy === 'excel' ? 'กำลังสร้าง…' : 'Excel'}
          </button>
          <button
            type="button"
            onClick={savePdf}
            disabled={busy !== ''}
            className="btn-outline text-xs px-3 py-2 rounded-lg font-semibold"
          >
            <i className="fa-solid fa-image mr-1.5" style={{ color: '#2F5B9C' }} />
            {busy === 'pdf' ? 'กำลังบันทึก…' : 'บันทึกเป็นรูป'}
          </button>
          <button
            type="button"
            onClick={printSheet}
            disabled={busy !== ''}
            className="btn-outline text-xs px-3 py-2 rounded-lg font-semibold"
          >
            <i className="fa-solid fa-file-pdf mr-1.5" style={{ color: '#C0392B' }} />
            {busy === 'print' ? 'กำลังเตรียม…' : printReady ? 'พิมพ์เลย' : 'พิมพ์ / PDF'}
          </button>
        </div>
      </div>

      {err && (
        <p className="text-xs mb-3 px-3 py-2 rounded-lg" role="alert" style={warn}>
          {err}
        </p>
      )}

      {/* ───────────────────── หัวรายงาน ───────────────────── */}
      {/*
        ไม่ใส่ `print-area` — คลาสนั้นคือ display:none บนจอ สำหรับใบที่มีไว้พิมพ์
        อย่างเดียว รายงานนี้ตรงข้าม: สิ่งที่พิมพ์ออกไปคือหน้าจอนี้เอง
      */}
      <div className="card p-5 finance-sheet" ref={sheetRef}>
        <div
          className="flex flex-wrap items-baseline gap-x-5 gap-y-1 pb-3 mb-4"
          style={{ borderBottom: '2px solid var(--ink)' }}
        >
          <h2 className="text-lg font-bold">ภาพรวมผลการดำเนินงาน</h2>
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            ประจำเดือน {monthLabel(month)} · {scope}
          </p>
        </div>

        {partialMonth && (
          <p className="text-xs mb-3 px-3 py-2 rounded-lg" style={warn}>
            <i className="fa-solid fa-circle-exclamation mr-1.5" />
            เดือนนี้ยังไม่จบ — เทียบกับเดือนก่อนที่เต็มเดือนแล้ว ตัวเลขจะดูตกเป็นธรรมดา
          </p>
        )}

        {/* การ์ดสรุป */}
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">
          <Tile label="รายได้สุทธิ" value={now.revenue.net} prev={prev.revenue.net} lead />
          <Tile label="ต้นทุนขายและบริการ" value={now.costOfSales} prev={prev.costOfSales} invert />
          <Tile
            label="กำไรขั้นต้น"
            value={now.grossProfit}
            prev={prev.grossProfit}
            note={pctOf(now.grossProfit, now.revenue.net)}
          />
          <Tile
            label="ค่าใช้จ่ายดำเนินงาน"
            value={now.expenses.operating}
            prev={prev.expenses.operating}
            invert
          />
          <Tile
            label="กำไรจากการดำเนินงาน"
            value={now.operatingProfit}
            prev={prev.operatingProfit}
            note={pctOf(now.operatingProfit, now.revenue.net)}
            lead
          />
          <Tile label="กำไรก่อนภาษี" value={now.preTaxProfit} prev={prev.preTaxProfit} />
        </div>

        {/* ① รายได้ */}
        <Section tone="sales" title="① รายได้" note="นับเมื่อส่งมอบงานแล้ว และเก็บเงินครบแล้ว">
          <Table head={['รายการ', 'เดือนนี้', 'เดือนก่อน', 'เปลี่ยนแปลง', '%']}>
            {revenueRows.map((r) => (
              <Row key={r.label} {...r} />
            ))}
          </Table>
          <Memo>
            <b>ส่วนลดอยู่บรรทัดบนสุด ไม่ซ่อนในยอดสุทธิ</b> — ถ้าไม่แสดงคู่กับยอดก่อนหัก
            เดือนที่ลดราคาหนักเพื่อดันยอด จะหน้าตาเหมือนเดือนที่ขายได้น้อยกว่าเฉย ๆ
          </Memo>

          <h3 className="text-xs font-semibold mt-4 mb-2" style={{ color: 'var(--ink-soft)' }}>
            แยกตามชนิดสินค้า
          </h3>
          <Table head={['ชนิดสินค้า', 'งาน', 'เดือนนี้', 'สัดส่วน', 'เดือนก่อน', '%']}>
            {cats.map((c) => (
              <tr key={c.name}>
                <td>{c.name}</td>
                <td className="num">{c.docs || '—'}</td>
                <td className="num">{fmt(c.amount)}</td>
                <td className="num">{pctOf(c.amount, now.revenue.billed)}</td>
                <td className="num prev-col">{fmt(c.prev)}</td>
                <td className="num">
                  <Delta now={c.amount} prev={c.prev} />
                </td>
              </tr>
            ))}
            <tr className="total">
              <td>รวมทั้งหมด</td>
              <td className="num">{now.revenue.docs}</td>
              <td className="num">{fmt(now.revenue.billed)}</td>
              <td className="num">100%</td>
              <td className="num prev-col">{fmt(prev.revenue.billed)}</td>
              <td className="num">
                <Delta now={now.revenue.billed} prev={prev.revenue.billed} />
              </td>
            </tr>
          </Table>
        </Section>

        {/* ② ต้นทุน */}
        <Section
          tone="cost"
          title="② ต้นทุนขายและบริการ"
          note="วัสดุจากล็อตที่งานนั้นตัดจริง + ค่าแรงที่ทำให้งานเสร็จ"
        >
          <Table head={['รายการ', 'เดือนนี้', '% รายได้', 'เดือนก่อน', 'เปลี่ยนแปลง']}>
            <tr>
              <td>วัสดุที่ใช้ไป (จากล็อตที่ตัดจริง)</td>
              <td className="num">{fmt(now.revenue.materialCost)}</td>
              <td className="num">{pctOf(now.revenue.materialCost, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.revenue.materialCost)}</td>
              <td className="num">{fmt(now.revenue.materialCost - prev.revenue.materialCost)}</td>
            </tr>
            {(now.expenses.groups.find((g) => g.name === 'ต้นทุนขายและบริการ')?.lines ?? []).map(
              (l) => (
                <tr key={l.category}>
                  <td>{l.category}</td>
                  <td className="num">{fmt(l.amount)}</td>
                  <td className="num">{pctOf(l.amount, now.revenue.net)}</td>
                  <td className="num prev-col">
                    {fmt(prevLineOf('ต้นทุนขายและบริการ', l.category))}
                  </td>
                  <td className="num">
                    {fmt(l.amount - prevLineOf('ต้นทุนขายและบริการ', l.category))}
                  </td>
                </tr>
              ),
            )}
            <tr className="total">
              <td>รวมต้นทุนขายและบริการ</td>
              <td className="num">{fmt(now.costOfSales)}</td>
              <td className="num">{pctOf(now.costOfSales, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.costOfSales)}</td>
              <td className="num">{fmt(now.costOfSales - prev.costOfSales)}</td>
            </tr>
            <tr className="total">
              <td>กำไรขั้นต้น</td>
              <td className="num">{fmt(now.grossProfit)}</td>
              <td className="num">{pctOf(now.grossProfit, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.grossProfit)}</td>
              <td className="num">{fmt(now.grossProfit - prev.grossProfit)}</td>
            </tr>
          </Table>

          {now.expenses.unsplitSalary > 0 && (
            <p className="text-xs mt-2 px-3 py-2 rounded-lg" style={warn}>
              <i className="fa-solid fa-triangle-exclamation mr-1.5" />
              <b>กำไรขั้นต้นสูงเกินจริงอยู่</b> — มี &ldquo;เงินเดือน&rdquo; ก้อนรวม{' '}
              {fmt(now.expenses.unsplitSalary)} บาท ที่ยังไม่ได้แยกค่าแรงช่างออกจากเงินเดือนออฟฟิศ
              ค่าแรงช่างส่วนนั้นควรอยู่ในต้นทุนบริการ ไม่ใช่ค่าใช้จ่ายบริหาร
            </p>
          )}
          <p className="text-xs mt-2 px-3 py-2 rounded-lg" style={warn}>
            <i className="fa-solid fa-circle-info mr-1.5" />
            ค่าเช่าและค่าสาธารณูปโภคอยู่ในค่าใช้จ่ายบริหารทั้งก้อน ไม่ปันส่วนเข้าต้นทุนบริการ
            (ร้านเลือกไว้) — กำไรขั้นต้นจึงสูงกว่าความจริงเล็กน้อย
          </p>
        </Section>

        {/* ③ ค่าใช้จ่าย */}
        <Section tone="cost" title="③ ค่าใช้จ่ายดำเนินงาน" note="% คิดจากรายได้สุทธิ">
          <Table head={['หมวด', 'เดือนนี้', '% รายได้', 'เดือนก่อน', 'เปลี่ยนแปลง']}>
            {opGroups.map((g) => (
              <GroupRows
                key={g.name}
                group={g}
                net={now.revenue.net}
                prevTotal={prevTotalOf(g.name)}
                prevLine={(c) => prevLineOf(g.name, c)}
              />
            ))}
            <tr className="total">
              <td>รวมค่าใช้จ่ายดำเนินงาน</td>
              <td className="num">{fmt(now.expenses.operating)}</td>
              <td className="num">{pctOf(now.expenses.operating, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.expenses.operating)}</td>
              <td className="num">{fmt(now.expenses.operating - prev.expenses.operating)}</td>
            </tr>
            <tr className="total">
              <td>กำไรจากการดำเนินงาน</td>
              <td className="num">{fmt(now.operatingProfit)}</td>
              <td className="num">{pctOf(now.operatingProfit, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.operatingProfit)}</td>
              <td className="num">{fmt(now.operatingProfit - prev.operatingProfit)}</td>
            </tr>
            <tr>
              <td>ต้นทุนทางการเงิน</td>
              <td className="num">{fmt(now.expenses.finance)}</td>
              <td className="num">{pctOf(now.expenses.finance, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.expenses.finance)}</td>
              <td className="num">{fmt(now.expenses.finance - prev.expenses.finance)}</td>
            </tr>
            <tr className="total">
              <td>กำไรก่อนภาษี</td>
              <td className="num">{fmt(now.preTaxProfit)}</td>
              <td className="num">{pctOf(now.preTaxProfit, now.revenue.net)}</td>
              <td className="num prev-col">{fmt(prev.preTaxProfit)}</td>
              <td className="num">{fmt(now.preTaxProfit - prev.preTaxProfit)}</td>
            </tr>
          </Table>

          {miscShare > 5 && (
            <p className="text-xs mt-2 px-3 py-2 rounded-lg" style={warn}>
              <i className="fa-solid fa-circle-exclamation mr-1.5" />
              ค่าใช้จ่ายเบ็ดเตล็ดเป็น {miscShare.toFixed(1)}% ของค่าใช้จ่ายดำเนินงาน —
              มากขนาดนี้มักแปลว่ามีหมวดที่ควรมีแต่ยังไม่มี ไม่ใช่เดือนนี้จุกจิกเยอะ
            </p>
          )}
          {now.expenses.ungrouped > 0 && (
            <p className="text-xs mt-2 px-3 py-2 rounded-lg" style={warn}>
              <i className="fa-solid fa-circle-exclamation mr-1.5" />
              มีค่าใช้จ่าย {fmt(now.expenses.ungrouped)} บาท ในหมวดที่ยังไม่ได้จัดกลุ่ม —
              ให้แอดมินกด “ตั้งหมวดใหญ่” ในหน้าค่าใช้จ่าย ไม่งั้นมันจะไม่เข้าบรรทัดไหนของงบ
            </p>
          )}
          <Memo>
            <b>ซื้อของเข้าสต็อกไม่อยู่ในตารางนี้</b> — มันคือเงินที่จ่ายออก ไม่ใช่ต้นทุนของที่ ขายไป
            เดือนนี้ซื้อเข้ามา {fmt(now.expenses.stockPurchases)} บาท ซึ่งจะกลายเป็นต้นทุน
            ตอนขายออกไป
            {now.expenses.fixedAssets > 0 && (
              <>
                {' · '}
                <b>สร้าง/ตกแต่งร้านและของที่ใช้ได้หลายปี ก็ไม่อยู่ในตารางนี้</b> เดือนนี้จ่ายไป{' '}
                {fmt(now.expenses.fixedAssets)} บาท ซึ่งจะทยอยเข้างบเป็นค่าเสื่อมราคารายเดือน
                ไม่ใช่ลงทั้งก้อนในเดือนที่จ่าย
              </>
            )}
          </Memo>
        </Section>

        {/* ⑤ ลูกหนี้ เจ้าหนี้ */}
        <Section
          tone="due"
          title="④ ลูกหนี้ และเจ้าหนี้ ณ สิ้นเดือน"
          note="เงินที่ยังไม่เข้า และเงินที่ยังไม่ออก"
        >
          <div className="grid md:grid-cols-2 gap-4">
            <Table head={['ลูกหนี้ (ค้างรับ)', 'เดือนนี้', 'เดือนก่อน']}>
              <tr>
                <td>งานที่ส่งมอบแล้ว ยังเก็บเงินไม่ครบ</td>
                <td className="num">{fmt(now.outstanding.receivable)}</td>
                <td className="num prev-col">{fmt(prev.outstanding.receivable)}</td>
              </tr>
              <tr>
                <td style={{ paddingLeft: 24, color: 'var(--ink-soft)' }}>
                  ในจำนวนนี้ เป็นเช็ครอเคลียริ่ง
                </td>
                <td className="num" style={{ color: 'var(--ink-soft)' }}>
                  {fmt(now.outstanding.unclearedCheques)}
                </td>
                <td className="num" style={{ color: 'var(--ink-soft)' }}>
                  {fmt(prev.outstanding.unclearedCheques)}
                </td>
              </tr>
            </Table>
            <Table head={['เจ้าหนี้ (ค้างจ่าย)', 'เดือนนี้', 'เดือนก่อน']}>
              <tr>
                <td>ค่าใช้จ่ายที่ยังไม่ได้จ่าย</td>
                <td className="num">{fmt(now.payables)}</td>
                <td className="num prev-col">{fmt(prev.payables)}</td>
              </tr>
              <tr>
                <td>รายได้รับล่วงหน้า</td>
                <td className="num">{fmt(now.outstanding.deferred)}</td>
                <td className="num prev-col">{fmt(prev.outstanding.deferred)}</td>
              </tr>
              <tr>
                <td style={{ paddingLeft: 24, color: 'var(--ink-soft)' }}>
                  ในจำนวนนี้ เป็นมัดจำงานที่ยังไม่ส่งมอบ
                </td>
                <td className="num" style={{ color: 'var(--ink-soft)' }}>
                  {fmt(now.outstanding.deposits)}
                </td>
                <td className="num" style={{ color: 'var(--ink-soft)' }}>
                  {fmt(prev.outstanding.deposits)}
                </td>
              </tr>
            </Table>
          </div>
          <Memo>
            <b>งานใบเดียวอยู่ได้ทั้งสองฝั่ง และนั่นถูก</b> — งาน 50,000 ที่ส่งมอบแล้วแต่เก็บมาได้
            20,000 จะมี 20,000 อยู่ฝั่งเจ้าหนี้ (รับมาแล้วแต่ยังไม่เป็นรายได้) และ 30,000 อยู่ฝั่ง
            ลูกหนี้ (ยังเก็บไม่ได้) ไม่ใช่การนับซ้ำ
          </Memo>
          <Memo>
            <b>เช็คนับตอนเงินเข้าบัญชี</b> — ตัวเลขนี้จะไม่ตรงกับค่าคอมเซลล์ขายส่ง ซึ่งจ่ายตาม
            เดือนที่รับเช็คมา และตั้งใจให้ไม่ตรง
          </Memo>
        </Section>

        {/* แยกคอลัมน์รายสาขา */}
        {split && byShop.length > 0 && (
          <Section tone="sales" title="⑤ เทียบรายสาขา" note="เดือนนี้">
            <Table head={['รายการ', ...byShop.map((b) => b.name), 'รวม']}>
              {(
                [
                  ['รายได้สุทธิ', (s: MonthSummary) => s.revenue.net],
                  ['ต้นทุนขายและบริการ', (s: MonthSummary) => s.costOfSales],
                  ['กำไรขั้นต้น', (s: MonthSummary) => s.grossProfit],
                  ['ค่าใช้จ่ายดำเนินงาน', (s: MonthSummary) => s.expenses.operating],
                  ['กำไรจากการดำเนินงาน', (s: MonthSummary) => s.operatingProfit],
                ] as const
              ).map(([label, pick]) => (
                <tr key={label} className={label === 'กำไรจากการดำเนินงาน' ? 'total' : undefined}>
                  <td>{label}</td>
                  {byShop.map((b) => (
                    <td key={b.shop} className="num">
                      {fmt(pick(b.summary))}
                    </td>
                  ))}
                  <td className="num">{fmt(pick(now))}</td>
                </tr>
              ))}
            </Table>
          </Section>
        )}

        <p className="text-xs mt-5" style={{ color: 'var(--ink-faint)' }}>
          &ldquo;กำไร&rdquo; ในรายงานนี้คำนวณจากข้อมูลใน POS เท่านั้น ยังไม่มีรายการปรับปรุงสิ้นงวด
          และภาษีเงินได้ จึงเป็นตัวเลขโดยประมาณ ไม่ใช่งบการเงินของสำนักงานบัญชี ·
          ค่าเสื่อมราคาจะอยู่ในรายงานก็ต่อเมื่อคีย์เข้ามาเป็นค่าใช้จ่าย
        </p>
      </div>

      {/*
        ใบที่พิมพ์ออกไปจริง — รูปของแผ่นข้างบน อยู่ใน .print-area ซึ่งซ่อนบนจอ
        และเป็นบล็อกเดียวที่สไตล์พิมพ์ของแอปแสดงให้
      */}
      {printReady && (
        <div className="print-area print-capture">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={captured} alt={`รายงานการเงินรายเดือน ${month}`} />
        </div>
      )}
    </div>
  );
}

/** คืนไฟล์ xlsx ที่ Server Action ส่งกลับมาเป็น base64 ให้เป็นไฟล์ดาวน์โหลด. */
function downloadBase64(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ───────────────────────── ชิ้นส่วนเล็ก ๆ ───────────────────────── */

const warn = {
  background: 'var(--warn-bg, #FDF1E3)',
  color: '#8A4B12',
} as const;

function chipStyle(on: boolean) {
  return {
    background: on ? 'var(--primary)' : 'transparent',
    color: on ? '#fff' : 'var(--ink-soft)',
    border: '1.5px solid var(--line)',
  };
}

function pctOf(part: number, whole: number): string {
  if (!whole) return '—';
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function Delta({ now, prev }: { now: number; prev: number }) {
  const p = changePct(now, prev);
  if (p === null) return <span style={{ color: 'var(--ink-faint)' }}>—</span>;
  const up = p >= 0;
  return (
    <span style={{ color: up ? '#1F6F4A' : '#B23A48' }}>
      {up ? '▲' : '▼'} {Math.abs(p).toFixed(1)}%
    </span>
  );
}

function Tile({
  label,
  value,
  prev,
  note,
  lead = false,
  invert = false,
}: {
  label: string;
  value: number;
  prev: number;
  note?: string;
  lead?: boolean;
  /** ตัวเลขที่โตแล้วไม่ดี เช่นต้นทุนและค่าใช้จ่าย — ลูกศรขึ้นต้องไม่เป็นสีเขียว. */
  invert?: boolean;
}) {
  const p = changePct(value, prev);
  const good = p === null ? null : invert ? p <= 0 : p >= 0;
  return (
    <div
      className="card p-3"
      style={lead ? { borderColor: 'var(--primary)', borderWidth: 2 } : undefined}
    >
      <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
        {label}
      </p>
      <p
        className="text-lg font-bold"
        style={{ fontVariantNumeric: 'tabular-nums', color: value < 0 ? '#B23A48' : undefined }}
      >
        {fmt(value)}
      </p>
      <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
        {p === null ? (
          'ไม่มีข้อมูลเดือนก่อน'
        ) : (
          <span style={{ color: good ? '#1F6F4A' : '#B23A48' }}>
            {p >= 0 ? '▲' : '▼'} {Math.abs(p).toFixed(1)}%
          </span>
        )}
        {note ? ` · ${note} ของรายได้` : ''}
      </p>
    </div>
  );
}

const TONE: Record<string, { bg: string; ink: string }> = {
  sales: { bg: '#C9DCF4', ink: '#214A85' },
  cost: { bg: '#F4CDD2', ink: '#9B2A38' },
  cash: { bg: '#C4E5D3', ink: '#176040' },
  due: { bg: '#F7DCBA', ink: '#743C0C' },
};

function Section({
  tone,
  title,
  note,
  children,
}: {
  tone: keyof typeof TONE | string;
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  const t = TONE[tone] ?? TONE.sales;
  return (
    <section className="mt-5">
      <div
        className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-lg mb-2"
        style={{ background: t.bg, color: t.ink, border: `1.5px solid ${t.ink}` }}
      >
        <h3 className="text-sm font-bold">{title}</h3>
        {note && <span className="text-xs ml-auto">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="finance-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={headClass(i, h)}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** คอลัมน์เดือนก่อนใช้สีต่างจากเดือนนี้ ให้แยกออกจากกันตั้งแต่กวาดตา. */
function headClass(i: number, label: string): string {
  const base = i === 0 ? '' : 'num';
  return label === 'เดือนก่อน' ? `${base} prev-col`.trim() : base;
}

function Row({
  label,
  now,
  prev,
  total = false,
  rule = false,
}: {
  label: string;
  now: number;
  prev: number;
  total?: boolean;
  rule?: boolean;
}) {
  return (
    <tr
      className={total ? 'total' : undefined}
      style={rule ? { borderTop: '1px solid var(--line)' } : undefined}
    >
      <td>{label}</td>
      <td className="num" style={now < 0 ? { color: '#B23A48' } : undefined}>
        {fmt(now)}
      </td>
      <td className="num prev-col" style={prev < 0 ? { color: '#B23A48' } : undefined}>
        {fmt(prev)}
      </td>
      <td className="num">{fmt(now - prev)}</td>
      <td className="num">
        <Delta now={now} prev={prev} />
      </td>
    </tr>
  );
}

function GroupRows({
  group,
  net,
  prevTotal,
  prevLine,
}: {
  group: { name: string; total: number; lines: { category: string; amount: number }[] };
  net: number;
  prevTotal: number;
  prevLine: (category: string) => number;
}) {
  return (
    <>
      <tr className="group-row">
        <td>{group.name}</td>
        <td className="num">{fmt(group.total)}</td>
        <td className="num">{pctOf(group.total, net)}</td>
        <td className="num prev-col">{fmt(prevTotal)}</td>
        <td className="num">{fmt(group.total - prevTotal)}</td>
      </tr>
      {group.lines.map((l) => (
        <tr key={l.category}>
          <td style={{ paddingLeft: 24, color: 'var(--ink-soft)' }}>{l.category}</td>
          <td className="num">{fmt(l.amount)}</td>
          <td className="num" />
          <td className="num prev-col">{fmt(prevLine(l.category))}</td>
          <td className="num">{fmt(l.amount - prevLine(l.category))}</td>
        </tr>
      ))}
    </>
  );
}

function Memo({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="text-xs mt-2 px-3 py-2 rounded-lg"
      style={{ border: '1.5px solid var(--line)', color: 'var(--ink-soft)' }}
    >
      {children}
    </p>
  );
}

export { PL_GROUPS, UNSPLIT_SALARY };
