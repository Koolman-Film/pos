'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { fmtThaiDate } from '@/lib/domain/format';
import type { ShopNotice } from '@/lib/notices/shopNotices';

/**
 * ประกาศจากร้าน บนหน้า "มีอะไรใหม่" (0094, docs/DESIGN-whats-new.md).
 *
 * ปักไว้บนสุด เหนือข่าวการเปลี่ยนแปลงเสมอ — ข่าวว่าปุ่มย้ายที่ รอพรุ่งนี้ได้
 * ส่วน "พรุ่งนี้เช้าปิดระบบ" รอไม่ได้
 *
 * ที่เก็บแยกจาก "มีอะไรใหม่" แต่ที่อ่านเป็นที่เดียวกัน ถ้าประกาศมีหน้าของ
 * ตัวเอง พนักงานจะมีที่ต้องคอยดูเพิ่มอีกที่ แล้วจะมีที่หนึ่งที่ไม่มีใครดู
 *
 * แอดมินเท่านั้นที่เห็นฟอร์ม (ร้านตอบ 1 ธ.ค. 2569) และเห็นประกาศที่ไม่ได้
 * แสดงอยู่ด้วย เพื่อแก้วันหรือลบทิ้ง — คนอื่นเห็นเฉพาะที่ยังมีผล
 */
export type NoticeDraft = {
  id?: number;
  shopId: string;
  title: string;
  body: string;
  urgent: boolean;
  startsOn: string;
  endsOn: string;
};

const blank = (today: string): NoticeDraft => ({
  shopId: '',
  title: '',
  body: '',
  urgent: false,
  startsOn: today,
  endsOn: '',
});

