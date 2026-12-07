'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { Badge, getStatus, type StatusConfig } from '@/components/ui/Badge';
import { JobDates } from '@/components/tickets/JobDates';
import { countMissingEvidence } from '@/lib/domain/paymentEvidence';
import { UncutStockChip } from '@/components/tickets/UncutStockChip';
import { missingStockCut } from '@/lib/domain/techQty';
import { PeriodShopFilter } from '@/components/ui/PeriodShopFilter';
import { rememberTicketFilter } from '@/lib/browser/ticketFilter';
import { fmt, fmtThaiDate } from '@/lib/domain/format';
import { currentMonthValue, daysAgoValue, exportStamp, todayValue } from '@/lib/domain/now';
import { DEFAULT_PERIOD, isInPeriod, spanOverlapsPeriod } from '@/lib/domain/period';
import { useIsMounted } from '@/lib/hooks/useIsMounted';
import { ticketTotal } from '@/lib/domain/tickets';
import { amountTerms, matchesSearch } from '@/lib/domain/search';
import { useSearchFromUrl } from '@/lib/hooks/useSearchFromUrl';

import type { Shop, TicketListRow } from './types';

/**
 * Ported from reference/v0.4/finnix-film.html:959-1149.
 *
 * Adaptations for the port:
 *  - filtering/sorting stay client-side over the fetched page's tickets (same UX);
 *  - the "create new" control is hidden unless `canDo('list.createNew')`;
 *  - shop-scoping shows via `accessibleShops` and is enforced for real by RLS;
 *  - navigation uses real routes (`/tickets/new`, `/tickets/[id]`) via anchors,
 *    the App Router equivalent of the prototype's `setView`/`setActiveId`.
 */
