'use client';

import Link from 'next/link';

import { ThaiDateInput } from '@/components/ui/ThaiDateInput';
import { fmt } from '@/lib/domain/format';
import { LEGACY_METHOD_SUFFIX } from '@/lib/domain/payAccount';

import { finnixDue, ticketFinnixTotal } from '@/lib/domain/finnixShare';
import { countMissingEvidence, missingEvidence } from '@/lib/domain/paymentEvidence';
import {
  FINNIX_OWNER,
  accountForLabel,
  hasFinnixAccount,
  namedFinnixButBranchOwned,
  ownerOf,
  type PayAccount,
} from '@/lib/domain/payAccount';

import { AttachmentField } from '@/components/ui/AttachmentField';

import type { Ticket, TicketPayment } from '../types';

/** การชำระเงิน. Ported from reference/v0.4/finnix-film.html:1861-1894. */
export function PaymentsSection({
  t,
  shop,
  paymentMethods,
  payAccounts,
  attachmentUrlAction,
  addPayment,
  removePayment,
  updatePayment,
  total,
  paid,
}: {
  t: Ticket;
  /** Bucket folder for uploads — the ticket's shop. */
  shop: string;
  /** Mints a signed URL so a stored slip can be previewed. */
  attachmentUrlAction?: (path: string) => Promise<{ url?: string; error?: string }>;
  /** The branch's แหล่งเงิน by name — the payment lands in the account picked (0064). */
  paymentMethods: string[];
  /**
   * บัญชีของสาขานี้พร้อมเจ้าของเงิน (0069) — ใช้บอกว่าเงินก้อนไหนเข้า Finnix แล้ว.
   *
   * ไม่ได้ใช้เลือกบัญชี (นั่นคือ `paymentMethods`) แต่ใช้ตอบว่าชื่อที่เลือกไว้
   * เป็นบัญชีของใคร ซึ่งเป็นคำถามคนละข้อ
   */
  payAccounts?: PayAccount[];
  addPayment: () => void;
  /** Drops the row entirely — see `removePayment` in TicketDetail for why. */
  removePayment?: (idx: number) => void;
  updatePayment: (idx: number, key: keyof TicketPayment, val: unknown) => void;
  total: number;
  paid: number;
}) {
  /*
    กี่แถวที่รับเงินไว้แล้วยังไม่มีสลิป (ร้านขอ 9 ต.ค. 2569).

    ช่องแนบไฟล์มีมาตั้งแต่ 0018 แต่ไม่เคยมีอะไรบอกว่าแถวไหนยังว่าง คนกรอกยอด
    แล้วตั้งใจจะแนบทีหลังจึงลืมได้ฟรี ๆ
  */
  const missing = countMissingEvidence(t.payments);
  /** ยอดที่รับมาเกินกว่าที่ต้องเก็บ — 0 เมื่อพอดีหรือยังขาด */
  const over = Math.max(paid - total, 0);

  /*
    รายได้ Finnix กับเงินที่เข้าบัญชี Finnix แล้ว (ร้านขอ 14 ต.ค. 2569).

    "รายได้ finnix 5,000 · การรับเงินแหล่งรับเงินเป็นบัญชีที่ผูกกับ finnix แล้ว
    2,000 · ให้คำนวณเป็นเหลือที่ต้องจ่ายคืน finnix อยู่ 3,000"

    ไม่มีช่องให้ระบุว่าเงินก้อนไหนเป็นของใคร เพราะลูกค้าจ่ายเป็นก้อนเดียวโดยไม่
    ได้บอกว่าจ่ายค่าอะไร สิ่งที่ตอบได้จริงคือเทียบสองยอด — และ "เข้า Finnix
    แล้วเท่าไหร่" อ่านจากเจ้าของบัญชีที่รับเงิน (0069) ซึ่งตั้งไว้แล้วที่
    การจัดการเงิน/บัญชี ไม่ต้องถามคนกรอกซ้ำที่นี่
  */
  const soldForFinnix = ticketFinnixTotal(t.items ?? []);
  const intoFinnix =
    payAccounts && soldForFinnix > 0.005
      ? t.payments.reduce(
          (n, p) =>
            ownerOf(accountForLabel(payAccounts, shop, p.method)) === FINNIX_OWNER
              ? n + Number(p.amount || 0)
              : n,
          0,
        )
      : 0;
  const owedToFinnix = finnixDue(soldForFinnix, intoFinnix);

  /*
    ศูนย์ที่แปลว่า "ไม่รู้" ไม่ควรหน้าตาเหมือนศูนย์ที่แปลว่า "ยังไม่เข้า"
    (ร้านแจ้ง 17 ธ.ค. 2569).

    ร้านจ่ายเข้า "เงิน FINNIX - Kbank" 3,000 แต่ใบงานขึ้นว่าเข้าบัญชีของ Finnix
    แล้ว 0.00 และเหลือต้องจ่ายคืนเต็มจำนวน — ถูกตามกติกา เพราะระบบอ่านจาก
    "เงินในบัญชีนี้เป็นของ" ที่ตั้งไว้ในการจัดการเงิน ไม่ได้อ่านจากชื่อบัญชี
    (0069 ตั้งใจไม่เดาจากชื่อ) แต่บนหน้าจอมันดูเหมือนระบบคิดเลขผิด

    บรรทัดนี้ไม่เปลี่ยนตัวเลขใด ๆ มันบอกว่าทำไมตัวเลขถึงเป็นแบบนั้น และต้องไป
    แก้ที่ไหน
  */
  const unmarkedFinnixAccount = payAccounts
    ? (t.payments
        .map((p) => accountForLabel(payAccounts, shop, p.method))
        .find((a) => namedFinnixButBranchOwned(a))?.name ?? null)
    : null;
  const finnixSetupHint =
    soldForFinnix <= 0.005 || !payAccounts
      ? null
      : unmarkedFinnixAccount
        ? `แหล่งเงิน "${unmarkedFinnixAccount}" ยังตั้งเป็นเงินของสาขา เงินที่เข้าบัญชีนี้จึงไม่ถูกนับว่าเข้า Finnix`
        : hasFinnixAccount(payAccounts, shop)
          ? null
          : 'สาขานี้ยังไม่ได้ตั้งว่าแหล่งเงินไหนเป็นบัญชีของ Finnix ยอดนี้จึงเป็น 0 เสมอ';

  // The heading lives in the FormSection wrapper — see detail/FormSection.tsx.
  return (
    <div>
      {t.payments.map((p, idx) => (
        <div
          key={idx}
          className="rounded-xl p-2.5 mb-2.5"
          style={{ border: '1px solid var(--line)' }}
        >
          <div className="flex gap-2 mb-2">
            <select
              value={p.type}
              aria-label="ประเภทการชำระเงิน"
              onChange={(e) => updatePayment(idx, 'type', e.target.value)}
              className="field text-xs px-2.5 py-1.5"
            >
              <option>มัดจำ</option>
              <option>ชำระส่วนที่เหลือ</option>
              <option>ชำระเต็มจำนวน</option>
            </select>
            <div className="flex-1">
              {/*
                The branch's แหล่งเงิน (0064) — the account the money goes into,
                managed in การจัดการเงิน/บัญชี; Book งาน is not the place to
                invent new ones. A method saved before, or on an account since
                closed, stays selectable so an old ticket still reads correctly.
              */}
              <select
                value={p.method}
                aria-label={`วิธีชำระเงินรายการที่ ${idx + 1}`}
                onChange={(e) => updatePayment(idx, 'method', e.target.value)}
                className="field w-full text-xs px-2.5 py-1.5"
              >
                <option value="" disabled>
                  เลือกแหล่งเงินที่เงินเข้า...
                </option>
                {(p.method && !paymentMethods.includes(p.method)
                  ? [p.method, ...paymentMethods]
                  : paymentMethods
                ).map((m) => (
                  <option key={m} value={m}>
                    {paymentMethods.includes(m) ? m : m + LEGACY_METHOD_SUFFIX}
                  </option>
                ))}
              </select>
              {paymentMethods.length === 0 && (
                <p className="text-xs mt-1" style={{ color: '#B23A48' }}>
                  สาขานี้ยังไม่มีแหล่งเงินให้เลือก — เพิ่มได้ที่ การจัดการเงิน/บัญชี
                </p>
              )}
            </div>
            <input
              type="number"
              placeholder="จำนวนเงิน"
              value={p.amount}
              onChange={(e) => updatePayment(idx, 'amount', e.target.value)}
              className="field text-xs px-2.5 py-1.5 w-24"
            />
            {removePayment && (
              <button
                onClick={() => {
                  // Only confirm once there is something to lose; an empty row
                  // added by mistake should go away on the first click.
                  const hasData = Number(p.amount || 0) > 0 || (p.attachments?.length ?? 0) > 0;
                  if (hasData && !window.confirm('ลบรายการรับเงินนี้ออกจากใบงาน?')) return;
                  removePayment(idx);
                }}
                aria-label={`ลบรายการรับเงินที่ ${idx + 1}`}
                title="ลบรายการรับเงินนี้"
                className="text-xs px-2 rounded-lg"
                style={{ color: '#B23A48' }}
              >
                <i className="fa-solid fa-trash"></i>
              </button>
            )}
          </div>
          {/*
            วันที่รับเงิน. ยอดขาย and สมุดบัญชีแหล่งเงิน both count money on this
            day, and until migration 0060 the row had no date field: whatever
            day the payment was typed in became the day the money arrived. A
            transfer that came in on Friday evening and was entered on Monday
            landed on Monday, in the wrong month at a month end, and there was
            no way to correct it from anywhere in the app.
          */}
          <div className="mb-2">
            <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              วันที่รับเงิน
            </label>
            <ThaiDateInput
              value={p.date || ''}
              ariaLabel={`วันที่รับเงินรายการที่ ${idx + 1}`}
              onChange={(v) => updatePayment(idx, 'date', v)}
              className="field text-xs px-2.5 py-1.5 w-full"
            />
          </div>
          {/*
            The slip is the shop's proof the transfer arrived, so it is a real
            file now (migration 0018) rather than a filename that the save threw
            away — `ticket_payments` had no column for it at all.
          */}
          <AttachmentField
            label="แนบสลิปโอนเงิน (เลือกได้หลายไฟล์)..."
            paths={p.attachments ?? []}
            onChange={(next) => updatePayment(idx, 'attachments', next)}
            folder={shop}
            urlAction={attachmentUrlAction}
            /*
              เตือนที่แถว ไม่ใช่แค่ยอดรวมข้างล่าง — คนที่กำลังจะลืมคือคนที่เพิ่ง
              พิมพ์ยอดลงแถวนี้ และสายตาเขาอยู่ตรงนี้พอดี
            */
            emptyHint={missingEvidence(p) ? 'ยังไม่ได้แนบหลักฐานการรับเงิน' : undefined}
          />
        </div>
      ))}
      <button
        onClick={addPayment}
        className="btn-outline w-full text-sm rounded-2xl py-2.5 flex items-center justify-center gap-2 font-medium"
      >
        <i className="fa-solid fa-plus"></i>เพิ่มรายการรับเงิน
      </button>
      {/*
        สรุปอีกครั้งใต้ตาราง สำหรับคนที่เลื่อนผ่านแถวมาแล้ว.

        สีเหลืองไม่ใช่สีแดง: ยังไม่แนบสลิปไม่ได้แปลว่าบันทึกผิด แปลว่ายังทำไม่
        เสร็จ — สีแดงในแอปนี้แปลว่ามีอะไรไม่ถูกต้อง
      */}
      {over > 0 && (
        <p
          className="text-xs mt-3 px-2.5 py-2 rounded-lg flex items-start gap-1.5"
          style={{ background: '#FBF1DA', color: '#8A5A12' }}
          role="alert"
        >
          <i className="fa-solid fa-triangle-exclamation mt-0.5"></i>
          <span>
            รับเงินมาเกินยอดสุทธิ {fmt(over)} — ตรวจยอดที่กรอกอีกครั้ง
            หรือถ้ารับเกินจริงต้องคืนลูกค้า
          </span>
        </p>
      )}
      {soldForFinnix > 0.005 && (
        <div
          className="text-xs mt-3 px-2.5 py-2 rounded-lg"
          style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}
          aria-label="สรุปรายได้ Finnix ของใบงานนี้"
        >
          <div className="flex justify-between gap-2">
            <span style={{ color: 'var(--ink-soft)' }}>ขายเป็นรายได้ Finnix</span>
            <span className="font-semibold">{fmt(soldForFinnix)}</span>
          </div>
          <div className="flex justify-between gap-2 mt-0.5">
            <span style={{ color: 'var(--ink-soft)' }}>เข้าบัญชีของ Finnix แล้ว</span>
            <span className="font-semibold">{fmt(intoFinnix)}</span>
          </div>
          <div
            className="flex justify-between gap-2 mt-1 pt-1 font-bold"
            style={{
              borderTop: '1px solid var(--line)',
              color:
                owedToFinnix > 0.005 ? '#8A5A12' : owedToFinnix < -0.005 ? '#B23A48' : '#4C7A3E',
            }}
          >
            <span>
              {owedToFinnix < -0.005 ? 'เข้าบัญชี Finnix เกินยอดที่ขาย' : 'เหลือต้องจ่ายคืน Finnix'}
            </span>
            <span>{fmt(Math.abs(owedToFinnix))}</span>
          </div>
          {finnixSetupHint && (
            <p
              className="mt-1.5 pt-1.5 flex items-start gap-1.5"
              style={{ borderTop: '1px solid var(--line)', color: '#8A5A12' }}
            >
              <i className="fa-solid fa-circle-info mt-0.5"></i>
              <span>
                {finnixSetupHint} — แก้ได้ที่{' '}
                <Link href="/money" className="underline font-semibold">
                  การจัดการเงิน/บัญชี
                </Link>{' '}
                ช่อง &quot;เงินในบัญชีนี้เป็นของ&quot;
              </span>
            </p>
          )}
        </div>
      )}
      {missing > 0 && (
        <p
          className="text-xs mt-3 px-2.5 py-2 rounded-lg flex items-start gap-1.5"
          style={{ background: '#FBF1DA', color: '#8A5A12' }}
        >
          <i className="fa-solid fa-triangle-exclamation mt-0.5"></i>
          <span>มีการรับเงิน {missing} รายการที่ยังไม่ได้แนบหลักฐานการรับเงิน</span>
        </p>
      )}
      <div
        className="flex justify-between text-sm mt-4 pt-3"
        style={{ borderTop: '1px solid var(--line)' }}
      >
        <span style={{ color: 'var(--ink-soft)' }}>
          ยอดสุทธิ {fmt(total)} &middot; ชำระแล้ว {fmt(paid)}
        </span>
        {/*
          รับเกินไม่ใช่ "ครบ" (ร้านแจ้ง 9 ต.ค. 2569).

          เดิมเทียบแค่ total - paid <= 0 ใบที่รับเงินมา 34,400 สำหรับงาน 6,400
          จึงขึ้นว่า "ชำระครบแล้ว" เหมือนใบที่รับมาพอดี — พิมพ์ผิดหนึ่งหลัก
          กลายเป็นสิ่งที่หน้าจอรับรองว่าถูกต้อง

          ส่วนเกินเป็นได้สองอย่าง: พิมพ์ผิด หรือรับเกินจริงแล้วต้องคืนลูกค้า
          ทั้งสองอย่างต้องมีคนตัดสิน ระบบจึงบอกจำนวนแล้วหยุด ไม่เดาแทน
        */}
        <span
          className="font-semibold"
          style={{ color: over > 0 ? '#8A5A12' : total - paid <= 0 ? '#4C7A3E' : '#B23A48' }}
        >
          {over > 0
            ? `รับเงินเกิน ${fmt(over)}`
            : total - paid <= 0
              ? 'ชำระครบแล้ว'
              : `คงเหลือ ${fmt(total - paid)}`}
        </span>
      </div>
    </div>
  );
}
