'use client';

import { useState, useTransition } from 'react';

import { ThaiDateInput } from '@/components/ui/ThaiDateInput';
import type { Shop } from '@/components/ui/PeriodShopFilter';
import { fmt, fmtThaiDayString, shopDayKey } from '@/lib/domain/format';
import {
  buildCommission,
  type CommissionPayment,
  type CommissionRepRow,
  type CommissionScheme,
  type CommissionTier,
} from '@/lib/domain/wholesaleCommission';

/**
 * ค่าคอมเซลล์ขายส่ง — ตารางคำนวณรายเดือน (ร้านขอ 1 ธ.ค. 2569).
 *
 * กฎทั้งหมดอยู่ใน `lib/domain/wholesaleCommission.ts` ซึ่งเทสต์ได้ ที่นี่เป็น
 * แค่การวาด — ตัวเลขค่าคอมเป็นเงินที่จ่ายให้คนจริง มันจึงไม่ควรเกิดขึ้นในไฟล์
 * ที่รันได้เฉพาะตอนมีเบราว์เซอร์
 *
 * หน้าตาเดียวกับรายงานขายส่งและรายงานสต็อก: การ์ดหนึ่งใบต่อเรื่อง หัวข้อแถบสี
 * และตัวเลขที่คนมาหาอยู่ขวาสุด ตัวหนาที่สุด
 */

const cell = { padding: '6px 8px', verticalAlign: 'top' as const };
const num = { ...cell, textAlign: 'right' as const, whiteSpace: 'nowrap' as const };