export function TicketList({
  tickets,
  statuses,
  canDo,
  accessibleShops,
  shops,
  canSeeAllShops = true,
  initialStatus,
  initialSearch,
  initialShop,
  initialCustomer,
  initialCategory,
  initialPeriod,
  initialPeriodValue,
  initialRangeStart,
  initialRangeEnd,
}: {
  tickets: TicketListRow[];
  statuses: StatusConfig[];
  canDo: (key: string) => boolean;
  accessibleShops: Shop[];
  shops?: Shop[];
  canSeeAllShops?: boolean;
  /** สถานะที่เปิดมาจากลิงก์บนแดชบอร์ด — seeds the filter, does not lock it. */
  initialStatus?: string;
  /** `?q=` — the header search, sent to this page. */
  initialSearch?: string;
  /**
   * มุมมองที่เปิดค้างไว้ — the branch, customer and period the list was left on
   * (lib/browser/ticketFilter.ts). กลับไปรายการใบงาน returns through these.
   */
  initialShop?: string;
  initialCustomer?: string;
  initialCategory?: string;
  initialPeriod?: string;
  initialPeriodValue?: string;
  initialRangeStart?: string;
  initialRangeEnd?: string;
}) {
  const shopList = shops ?? accessibleShops;
  const shopName = (id: string) => shopList.find((s) => s.id === id)?.name ?? id;

  // document.body only exists client-side; guard the print portal on mount.
  const mounted = useIsMounted();

  const [statusFilter, setStatusFilter] = useState(initialStatus || 'all');
  const [shopFilter, setShopFilter] = useState<string>(
    initialShop || (canSeeAllShops ? 'all' : accessibleShops[0]?.id || 'all'),
  );
  const [customerFilter, setCustomerFilter] = useState(initialCustomer || 'all');
  const [categoryFilter, setCategoryFilter] = useState(initialCategory || 'all');
  const [search, setSearch] = useSearchFromUrl(initialSearch);
  const [period, setPeriod] = useState<string>(initialPeriod || DEFAULT_PERIOD);
  const [periodValue, setPeriodValue] = useState(() => initialPeriodValue || currentMonthValue());
  const [rangeStart, setRangeStart] = useState(() => initialRangeStart || daysAgoValue(6));
  const [rangeEnd, setRangeEnd] = useState(() => initialRangeEnd || todayValue());

  /*
    What the list is showing, kept for the way back (ร้านขอ 19 ก.ย. 2569).
    Opening a job and coming back used to land on ทุกร้าน, so the branch and
    the status had to be picked again every time.
  */
  useEffect(() => {
    rememberTicketFilter({
      shop: shopFilter,
      status: statusFilter,
      customer: customerFilter,
      category: categoryFilter,
      search,
      period,
      periodValue,
      rangeStart,
      rangeEnd,
    });
  }, [
    shopFilter,
    statusFilter,
    customerFilter,
    categoryFilter,
    search,
    period,
    periodValue,
    rangeStart,
    rangeEnd,
  ]);

  function inSelectedPeriod(dateObj: Date | null | undefined) {
    return isInPeriod(dateObj, period, periodValue, rangeStart, rangeEnd);
  }

  /**
   * Everything the caller has narrowed to EXCEPT the status filter — shop,
   * customer, search and period. The status chips count over this, so each
   * number answers "how many would I get if I clicked here" and the totals
   * describe the same set of tickets the list below is showing. They used to be
   * counted over every loaded ticket, so switching the period left the chips
   * reporting one figure and the list another.
   */
  let scoped = tickets;
  if (shopFilter !== 'all') scoped = scoped.filter((t) => t.shop === shopFilter);
  if (customerFilter !== 'all') scoped = scoped.filter((t) => t.customer === customerFilter);
  // ชนิดสินค้า — a job counts if ANY of its lines is that kind: "งานฟิล์มกันรอย
  // เดือนนี้มีกี่คัน" is a question about the car coming in, not about a line.
  if (categoryFilter !== 'all') {
    scoped = scoped.filter((t) => t.items.some((i) => i.category === categoryFilter));
  }
  /*
    Search looks at everything the shop might remember a job by — the
    number on the ใบงาน, the phone, the car, what went on it, who fitted it,
    what it cost — not only the name and the plate (lib/domain/search.ts).

    And it looks across every date. Someone searching is looking for one
    particular job, usually an old one that has come back; a month filter
    that hides it makes the search look broken.
  */
  const searching = search.trim() !== '';
  if (searching) {
    scoped = scoped.filter((t) =>
      matchesSearch(search, [
        t.id,
        t.customer,
        t.phone,
        t.plate,
        t.brand,
        t.model,
        t.color,
        t.carType,
        t.bookingChannel,
        t.serviceType,
        t.status,
        getStatus(statuses, t.status).short,
        shopName(t.shop),
        t.items.map((i) => [i.category, i.sold, i.booked]),
        Object.values(t.techByCategory ?? {}),
        amountTerms(ticketTotal(t)),
      ]),
    );
  } else {
    /*
      งานที่ "อยู่ในช่วง" ไม่ใช่แค่งานที่รับเข้ามาในช่วง (ร้านขอ 15 ต.ค. 2569).

      เดิมกรองด้วยวันรับงานอย่างเดียว กด "วันนี้" จึงเห็นแต่ใบที่เปิดวันนี้ ส่วน
      รถที่รับมาเมื่อวานและยังไม่ได้ส่งคืนหายไปจากรายการ ทั้งที่มันคือรถที่ยัง
      อยู่ในร้านและเป็นงานที่ต้องทำวันนี้

      ใช้กติกาเดียวกันทุกช่วง ไม่ใช่เฉพาะ "วันนี้" — กฎสองแบบในปุ่มสี่ปุ่มที่
      อยู่ติดกัน คือกฎที่ไม่มีใครจำได้ว่าอันไหนใช้ตอนไหน งานที่คาบเดือนจึงขึ้น
      ทั้งสองเดือน ซึ่งถูก: มันถูกทำในทั้งสองเดือนจริง ๆ
    */
    scoped = scoped.filter((t) =>
      spanOverlapsPeriod(
        t.dropOffDateObj,
        t.pickupDateObj,
        period,
        periodValue,
        rangeStart,
        rangeEnd,
      ),
    );
  }

  const visible = statusFilter === 'all' ? scoped : scoped.filter((t) => t.status === statusFilter);

  const customerOptions = [
    ...new Set(
      (shopFilter === 'all' ? tickets : tickets.filter((t) => t.shop === shopFilter)).map(
        (t) => t.customer,
      ),
    ),
  ].sort((a, b) => a.localeCompare(b, 'th'));

  // The kinds of work this branch actually has on, not the whole register.
  const categoryOptions = [
    ...new Set(
      (shopFilter === 'all' ? tickets : tickets.filter((t) => t.shop === shopFilter))
        .flatMap((t) => t.items.map((i) => i.category))
        .filter((c): c is string => !!c),
    ),
  ].sort((a, b) => a.localeCompare(b, 'th'));

  const exportShopIds =
    shopFilter === 'all'
      ? accessibleShops.map((s) => s.id).filter((id) => visible.some((t) => t.shop === id))
      : [shopFilter];
  const exportGroups = exportShopIds.map((id) => ({
    shopId: id,
    items: visible
      .filter((t) => t.shop === id)
      .sort(
        (a, b) =>
          (a.dropOffDateObj ? new Date(a.dropOffDateObj).getTime() : 0) -
          (b.dropOffDateObj ? new Date(b.dropOffDateObj).getTime() : 0),
      ),
  }));

  async function exportExcel() {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    if (exportGroups.length === 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([]), 'ใบงาน');
    } else {
      exportGroups.forEach((g) => {
        const data = g.items.map((t) => ({
          // เรียกว่า "รับรถ" มาตลอด ทั้งที่ช่องในใบงานชื่อ วันที่รับงาน — และไฟล์
          // ที่ส่งออกไปไม่เคยมีวันส่งงานเลย ทั้งที่เป็นวันที่คนถามถึงบ่อยกว่า
          // ไล่ตรวจย้อนหลังจากไฟล์ได้โดยไม่ต้องเปิดระบบ — กรองคอลัมน์นี้ทีเดียวจบ
          หลักฐานการรับเงิน: countMissingEvidence(t.payments ?? []) > 0 ? 'ยังไม่แนบ' : 'ครบ',
          วันที่รับงาน: fmtThaiDate(t.dropOffDateObj),
          วันที่ส่งงาน: fmtThaiDate(t.pickupDateObj),
          เลขที่ใบงาน: t.id,
          ลูกค้า: t.customer,
          'ทะเบียนรถ/เลขถัง': t.plate,
          'ยี่ห้อ/รุ่น': [t.brand, t.model].filter(Boolean).join(' '),
          สินค้า: t.items.map((i) => i.category).join(', '),
          สถานะ: t.status,
          ยอดสุทธิ: ticketTotal(t),
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const sheetName =
          shopName(g.shopId)
            .replace(/[:\\/?*[\]]/g, '')
            .slice(0, 31) || g.shopId;
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      });
    }
    XLSX.writeFile(wb, `tickets-${shopFilter}-${exportStamp()}.xlsx`);
  }
  function exportPDF() {
    window.print();
  }

  const statusCounts: Record<string, number> = {};
  scoped.forEach((t) => {
    statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
  });

  /**
   * One chip per status IN THE STATUSES TABLE, in its configured order.
   *
   * These used to be four hard-coded prototype keys, so a shop that renamed or
   * added statuses got chips for things it no longer used ("รอชำระ" counting a
   * `ค้างชำระ` status that had been replaced) and none at all for the ones it
   * did. The dashboard's status bars already read the live table, which is why
   * the two screens disagreed; both sides now come from the same list.
   */
  const chips = [
    { key: 'all', label: 'ทั้งหมด', count: scoped.length },
    ...statuses.map((s) => ({
      key: s.key,
      label: s.short || s.key,
      count: statusCounts[s.key] || 0,
    })),
  ];

  return (
    <div className="fade-page">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <h1 className="text-xl font-bold">Book งาน</h1>
        <div className="flex items-center gap-2">
          {/* Only roles that may restore see the bin at all. */}
          {canDo('list.restore') && (
            <Link
              href="/tickets/trash"
              className="btn-outline text-sm px-4 py-2 rounded-xl font-medium flex items-center gap-2"
            >
              <i className="fa-solid fa-trash-can"></i>ถังขยะ
            </Link>
          )}
          {canDo('list.createNew') && (
            <Link
              href="/tickets/new"
              className="btn-primary text-sm px-4 py-2 rounded-xl font-semibold hidden sm:flex items-center gap-2"
            >
              <i className="fa-solid fa-plus"></i>สร้างใหม่
            </Link>
          )}
        </div>
      </div>
      {/*
        สาขาเป็นปุ่ม เหมือนแดชบอร์ด (ร้านขอ 17 ก.ย. 2569) — the shared bar the
        dashboard, สต็อก and ขายส่ง use, instead of a period bar of its own and a
        branch dropdown further down. Changing branch still clears the customer
        filter: another branch's customer list is a different list.
      */}
      <PeriodShopFilter
        shopFilter={shopFilter}
        setShopFilter={(v) => {
          setShopFilter(v);
          setCustomerFilter('all');
        }}
        period={period}
        setPeriod={setPeriod}
        periodValue={periodValue}
        setPeriodValue={setPeriodValue}
        rangeStart={rangeStart}
        setRangeStart={setRangeStart}
        rangeEnd={rangeEnd}
        setRangeEnd={setRangeEnd}
        allowAllShops={canSeeAllShops}
        shopOptions={accessibleShops}
      />
      <div className="card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row gap-3 mb-3">
          <div className="relative flex-1">
            <i
              className="fa-solid fa-magnifying-glass absolute left-3.5 top-3 text-xs"
              style={{ color: 'var(--ink-faint)' }}
            ></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหา ชื่อ / เบอร์โทร / ทะเบียน / เลขใบงาน / รถ / สินค้า / ช่าง"
              aria-label="ค้นหาใบงาน"
              className="field w-full text-sm pl-9 pr-3.5 py-2.5"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <select
            value={customerFilter}
            aria-label="กรองตามลูกค้า"
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="field flex-1 text-sm px-3.5 py-2.5"
          >
            <option value="all">ทุกลูกค้า</option>
            {customerOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={categoryFilter}
            aria-label="กรองตามชนิดสินค้า"
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="field flex-1 text-sm px-3.5 py-2.5"
          >
            <option value="all">ทุกชนิดสินค้า</option>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            aria-label="กรองตามสถานะ"
            onChange={(e) => setStatusFilter(e.target.value)}
            className="field flex-1 text-sm px-3.5 py-2.5"
          >
            <option value="all">ทุกสถานะ</option>
            {statuses.map((s) => (
              <option key={s.key} value={s.key}>
                {s.key}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              onClick={exportExcel}
              className="btn-outline text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <i className="fa-solid fa-file-excel" style={{ color: '#1D6F42' }}></i>Excel
            </button>
            <button
              onClick={exportPDF}
              className="btn-outline text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <i className="fa-solid fa-file-pdf" style={{ color: '#C0392B' }}></i>PDF
            </button>
          </div>
        </div>
        <div className="flex gap-2 mb-5 flex-wrap">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() => setStatusFilter(c.key)}
              className={`text-xs px-3.5 py-1.5 rounded-full font-semibold transition ${
                statusFilter === c.key ? 'pill-active' : 'pill-inactive'
              }`}
            >
              {c.label} {c.count}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2.5">
          {visible.length === 0 && (
            <p
              className="text-sm py-10 text-center flex flex-col items-center gap-2"
              style={{ color: 'var(--ink-faint)' }}
            >
              <i className="fa-regular fa-face-frown text-xl"></i>ไม่มีใบงานตรงกับตัวกรองนี้
            </p>
          )}
          {(shopFilter === 'all'
            ? accessibleShops
            : shopList.filter((s) => s.id === shopFilter)
          ).map((shop) => {
            const shopTickets = visible.filter((t) => t.shop === shop.id);
            if (shopTickets.length === 0) return null;
            return (
              <div key={shop.id}>
                {shopFilter === 'all' && (
                  <p
                    className="text-xs font-bold uppercase tracking-wide mt-3 mb-2 first:mt-0"
                    style={{ color: 'var(--primary)' }}
                  >
                    {shop.name} ({shopTickets.length})
                  </p>
                )}
                <div className="flex flex-col gap-2.5">
                  {shopTickets.map((t) => (
                    <a
                      key={t.id}
                      href={`/tickets/${t.id}`}
                      className="group rounded-2xl flex items-stretch justify-between cursor-pointer gap-3 overflow-hidden transition hover:shadow-md"
                      style={{ border: '1px solid var(--line)' }}
                    >
                      <div
                        className="status-bar"
                        style={{ background: getStatus(statuses, t.status).dot }}
                      ></div>
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between flex-1 min-w-0 gap-1.5 sm:gap-3 py-3 pr-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">
                            {t.customer} &middot; {t.plate}
                            {/* ยี่ห้อ/รุ่น — a plate says which car on paper; the make and
                                model are what the person at the counter recognises. */}
                            {(t.brand || t.model) && (
                              <span className="font-medium" style={{ color: 'var(--ink-soft)' }}>
                                {' '}
                                &middot; {[t.brand, t.model].filter(Boolean).join(' ')}
                              </span>
                            )}
                          </p>
                          <p
                            className="text-xs mt-0.5 truncate"
                            style={{ color: 'var(--ink-soft)' }}
                          >
                            {t.items.map((i) => i.category).join(' + ') || 'ยังไม่มีสินค้า'}{' '}
                            &middot; {t.id}
                            {/*
                              จองผ่าน — หลังเลขที่ใบงาน ไม่ใช่ก่อน.

                              บรรทัดนี้ถูก truncate ตัดท้าย และเลขที่ใบงานคือ
                              สิ่งที่คนใช้ค้นต่อ มันจึงต้องรอดก่อน
                            */}
                            {t.bookingChannel && (
                              <span style={{ color: 'var(--booking)' }}>
                                {' · จองผ่าน ' + t.bookingChannel}
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <div className="text-right">
                            {/*
                              ยอดรวม — the same net total the ticket, the Excel export and
                              the printed list use (`ticketTotal`), so no screen disagrees
                              about what a job is worth.
                            */}
                            <p
                              className="text-sm font-bold mb-1"
                              aria-label={`ยอดรวม ${fmt(ticketTotal(t))} บาท`}
                            >
                              {fmt(ticketTotal(t))}
                              <span
                                className="text-xs font-medium ml-1"
                                style={{ color: 'var(--ink-faint)' }}
                              >
                                บาท
                              </span>
                            </p>
                            <Badge status={t.status} statuses={statuses} />
                            {/*
                              รับเงินแล้วแต่ยังไม่มีสลิป (ร้านขอ 9 ต.ค. 2569).

                              "ช่วยให้ตรวจสอบย้อนหลังได้สะดวก" — คำถามนี้เคย
                              ตอบได้ด้วยการเปิดใบงานทีละใบเท่านั้น ป้ายอยู่บน
                              แถวเพื่อให้กวาดตาทั้งเดือนทีเดียวจบ

                              สีเหลือง ไม่ใช่สีแดง: ยังไม่แนบสลิปแปลว่ายังทำ
                              ไม่เสร็จ ไม่ได้แปลว่าบันทึกผิด
                            */}
                            {(() => {
                              const missing = countMissingEvidence(t.payments ?? []);
                              if (missing === 0) return null;
                              return (
                                <p
                                  className="text-xs mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
                                  style={{ background: '#FBF1DA', color: '#8A5A12' }}
                                  title={`มีการรับเงิน ${missing} รายการที่ยังไม่ได้แนบหลักฐาน`}
                                >
                                  <i className="fa-solid fa-paperclip text-[10px]"></i>
                                  ยังไม่แนบหลักฐาน
                                  {missing > 1 && ` ${missing}`}
                                </p>
                              );
                            })()}
                            {/*
                              ลงมือแล้วแต่ยังไม่ได้ตัดสต็อก (ร้านขอ 7 ธ.ค. 2569).

                              ใบงานขึ้นแถบเตือนอยู่แล้ว แต่ต้องเปิดใบนั้นถึงจะ
                              เห็น ซึ่งไม่ช่วยคนที่ยังไม่รู้ว่าใบไหนมีปัญหา —
                              ป้ายบนแถวทำให้กวาดตาทั้งหน้าทีเดียวจบ
                            */}
                            <UncutStockChip
                              rows={missingStockCut(
                                {
                                  items: t.items.map((i) => ({ ...i, category: i.category ?? '' })),
                                  status: t.status,
                                },
                                statuses.map((s) => s.key),
                              )}
                            />
                            <p
                              className="text-xs mt-1.5 hidden sm:block"
                              style={{ color: 'var(--ink-faint)' }}
                            >
                              {(() => {
                                const all = Object.values(t.techByCategory || {}).flat();
                                return all.length ? all.join(', ') : 'ยังไม่มอบหมาย';
                              })()}
                            </p>
                            {/*
                              วันที่อยู่บรรทัดของตัวเอง ไม่ต่อท้ายชื่อช่าง — สองวัน
                              บวกรายชื่อช่างสามคนในบรรทัดเดียว ถูกตัดด้วย truncate
                              จนไม่เหลือวันให้อ่าน ซึ่งเป็นสิ่งที่เพิ่งขอมา
                            */}
                            <JobDates
                              className="text-xs mt-0.5 hidden sm:block whitespace-nowrap"
                              dropOff={t.dropOffDateObj}
                              pickup={t.pickupDateObj}
                            />
                          </div>
                          <span className="row-action pr-3" style={{ color: 'var(--primary)' }}>
                            <i className="fa-solid fa-chevron-right text-xs"></i>
                          </span>
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {canDo('list.createNew') && (
          <Link
            href="/tickets/new"
            className="btn-outline mt-5 w-full rounded-full py-3 text-sm font-semibold flex items-center justify-center gap-2 sm:hidden"
          >
            <i className="fa-solid fa-plus"></i> สร้างใบงานใหม่
          </Link>
        )}
      </div>
      {mounted &&
        createPortal(
          <div className="print-area">
            <h2>
              รายการใบงาน{shopFilter !== 'all' ? ' · ' + shopName(shopFilter) : ''}
              {customerFilter !== 'all' ? ' · ' + customerFilter : ''}
              {statusFilter !== 'all' ? ' · ' + statusFilter : ''}
            </h2>
            <p>วันที่พิมพ์: {fmtThaiDate(new Date())}</p>
            {exportGroups.map((g) => (
              <div key={g.shopId} style={{ marginBottom: 16 }}>
                <h3>{shopName(g.shopId)}</h3>
                <table>
                  <thead>
                    <tr>
                      <th>วันที่รับงาน</th>
                      <th>วันที่ส่งงาน</th>
                      <th>เลขที่ใบงาน</th>
                      <th>ลูกค้า</th>
                      <th>ทะเบียนรถ/เลขถัง</th>
                      <th>สินค้า</th>
                      <th>สถานะ</th>
                      <th style={{ textAlign: 'right' }}>ยอดสุทธิ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((t) => (
                      <tr key={t.id}>
                        <td>{fmtThaiDate(t.dropOffDateObj)}</td>
                        <td>{fmtThaiDate(t.pickupDateObj)}</td>
                        <td>{t.id}</td>
                        <td>{t.customer}</td>
                        <td>{t.plate}</td>
                        <td>{t.items.map((i) => i.category).join(', ')}</td>
                        <td>{t.status}</td>
                        <td style={{ textAlign: 'right' }}>{fmt(ticketTotal(t))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            <p style={{ textAlign: 'right' }}>
              <strong>
                ยอดรวม:{' '}
                {fmt(
                  exportGroups.reduce(
                    (s, g) => s + g.items.reduce((s2, t) => s2 + ticketTotal(t), 0),
                    0,
                  ),
                )}{' '}
                บาท
              </strong>
            </p>
          </div>,
          document.body,
        )}
    </div>
  );
}