export function ShopNoticesPanel({
  active,
  expired,
  shops,
  today,
  isAdmin,
  saveAction,
  deleteAction,
  acknowledgeAction,
}: {
  /** ประกาศที่มีผลวันนี้. */
  active: ShopNotice[];
  /** ประกาศที่หมดอายุหรือยังไม่ถึงวันเริ่ม — ส่งมาเฉพาะแอดมิน. */
  expired: ShopNotice[];
  shops: { id: string; name: string }[];
  /** YYYY-MM-DD ตามเวลาร้าน. */
  today: string;
  isAdmin: boolean;
  saveAction: (input: {
    id?: number;
    shopId?: string;
    title: string;
    body?: string;
    urgent?: boolean;
    startsOn: string;
    endsOn?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteAction: (id: number) => Promise<{ ok: boolean; error?: string }>;
  acknowledgeAction: (id: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [draft, setDraft] = useState<NoticeDraft | null>(null);
  const [err, setErr] = useState('');
  const [busy, startTransition] = useTransition();
  const router = useRouter();

  function edit(n: ShopNotice) {
    setErr('');
    setDraft({
      id: n.id,
      shopId: n.shopId ?? '',
      title: n.title,
      body: n.body,
      urgent: n.urgent,
      startsOn: n.startsOn,
      endsOn: n.endsOn ?? '',
    });
  }

  function save() {
    if (!draft) return;
    setErr('');
    startTransition(async () => {
      const r = await saveAction({
        id: draft.id,
        shopId: draft.shopId,
        title: draft.title,
        body: draft.body,
        urgent: draft.urgent,
        startsOn: draft.startsOn,
        endsOn: draft.endsOn,
      });
      if (!r.ok) {
        setErr(r.error ?? 'บันทึกไม่สำเร็จ');
        return;
      }
      setDraft(null);
      router.refresh();
    });
  }

  function remove(n: ShopNotice) {
    // ลบจริง ไม่ใช่ถังขยะ — ถามก่อน เพราะกู้คืนไม่ได้
    if (!window.confirm('ลบประกาศ "' + n.title + '" ทิ้งถาวร?')) return;
    startTransition(async () => {
      const r = await deleteAction(n.id);
      if (!r.ok) setErr(r.error ?? 'ลบไม่สำเร็จ');
      router.refresh();
    });
  }

  if (!isAdmin && active.length === 0) return null;

  return (
    <section className="mb-6">
      <div className="flex items-baseline gap-2 flex-wrap mb-3">
        <h2 className="text-sm font-bold">ประกาศจากร้าน</h2>
        <span className="text-xs flex-1" style={{ color: 'var(--ink-faint)' }}>
          ร้านพิมพ์เอง · หมดอายุแล้วหายไปเอง
        </span>
        {isAdmin && !draft && (
          <button
            type="button"
            onClick={() => {
              setErr('');
              setDraft(blank(today));
            }}
            className="btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold"
          >
            <i className="fa-solid fa-plus mr-1.5" />
            เพิ่มประกาศ
          </button>
        )}
      </div>

      {err && (
        <p role="alert" className="text-xs mb-2" style={{ color: '#B23A48' }}>
          {err}
        </p>
      )}

      {draft && (
        <div className="card p-4 mb-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                หัวข้อ
              </label>
              <input
                aria-label="หัวข้อประกาศ"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="เช่น 1 ธ.ค. ปิดปรับปรุงระบบ"
                className="field w-full text-sm px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                รายละเอียด
              </label>
              <textarea
                aria-label="รายละเอียดประกาศ"
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                rows={3}
                className="field w-full text-sm px-3 py-2"
              />
            </div>
            <div>
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                วันที่เริ่มแสดง
              </label>
              <input
                aria-label="วันที่เริ่มแสดง"
                type="date"
                value={draft.startsOn}
                onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })}
                className="field w-full text-sm px-3 py-2"
              />
            </div>
            <div>
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                แสดงถึงวันที่ (เว้นว่าง = ไม่หมดอายุ)
              </label>
              <input
                aria-label="แสดงถึงวันที่"
                type="date"
                value={draft.endsOn}
                onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })}
                className="field w-full text-sm px-3 py-2"
              />
            </div>
            <div>
              <label className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                ใครเห็น
              </label>
              <select
                aria-label="สาขาที่เห็นประกาศนี้"
                value={draft.shopId}
                onChange={(e) => setDraft({ ...draft, shopId: e.target.value })}
                className="field w-full text-sm px-3 py-2"
              >
                <option value="">ทุกสาขา</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              {/*
                ด่วน = แถบแดงบนทุกหน้า ไม่หายจนกว่าจะกดรับทราบ คำอธิบายอยู่
                ติดกับช่อง เพราะคนติ๊กต้องรู้ว่ากำลังทำอะไรกับหน้าจอของทุกคน
              */}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.urgent}
                  onChange={(e) => setDraft({ ...draft, urgent: e.target.checked })}
                  className="mt-1"
                />
                <span>
                  ด่วน
                  <span className="block text-xs" style={{ color: 'var(--ink-soft)' }}>
                    ขึ้นแถบแดงบนทุกหน้า จนกว่าแต่ละคนจะกดรับทราบ
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="flex gap-2 mt-3">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold"
            >
              {busy ? 'กำลังบันทึก…' : draft.id ? 'บันทึกการแก้ไข' : 'ประกาศ'}
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold"
              style={{ border: '1.5px solid var(--line)', color: 'var(--ink-soft)' }}
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {active.length === 0 && !draft && (
        <div className="card p-4">
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            ยังไม่มีประกาศที่กำลังแสดงอยู่
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {active.map((n) => (
          <NoticeCard
            key={n.id}
            n={n}
            shops={shops}
            isAdmin={isAdmin}
            onEdit={() => edit(n)}
            onDelete={() => remove(n)}
            onAck={() =>
              startTransition(async () => {
                await acknowledgeAction(n.id);
                router.refresh();
              })
            }
          />
        ))}
      </div>

      {isAdmin && expired.length > 0 && (
        <details className="mt-3">
          <summary className="text-xs cursor-pointer" style={{ color: 'var(--ink-soft)' }}>
            ประกาศที่ไม่ได้แสดงอยู่ ({expired.length})
          </summary>
          <div className="flex flex-col gap-2.5 mt-2">
            {expired.map((n) => (
              <NoticeCard
                key={n.id}
                n={n}
                shops={shops}
                isAdmin={isAdmin}
                dim
                onEdit={() => edit(n)}
                onDelete={() => remove(n)}
                onAck={() => {}}
              />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function NoticeCard({
  n,
  shops,
  isAdmin,
  dim = false,
  onEdit,
  onDelete,
  onAck,
}: {
  n: ShopNotice;
  shops: { id: string; name: string }[];
  isAdmin: boolean;
  dim?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onAck: () => void;
}) {
  const who = n.shopId ? (shops.find((s) => s.id === n.shopId)?.name ?? n.shopId) : 'ทุกสาขา';
  return (
    <article
      className="card p-4"
      style={
        n.urgent && !dim
          ? { borderColor: '#B23A48', background: '#FDECEC' }
          : { opacity: dim ? 0.6 : 1 }
      }
    >
      <div className="flex items-start gap-2.5 flex-wrap">
        {n.urgent && (
          <span
            className="text-xs px-2 py-0.5 rounded-full font-semibold whitespace-nowrap"
            style={{ background: '#B23A48', color: '#fff' }}
          >
            ด่วน
          </span>
        )}
        <h3 className="text-sm font-bold flex-1 min-w-[12rem]">{n.title}</h3>
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={onEdit}
              aria-label={`แก้ไขประกาศ ${n.title}`}
              className="text-xs px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap"
              style={{ border: '1.5px solid var(--line)', color: 'var(--ink-soft)' }}
            >
              แก้ไข
            </button>
            <button
              type="button"
              onClick={onDelete}
              aria-label={`ลบประกาศ ${n.title}`}
              className="text-xs px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap"
              style={{ border: '1.5px solid var(--line)', color: '#B23A48' }}
            >
              ลบ
            </button>
          </>
        )}
      </div>

      {n.body && <p className="text-sm mt-2 whitespace-pre-line">{n.body}</p>}

      <p className="text-xs mt-2" style={{ color: 'var(--ink-soft)' }}>
        {who} · ตั้งแต่ {fmtThaiDate(new Date(`${n.startsOn}T00:00:00`))}
        {n.endsOn ? ` ถึง ${fmtThaiDate(new Date(`${n.endsOn}T00:00:00`))}` : ' · ไม่มีวันหมดอายุ'}
      </p>

      {!dim && !n.read && (
        <button
          type="button"
          onClick={onAck}
          className="text-xs mt-2 px-3 py-1.5 rounded-lg font-semibold"
          style={{ border: '1.5px solid var(--line)', color: 'var(--primary)' }}
        >
          รับทราบ
        </button>
      )}
    </article>
  );
}