/** เดือนก่อนหน้า `YYYY-MM` — ค่าคอมถูกเปิดดูตอนสิ้นเดือน ซึ่งมักหมายถึงเดือนที่เพิ่งจบ. */
function defaultMonth(): string {
  // เดือนตามเวลาร้าน — เซิร์ฟเวอร์เป็น UTC ซึ่งยังอยู่เดือนเก่าจนถึงเจ็ดโมงเช้า
  const [y, m] = shopDayKey(new Date()).split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

const monthLabel = (m: string) => (m ? fmtThaiDayString(`${m}-01`).replace(/^\d+\s/, '') : '');

export function WholesaleCommission({
  payments,
  schemes,
  shops,
  canEdit,
  saveSchemeAction,
}: {
  payments: CommissionPayment[];
  schemes: CommissionScheme[];
  shops: Shop[];
  canEdit: boolean;
  saveSchemeAction?: (input: {
    shop: string;
    effectiveFrom: string;
    tiers: CommissionTier[];
    deductBounced: boolean;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [month, setMonth] = useState(defaultMonth);
  const [open, setOpen] = useState<string | null>(null);
  const report = buildCommission({ payments, schemes, month });

  return (
    <div className="mt-4">
      <div className="card p-4">
        <div
          className="flex items-baseline justify-between gap-3 flex-wrap mb-3 rounded-xl px-3 py-2"
          style={{ background: 'var(--surface-2, rgba(127,127,127,0.08))' }}
        >
          <p className="text-base font-bold">
            ค่าคอมเซลล์ขายส่ง
            <span className="text-xs font-normal ml-2" style={{ color: 'var(--ink-faint)' }}>
              คิดจากเงินที่เก็บได้ในเดือนนั้น เช็คนับตั้งแต่วันที่รับไว้
            </span>
          </p>
          <label className="text-xs flex items-center gap-2">
            <span style={{ color: 'var(--ink-soft)' }}>เดือน</span>
            <input
              type="month"
              aria-label="เดือนที่คิดค่าคอม"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="field text-xs px-2 py-1.5"
            />
          </label>
        </div>

        <div className="flex gap-2 flex-wrap mb-3">
          <Stat label="เก็บได้ทั้งเดือน" value={fmt(report.totals.collected)} />
          <Stat label="ค่าคอมรวม" value={fmt(report.totals.commission)} />
          {report.totals.clawback > 0 && (
            <Stat label="หักเช็คเด้ง" value={fmt(report.totals.clawback)} warn />
          )}
          <Stat label="จ่ายสุทธิ" value={fmt(report.totals.net)} strong />
        </div>

        {report.rows.length === 0 ? (
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            เดือน{monthLabel(month)} ยังไม่มีเงินที่เก็บได้จากขายส่ง
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs" style={{ borderCollapse: 'collapse', minWidth: 620 }}>
              <thead>
                <tr style={{ color: 'var(--ink-soft)', textAlign: 'left' }}>
                  <th style={cell}>เซลล์</th>
                  <th style={cell}>สาขา</th>
                  <th style={num}>เก็บได้</th>
                  <th style={num}>ค่าคอม</th>
                  <th style={num}>หักเช็คเด้ง</th>
                  <th style={num}>จ่ายสุทธิ</th>
                  <th style={{ ...cell, width: 64 }}></th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <RepRows
                    key={r.salesBy}
                    row={r}
                    shops={shops}
                    open={open === r.salesBy}
                    onToggle={() => setOpen(open === r.salesBy ? null : r.salesBy)}
                  />
                ))}
                <tr style={{ borderTop: '1.5px solid var(--line-strong)', fontWeight: 700 }}>
                  <td style={cell} colSpan={2}>
                    รวมทุกคน
                  </td>
                  <td style={num}>{fmt(report.totals.collected)}</td>
                  <td style={num}>{fmt(report.totals.commission)}</td>
                  <td style={num}>{report.totals.clawback ? fmt(report.totals.clawback) : '—'}</td>
                  <td style={{ ...num, fontWeight: 800 }}>{fmt(report.totals.net)}</td>
                  <td style={cell}></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/*
          เงินที่ไม่รู้ว่าเป็นของใคร ต้องเห็น ไม่ใช่หายไปเฉย ๆ — ถ้าไม่บอก
          ยอดรวมค่าคอมจะน้อยกว่าที่ควรโดยไม่มีใครรู้ว่าทำไม
        */}
        {report.unassigned.count > 0 && (
          <p className="text-xs mt-2" style={{ color: '#8A4B12' }}>
            <i className="fa-solid fa-circle-exclamation" /> มีเงินที่เก็บได้{' '}
            {fmt(report.unassigned.collected)} บาท จาก {report.unassigned.count} รายการ ที่ PO
            ไม่ได้ระบุชื่อเซลล์ — ยังไม่ถูกคิดค่าคอมให้ใคร ไปเติมชื่อเซลล์ใน PO แล้วตัวเลขจะขึ้นเอง
          </p>
        )}
        {report.missingScheme > 0 && (
          <p className="text-xs mt-2" style={{ color: '#B23A48' }}>
            <i className="fa-solid fa-triangle-exclamation" /> มี {report.missingScheme}{' '}
            รายการที่ยังไม่มีกติกาค่าคอมครอบคลุมวันที่เก็บเงิน ค่าคอมของรายการนั้นจึงเป็น 0 —
            ตั้งกติกาที่ให้มีผลก่อนวันนั้นด้วย
          </p>
        )}
      </div>

      <SchemeCard
        schemes={schemes}
        shops={shops}
        canEdit={canEdit}
        saveSchemeAction={saveSchemeAction}
      />
    </div>
  );
}

function RepRows({
  row,
  shops,
  open,
  onToggle,
}: {
  row: CommissionRepRow;
  shops: Shop[];
  open: boolean;
  onToggle: () => void;
}) {
  const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? id;
  return (
    <>
      <tr style={{ borderTop: '1px solid var(--line)' }}>
        <td style={{ ...cell, fontWeight: 600 }}>{row.salesBy}</td>
        <td style={cell}>{row.shops.map(shopName).join(', ')}</td>
        <td style={num}>{fmt(row.collected)}</td>
        <td style={num}>{fmt(row.commission)}</td>
        <td style={{ ...num, color: row.clawback ? '#B23A48' : undefined }}>
          {row.clawback ? fmt(row.clawback) : '—'}
        </td>
        <td style={{ ...num, fontWeight: 800 }}>{fmt(row.net)}</td>
        <td style={cell}>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="text-xs underline"
            style={{ color: 'var(--primary)' }}
          >
            {open ? 'ซ่อน' : 'ดูที่มา'}
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} style={{ ...cell, background: 'var(--paper)' }}>
            {/*
              ที่มาของตัวเลข ต้องกางดูได้ — ค่าคอมที่เถียงกันไม่ได้ คือค่าคอมที่
              ไม่มีใครเชื่อ แต่ละบรรทัดบอกว่ามาจาก PO ไหน เช็คกี่วัน และกี่เปอร์เซ็นต์
            */}
            <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: 'var(--ink-soft)', textAlign: 'left' }}>
                  <th style={cell}>PO</th>
                  <th style={cell}>วันที่เก็บ</th>
                  <th style={cell}>แบบ</th>
                  <th style={num}>อายุเช็ค</th>
                  <th style={num}>จำนวนเงิน</th>
                  <th style={num}>%</th>
                  <th style={num}>ค่าคอม</th>
                </tr>
              </thead>
              <tbody>
                {row.lines.map((l, i) => (
                  <tr
                    key={`${l.payment.orderId}-${i}`}
                    style={{ borderTop: '1px solid var(--line)' }}
                  >
                    <td style={cell}>{l.payment.orderId}</td>
                    <td style={cell}>{fmtThaiDayString(l.payment.paidAt)}</td>
                    <td style={cell}>
                      {l.payment.isCheque
                        ? `เช็ค${l.payment.chequeNo ? ' ' + l.payment.chequeNo : ''}`
                        : 'เงินสด/โอน'}
                    </td>
                    <td style={num}>{l.payment.isCheque ? `${l.days} วัน` : '—'}</td>
                    <td style={num}>{fmt(l.payment.amount)}</td>
                    <td style={num}>{l.percent}%</td>
                    <td style={{ ...num, fontWeight: 600 }}>{fmt(l.amount)}</td>
                  </tr>
                ))}
                {row.clawbackLines.map((l, i) => (
                  <tr
                    key={`b-${l.payment.orderId}-${i}`}
                    style={{ borderTop: '1px solid var(--line)' }}
                  >
                    <td style={cell}>{l.payment.orderId}</td>
                    <td style={cell}>{fmtThaiDayString(l.payment.paidAt)}</td>
                    <td style={{ ...cell, color: '#B23A48' }}>
                      เช็คเด้ง {fmtThaiDayString(l.payment.bouncedAt)}
                    </td>
                    <td style={num}>{l.days} วัน</td>
                    <td style={num}>{fmt(l.payment.amount)}</td>
                    <td style={num}>{l.percent}%</td>
                    <td style={{ ...num, fontWeight: 600, color: '#B23A48' }}>−{fmt(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </>
  );
}

function SchemeCard({
  schemes,
  shops,
  canEdit,
  saveSchemeAction,
}: {
  schemes: CommissionScheme[];
  shops: Shop[];
  canEdit: boolean;
  saveSchemeAction?: (input: {
    shop: string;
    effectiveFrom: string;
    tiers: CommissionTier[];
    deductBounced: boolean;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [adding, setAdding] = useState(false);
  const [shop, setShop] = useState('all');
  const [from, setFrom] = useState(() => shopDayKey(new Date()));
  const [deduct, setDeduct] = useState(true);
  const [tiers, setTiers] = useState<CommissionTier[]>([
    { upToDays: 30, percent: 2 },
    { upToDays: null, percent: 1 },
  ]);
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  const shopName = (id: string | null) =>
    id === null ? 'ทุกสาขา' : (shops.find((s) => s.id === id)?.name ?? id);

  function save() {
    if (!saveSchemeAction) return;
    setError('');
    start(async () => {
      const res = await saveSchemeAction({
        shop,
        effectiveFrom: from,
        tiers,
        deductBounced: deduct,
      });
      if (res && !res.ok) setError(res.error ?? 'บันทึกไม่สำเร็จ');
      else setAdding(false);
    });
  }

  return (
    <div className="card p-4 mt-3">
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2">
        <p className="text-sm font-semibold">
          กติกาค่าคอม
          <span className="text-xs font-normal ml-2" style={{ color: 'var(--ink-faint)' }}>
            เปอร์เซ็นต์ของเงินที่เก็บได้ · เช็คยิ่งยาว เปอร์เซ็นต์ยิ่งลด
          </span>
        </p>
        {canEdit && (
          <button
            type="button"
            onClick={() => setAdding(!adding)}
            className="btn-outline text-xs px-3 py-1.5 rounded-lg font-semibold"
          >
            {adding ? 'ยกเลิก' : '+ ตั้งกติกาใหม่'}
          </button>
        )}
      </div>

      {schemes.length === 0 && !adding && (
        <p className="text-xs" style={{ color: '#B23A48' }}>
          ยังไม่มีกติกา — ค่าคอมทุกรายการจึงเป็น 0 จนกว่าจะตั้ง
        </p>
      )}

      {schemes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: 'var(--ink-soft)', textAlign: 'left' }}>
                <th style={cell}>มีผลตั้งแต่</th>
                <th style={cell}>สาขา</th>
                <th style={cell}>ขั้นอัตรา</th>
                <th style={cell}>เช็คเด้ง</th>
              </tr>
            </thead>
            <tbody>
              {schemes.map((s) => (
                <tr
                  key={s.id ?? `${s.shopId}-${s.effectiveFrom}`}
                  style={{ borderTop: '1px solid var(--line)' }}
                >
                  <td style={cell}>{fmtThaiDayString(s.effectiveFrom)}</td>
                  <td style={cell}>{shopName(s.shopId)}</td>
                  <td style={cell}>
                    {s.tiers
                      .map((t) =>
                        t.upToDays === null
                          ? `เกินกว่านั้น ${t.percent}%`
                          : `ไม่เกิน ${t.upToDays} วัน ${t.percent}%`,
                      )
                      .join(' · ')}
                  </td>
                  <td style={cell}>{s.deductBounced ? 'หักคืน' : 'ไม่หัก'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding && (
        <div className="rounded-xl p-3 mt-3" style={{ border: '1px solid var(--line)' }}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
            <div>
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                สาขา
              </label>
              <select
                aria-label="สาขาที่กติกานี้ใช้"
                value={shop}
                onChange={(e) => setShop(e.target.value)}
                className="field w-full text-sm px-3 py-2"
              >
                <option value="all">ทุกสาขา</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                มีผลตั้งแต่
              </label>
              {/* เดือนที่จ่ายไปแล้วต้องไม่เปลี่ยนตัวเลข กติกาจึงต้องมีวันเริ่ม */}
              <ThaiDateInput
                ariaLabel="กติกามีผลตั้งแต่วันที่"
                value={from}
                onChange={setFrom}
                className="field w-full text-sm px-3 py-2"
              />
            </div>
            <div>
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                เช็คเด้ง
              </label>
              <select
                aria-label="ทำอย่างไรเมื่อเช็คเด้ง"
                value={deduct ? 'deduct' : 'keep'}
                onChange={(e) => setDeduct(e.target.value === 'deduct')}
                className="field w-full text-sm px-3 py-2"
              >
                <option value="deduct">หักค่าคอมคืนในเดือนที่เด้ง</option>
                <option value="keep">ไม่หัก</option>
              </select>
            </div>
          </div>

          <p className="text-xs mb-2" style={{ color: 'var(--ink-soft)' }}>
            ขั้นอัตรา — เงินสดและเงินโอนนับเป็นอายุ 0 วัน จึงตกขั้นแรกเสมอ ขั้นสุดท้ายครอบทุกอายุ
            ที่เหลือ
          </p>
          {tiers.map((t, i) => (
            <div key={i} className="flex items-center gap-2 mb-2 flex-wrap">
              <span className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                {i === tiers.length - 1 ? 'เกินกว่านั้น' : 'เช็คไม่เกิน'}
              </span>
              {i < tiers.length - 1 && (
                <>
                  <input
                    type="number"
                    aria-label={`อายุเช็คสูงสุดของขั้นที่ ${i + 1}`}
                    value={t.upToDays ?? ''}
                    onChange={(e) =>
                      setTiers(
                        tiers.map((x, j) =>
                          j === i ? { ...x, upToDays: Number(e.target.value) } : x,
                        ),
                      )
                    }
                    className="field text-xs px-2 py-1.5 w-20"
                  />
                  <span className="text-xs">วัน</span>
                </>
              )}
              <span className="text-xs">ได้</span>
              <input
                type="number"
                step="0.01"
                aria-label={`เปอร์เซ็นต์ของขั้นที่ ${i + 1}`}
                value={t.percent}
                onChange={(e) =>
                  setTiers(
                    tiers.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) } : x)),
                  )
                }
                className="field text-xs px-2 py-1.5 w-20"
              />
              <span className="text-xs">%</span>
              {tiers.length > 1 && (
                <button
                  type="button"
                  aria-label={`ลบขั้นที่ ${i + 1}`}
                  onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
                  className="text-xs"
                  style={{ color: '#B23A48' }}
                >
                  ลบ
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setTiers([
                ...tiers.slice(0, -1),
                { upToDays: (tiers[tiers.length - 2]?.upToDays ?? 0) + 30, percent: 1 },
                tiers[tiers.length - 1],
              ])
            }
            className="btn-outline text-xs px-3 py-1.5 rounded-lg mb-3"
          >
            + เพิ่มขั้น
          </button>

          {error && (
            <p className="text-xs mb-2" role="alert" style={{ color: '#B23A48' }}>
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="btn-primary w-full rounded-xl py-2 text-sm font-semibold"
          >
            {busy ? 'กำลังบันทึก…' : 'บันทึกกติกา'}
          </button>
        </div>
      )}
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
