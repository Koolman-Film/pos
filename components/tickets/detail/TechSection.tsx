'use client';

import { useState } from 'react';

import { ManagedMultiChipPicker } from '@/components/ui/ManagedMultiChipPicker';
import { NO_QTY_CATEGORY, qtyProducts } from '@/lib/domain/techQty';

import { AttachmentField } from '@/components/ui/AttachmentField';

import type { StockRow, Ticket } from '../types';

const labelCls = 'text-xs font-medium block mb-1';

/**
 * ข้อมูลของช่าง — QC photos, install-confirmation form, and per-category
 * technician assignment + actual-quantity entry (which decrements stock).
 * Ported from reference/v0.4/finnix-film.html:1657-1760.
 */
export function TechSection({
  t,
  field,
  technicians,
  setTechnicians,
  updateActualQty,
  updateReworkQty,
  confirmInstall,
  shareQcAlbum,
  shopName,
  stock = [],
  attachmentUrlAction,
}: {
  t: Ticket;
  field: (key: keyof Ticket, value: unknown) => void;
  technicians: string[];
  setTechnicians: (v: string[]) => void;
  updateActualQty: (idx: number, productName: string, newQty: string) => void;
  /** ในจำนวนที่ใช้จริง เป็นของงานแก้เท่าไหร่ (migration 0091). */
  updateReworkQty?: (idx: number, productName: string, newQty: string) => void;
  confirmInstall: () => void;
  shareQcAlbum: () => void;
  shopName: (id: string) => string;
  /** Used only to show each product short-name-first, as everywhere else. */
  stock?: StockRow[];
  /** Mints a signed URL so a stored QC photo can be previewed. */
  attachmentUrlAction?: (path: string) => Promise<{ url?: string; error?: string }>;
}) {
  const isRework = !!t.extras?.['แก้งาน']?.checked;
  const [showQcPreview, setShowQcPreview] = useState(false);

  /**
   * An item counts as "has something on it" when a product was sold OR when its
   * positions carry products — a film item's `sold` is a summary line built from
   * the positions, so it is never the product itself.
   */
  const isFilled = (i: Ticket['items'][number]) =>
    !!i.sold || !!(i.positions && i.positions.some((p) => p.product));

  const qcCategories = [...new Set(t.items.filter(isFilled).map((i) => i.category))].filter(
    (c) => c === 'ฟิล์มกรองแสง' || c === 'ฟิล์มกันรอย',
  );

  const albumUrl = (t.qcAlbumUrl || '').trim();
  const hasAlbumUrl = albumUrl.length > 0;
  // Only http(s) is opened or shared. `javascript:` and `data:` in an href the
  // shop typed is how a link field becomes an attack on whoever clicks it.
  const albumUrlOk = /^https?:\/\/\S+$/i.test(albumUrl);

  // Either kind of evidence unlocks the confirmation form: a shop that keeps its
  // photos in a drive has done the QC just as much as one that uploaded them.
  const hasQcEvidence = !!(t.qcPhotos && t.qcPhotos.length > 0) || albumUrlOk;
  const showInstallConfirm = hasQcEvidence && qcCategories.length > 0;

  // The heading lives in the FormSection wrapper — see detail/FormSection.tsx.
  return (
    <div>
      <div className="mb-3 rounded-xl p-3" style={{ background: '#fff' }}>
        {/*
          Who checked the work. The photos below are the evidence; this is the
          person who stands behind them. Asked for once here and then carried
          onto every sheet that has a QC box — the ใบงานติดตั้ง, the ใบเซอร์วิส
          and the ใบเคลมประกัน — instead of being written by hand on each.
        */}
        <label className={labelCls} htmlFor="ticket-qc-by" style={{ color: 'var(--ink-soft)' }}>
          <i className="fa-solid fa-user-check mr-1"></i>QC ผู้รับผิดชอบ
        </label>
        <select
          id="ticket-qc-by"
          value={t.qcBy || ''}
          onChange={(e) => field('qcBy', e.target.value)}
          className="field w-full text-sm px-3 py-2 mb-3"
        >
          <option value="">ยังไม่ระบุ</option>
          {technicians.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          {/* Someone who has since left the list still shows on their own
              tickets — dropping them would silently blank an old sign-off. */}
          {t.qcBy && !technicians.includes(t.qcBy) && <option value={t.qcBy}>{t.qcBy}</option>}
        </select>
        <label className={labelCls} style={{ color: 'var(--ink-soft)' }}>
          <i className="fa-solid fa-camera mr-1"></i>QC ก่อนติดตั้ง
        </label>
        {/*
          The QC photos are the record of what the car looked like before anyone
          touched it — the shop's answer to "that scratch was not there". They
          are real uploads now (migration 0018); the form used to keep only the
          filenames, so the album it offered to share with the customer pointed
          at nothing.
        */}
        <div className="mt-1">
          <AttachmentField
            label="แนบรูป QC ก่อนติดตั้ง (เลือกได้หลายไฟล์)..."
            accept="image/*"
            paths={t.qcPhotos ?? []}
            onChange={(next) => field('qcPhotos', next)}
            folder={t.shop}
            urlAction={attachmentUrlAction}
          />
        </div>

        {/*
          A walk-around of one car is dozens of photos — slow to upload on shop
          wifi, and the shop already keeps them in a drive. A link to that album
          counts as QC evidence exactly like an upload does, and it is what the
          customer gets when the album is shared.
        */}
        <div className="mt-3 pt-3" style={{ borderTop: '1px dashed var(--line)' }}>
          <label className={labelCls} htmlFor="qc-album-url" style={{ color: 'var(--ink-soft)' }}>
            <i className="fa-solid fa-link mr-1"></i>หรือแนบลิงก์อัลบั้มรูป (Google Drive / อื่น ๆ)
          </label>
          <div className="flex gap-2">
            <input
              id="qc-album-url"
              type="url"
              inputMode="url"
              value={t.qcAlbumUrl || ''}
              onChange={(e) => field('qcAlbumUrl', e.target.value)}
              placeholder="https://drive.google.com/..."
              className="field flex-1 text-sm px-3 py-2"
            />
            {/* Only offered once the link can actually be opened — a half-typed
                address in a new tab is worse than no button. */}
            {albumUrlOk && (
              <a
                href={(t.qcAlbumUrl || '').trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-outline text-xs px-3 rounded-lg font-medium flex items-center gap-1.5 flex-shrink-0"
              >
                <i className="fa-solid fa-arrow-up-right-from-square"></i>เปิด
              </a>
            )}
          </div>
          {hasAlbumUrl && !albumUrlOk && (
            <p className="text-xs mt-1" style={{ color: '#B23A48' }}>
              <i className="fa-solid fa-triangle-exclamation mr-1"></i>
              ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://
            </p>
          )}
        </div>
      </div>
      {showInstallConfirm && (
        <div
          className="mb-3 rounded-xl p-3"
          style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}
        >
          <p
            className="text-xs font-semibold mb-2 flex items-center gap-1.5"
            style={{ color: 'var(--primary)' }}
          >
            <i className="fa-solid fa-file-signature"></i>แบบฟอร์มการยืนยันการติดตั้ง
          </p>
          {t.installConfirmed ? (
            <p
              className="text-xs font-semibold flex items-center gap-1.5 mb-3"
              style={{ color: '#4C7A3E' }}
            >
              <i className="fa-solid fa-circle-check"></i>ยืนยันการติดตั้งแล้ว &middot;{' '}
              {t.installConfirmedAt}
            </p>
          ) : (
            <button
              onClick={confirmInstall}
              className="btn-primary text-xs px-4 py-2 rounded-lg font-semibold w-full mb-3"
            >
              ยืนยันการติดตั้ง
            </button>
          )}
          <div className="flex flex-col gap-2 pt-3" style={{ borderTop: '1px solid var(--line)' }}>
            <button
              onClick={shareQcAlbum}
              className="btn-outline text-xs px-4 py-2 rounded-lg font-medium w-full flex items-center justify-center gap-2"
            >
              <i className="fa-solid fa-share-nodes"></i>แชร์อัลบั้มรูป QC ให้ลูกค้า (ดูอย่างเดียว)
            </button>
            <button
              onClick={() => setShowQcPreview(!showQcPreview)}
              className="text-xs px-4 py-2 rounded-lg font-medium w-full flex items-center justify-center gap-2"
              style={{ color: 'var(--primary)' }}
            >
              <i className={`fa-solid fa-eye${showQcPreview ? '-slash' : ''}`}></i>
              {showQcPreview
                ? 'ซ่อนตัวอย่างข้อมูลที่แชร์ให้ลูกค้า'
                : 'ดูตัวอย่างข้อมูลที่แชร์ให้ลูกค้า'}
            </button>
          </div>
          {showQcPreview && (
            <div
              className="mt-3 rounded-xl p-4"
              style={{ background: '#fff', border: '1.5px dashed var(--primary)' }}
            >
              <p
                className="text-xs font-semibold mb-3 text-center"
                style={{ color: 'var(--ink-faint)' }}
              >
                ตัวอย่างหน้าที่ลูกค้าเห็น (ดูอย่างเดียว)
              </p>
              <p className="text-sm font-bold mb-1">{shopName(t.shop)}</p>
              <p className="text-xs mb-3" style={{ color: 'var(--ink-soft)' }}>
                ลูกค้า: {t.customer || '-'} &middot; ทะเบียน: {t.plate || '-'}
              </p>
              <p className="text-xs font-semibold mb-1.5" style={{ color: 'var(--primary)' }}>
                <i className="fa-solid fa-camera mr-1"></i>รูป QC ก่อนติดตั้ง (
                {(t.qcPhotos || []).length} รูป)
              </p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {(t.qcPhotos || []).map((fn, fi) => (
                  <span
                    key={fi}
                    className="text-xs flex items-center gap-1.5 px-2 py-1 rounded-lg"
                    style={{ background: 'var(--paper)', color: 'var(--ink-soft)' }}
                  >
                    <i className="fa-solid fa-image"></i>
                    {fn}
                  </span>
                ))}
              </div>
              {albumUrlOk && (
                <p className="text-xs mb-3 break-all" style={{ color: 'var(--ink-soft)' }}>
                  <i className="fa-solid fa-link mr-1.5"></i>อัลบั้มรูปเพิ่มเติม: {albumUrl}
                </p>
              )}
              {qcCategories.includes('ฟิล์มกรองแสง') && (
                <div className="mb-3 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                  <p className="font-semibold mb-1" style={{ color: 'var(--ink)' }}>
                    ฟิล์มกรองแสง
                  </p>
                  <p className="mb-1">
                    1. การตรวจสภาพรถเป็นการตรวจสภาพก่อนการติดตั้งฟิล์มกรองแสง
                    ไม่ครอบคลุมถึงสภาพตัวรถ และชิ้นส่วนภายหลังจากที่ออกจากศูนย์บริการ
                    หรือมีการใช้งานทุกกรณี
                  </p>
                  <p className="mb-1">
                    2. โปรดนำทรัพย์สินมีค่าออกจากรถของท่านก่อนเข้ารับการบริการ
                    หากทรัพย์สินสูญหายทางร้านจะไม่รับผิดชอบทุกกรณี
                  </p>
                  <p className="mb-1">
                    3. ร้านจะไม่รับผิดชอบต่อความเสียหายใดๆ ทั้งสิ้น
                    ยกเว้นปัญหาที่เกิดจากผลิตภัณฑ์ที่ติดตั้งไปจากร้าน
                  </p>
                  <p>
                    4. ลูกค้าได้รับทราบข้อตกลงทั้งหมดข้างต้น และลงชื่อยินยอมรับทราบข้อตกลงดังกล่าว
                    ก่อนทำการติดตั้ง
                  </p>
                </div>
              )}
              {qcCategories.includes('ฟิล์มกันรอย') && (
                <div className="text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                  <p className="font-semibold mb-1" style={{ color: 'var(--ink)' }}>
                    ฟิล์มกันรอย
                  </p>
                  <p className="font-semibold mb-1.5" style={{ color: 'var(--ink)' }}>
                    แจ้งผลการตรวจสภาพรถและการติดตั้งฟิล์มกันรอย
                  </p>
                  <p className="mb-1.5">
                    ตามที่เจ้าหน้าที่ได้ดำเนินการตรวจสอบสภาพรถของท่านเรียบร้อยแล้ว
                    มีรายละเอียดเพื่อยืนยันการติดตั้งฟิล์มกันรอย ดังนี้ครับ/ค่ะ
                  </p>
                  <ul className="list-disc pl-4 mb-1.5">
                    <li className="mb-1">
                      <b>การรับรองสภาพรถ:</b> ทางร้านได้ตรวจสอบสภาพรถตามข้อเท็จจริงอย่างครบถ้วน
                      หากพบร่องรอยหรือความเสียหายเดิมที่มีอยู่ก่อนแล้ว
                      จะไม่ถือเป็นความรับผิดชอบของทางร้าน
                    </li>
                    <li>
                      <b>กรณีลูกค้าไม่สะดวกตรวจสภาพรถร่วมกัน:</b>{' '}
                      เนื่องจากท่านไม่สามารถอยู่ร่วมตรวจสอบพร้อมกับทางร้านได้
                      ทางร้านจึงขออนุญาตเป็นผู้ดำเนินการตรวจสอบแทน ทั้งนี้ หากพบร่องรอย,
                      ความเสียหายหรือจุดที่มีปัญหาก่อนการติดตั้ง ทางร้านจะรีบแจ้งให้ท่านทราบทันที
                      และรอยดังกล่าวจะไม่ถือเป็นความรับผิดชอบของทางร้าน
                    </li>
                  </ul>
                  <p>
                    ทางร้านจึงเรียนมาเพื่อขอความอนุเคราะห์จากท่านในการตรวจสอบข้อมูลและกดยืนยัน
                    เพื่อให้ทีมงานสามารถดำเนินการติดตั้งฟิล์มกันรอยให้กับรถของท่านได้อย่างราบรื่นต่อไปครับ/ค่ะ
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {/*
        ช่อง "งานแก้" ขึ้นเฉพาะใบที่ติ๊กแก้งานไว้ — อ่านจากใบงาน ไม่ใช่จาก
        รายการตัวเลือก ด้วยเหตุผลเดียวกับใบพิมพ์: ใบที่ถูกตีตราว่าเป็นงานแก้
        แล้ว ต้องคงตราไว้แม้มีคนลบ "แก้งาน" ออกจากรายการตัวเลือกทีหลัง
      */}
      {[...new Set(t.items.filter(isFilled).map((i) => i.category))].map((cat) => {
        const catItems = t.items.filter((i) => isFilled(i) && i.category === cat);
        const techList = (t.techByCategory && t.techByCategory[cat]) || [];
        return (
          <div key={cat} className="mb-3 rounded-xl p-3" style={{ background: 'var(--paper)' }}>
            <p className="text-xs font-semibold mb-2" style={{ color: 'var(--primary)' }}>
              {cat}
            </p>
            <div className="mb-3">
              <label className={labelCls} style={{ color: 'var(--ink-soft)' }}>
                ช่างที่รับผิดชอบ (หมวดนี้)
              </label>
              <ManagedMultiChipPicker
                values={techList}
                onChange={(v) => field('techByCategory', { ...(t.techByCategory || {}), [cat]: v })}
                options={technicians}
                setOptions={setTechnicians}
              />
            </div>
            {cat !== NO_QTY_CATEGORY && (
              <div>
                <label className={labelCls} style={{ color: 'var(--ink-soft)' }}>
                  จำนวนสินค้าที่ใช้จริง
                </label>
                {/*
                  This field used to be hidden until the ticket left "จองแล้ว",
                  which is why the technician could not find it on a booked job.
                  It is always available now, so the consequence has to be said
                  out loud instead: what is typed here moves real stock the
                  moment the ticket is saved.
                */}
                <p
                  className="text-xs mb-2 px-2.5 py-1.5 rounded-lg flex items-start gap-1.5"
                  style={{ background: '#FBF1DA', color: '#8A5A12' }}
                >
                  <i className="fa-solid fa-triangle-exclamation mt-0.5"></i>
                  <span>
                    ตัวเลขที่กรอกจะ<b>ตัดสต็อกจริงทันทีที่กดบันทึกใบงาน</b> —
                    กรอกเมื่อใช้ของแล้วเท่านั้น หากแก้ตัวเลขภายหลัง ระบบจะปรับสต็อกตามส่วนต่างให้เอง
                  </span>
                </p>
                {catItems.map((it) => {
                  const realIdx = t.items.indexOf(it);
                  // One row per DISTINCT product — from the positions on a film
                  // item, whose `sold` is a summary line ("บานหน้า: …, คู่หน้า: …")
                  // rather than a product. `qtyProducts` is also what decides
                  // whether this block stays open on a closed ticket, so the box
                  // on screen and the row that rule counts are the same row.
                  const withPositions = it.positions && it.positions.length > 0;
                  const products = qtyProducts(it);
                  return products.map((prod) => {
                    const stockMatch = stock.find((s) => s.name === prod);
                    const covers = withPositions
                      ? it
                          .positions!.filter((p) => p.product === prod)
                          .map((p) => p.position)
                          .join(', ')
                      : '';
                    return (
                      <div
                        key={realIdx + '-' + prod}
                        className="flex items-center justify-between gap-2 mb-2"
                      >
                        <span
                          className="text-xs min-w-0 flex-1"
                          style={{ color: 'var(--ink-soft)' }}
                        >
                          <span
                            className="block truncate font-medium"
                            style={{ color: 'var(--ink)' }}
                          >
                            {stockMatch?.shortName ? `${stockMatch.shortName} · ${prod}` : prod}
                          </span>
                          {covers && (
                            <span className="block truncate" style={{ color: 'var(--ink-faint)' }}>
                              {covers}
                            </span>
                          )}
                        </span>
                        <input
                          type="number"
                          placeholder="จำนวน"
                          // Every product row has an identical placeholder, so the
                          // product name is what makes this control identifiable —
                          // to a screen reader and to a test.
                          aria-label={`จำนวนที่ใช้จริง ${prod}`}
                          value={(it.actualQtyMap && it.actualQtyMap[prod]) || ''}
                          onChange={(e) => updateActualQty(realIdx, prod, e.target.value)}
                          className="field text-xs px-2.5 py-1.5 w-24 flex-shrink-0"
                        />
                        {/*
                          ขึ้นเฉพาะใบที่ติ๊กแก้งานไว้ (migration 0091).

                          ใบงานเกือบทั้งหมดไม่ใช่งานแก้ ช่องที่ขึ้นทุกใบคือช่อง
                          ที่ช่างต้องอ่านผ่านทุกครั้งตลอดไป เพื่อเว้นว่างไว้

                          เป็น "ในจำนวนนั้น" ไม่ใช่ "เพิ่มจากจำนวนนั้น" — ยอดที่
                          ตัดสต็อกยังเป็นช่องซ้ายมือตัวเดียว
                        */}
                        {isRework && updateReworkQty && (
                          <input
                            type="number"
                            placeholder="งานแก้"
                            aria-label={`ในจำนวนนั้น เป็นงานแก้ ${prod}`}
                            value={(it.reworkQtyMap && it.reworkQtyMap[prod]) || ''}
                            onChange={(e) => updateReworkQty(realIdx, prod, e.target.value)}
                            className="field text-xs px-2.5 py-1.5 w-24 flex-shrink-0"
                            style={{ borderColor: '#D8A83A' }}
                          />
                        )}
                      </div>
                    );
                  });
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
