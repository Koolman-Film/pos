/*
  พิมพ์บนมือถือ (ร้านแจ้ง 15 ธ.ค. 2569 — คลิปหน้าจอ iPhone).

  Safari บน iOS เปิดหน้าต่างพิมพ์ให้เฉพาะตอนที่ `window.print()` ถูกเรียกใน
  จังหวะเดียวกับนิ้วที่แตะ ของเดิมมี `await` (บันทึก) แล้วตามด้วย
  `setTimeout(…, 50)` คั่นไว้ทั้งคู่ บนคอมไม่มีกฎนี้จึงไม่เคยมีใครเห็นปัญหา
  ส่วนบนมือถือคือ "กดแล้วไม่มีอะไรเกิดขึ้น"

  เทสต์ชุดนี้จึงยืนยัน "จังหวะ" ไม่ใช่แค่ว่าพิมพ์หรือไม่พิมพ์: ตรวจ
  `window.print` ทันทีหลัง `fireEvent.click` จบ ซึ่งยังอยู่ใน tick เดียวกัน
  ถ้าใครเอา setTimeout/await กลับเข้ามา เทสต์ (ก) จะแดงทันที

  เหตุผลเต็ม: lib/print/userGesture.ts
*/
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { TicketDetail } from '@/components/tickets/TicketDetail';
import type { SaveResult } from '@/components/tickets/TicketDetail';
import type { OptionListName, Ticket } from '@/components/tickets/types';

const OPTION_LISTS: OptionListName[] = [
  'booking_channels',
  'service_types',
  'car_types',
  'car_brands',
  'time_slots',
  'film_positions',
  'wrap_positions',
  'extra_options',
  'slide_types',
  'technicians',
  'product_categories',
  'service_items',
  'payment_methods',
];

const statuses = [
  { key: 'จองแล้ว', short: 'จองแล้ว', bg: '#F1EDE7', text: '#6B5F55', dot: '#B5AAA1' },
  { key: 'กำลังติดตั้ง', short: 'กำลังติดตั้ง', bg: '#DEEEEC', text: '#286B62', dot: '#2F8F82' },
];

function options() {
  const o = Object.fromEntries(OPTION_LISTS.map((k) => [k, [] as string[]])) as Record<
    OptionListName,
    string[]
  >;
  o.product_categories = ['ฟิล์มกรองแสง'];
  o.film_positions = ['บานหน้า'];
  o.payment_methods = ['เงินสด'];
  return o;
}

/** ใบงานที่มีสินค้าขายแล้ว — ปุ่มพิมพ์ขึ้นเฉพาะใบที่มี `sold` */
function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'JT-CM-00214',
    shop: 'cm',
    customer: 'คุณ เอ',
    phone: '081',
    plate: '250 กก',
    carType: 'เก๋งเล็ก',
    brand: 'Toyota',
    model: 'Vios',
    color: 'ขาว',
    serviceType: '',
    status: 'จองแล้ว',
    bookingChannel: '',
    techByCategory: {},
    dropOffDateObj: new Date('2026-07-24T09:00:00+07:00'),
    pickupDateObj: new Date('2026-07-25T09:00:00+07:00'),
    extras: {},
    items: [
      {
        category: 'ฟิล์มกรองแสง',
        booked: '',
        bookedPrice: 0,
        sold: 'ฟิล์ม 3M CRM 60%',
        soldPrice: 5000,
      },
    ],
    payments: [],
    notes: '',
    ...overrides,
  };
}

function baseProps(
  ticket: Ticket,
  saveAction: () => Promise<SaveResult> = vi.fn(async () => ({ ok: true, id: ticket.id })),
) {
  return {
    initialTicket: ticket,
    isNew: false,
    shops: [{ id: 'cm', name: 'FINNIX CM' }],
    statuses,
    canDo: () => true,
    currentUserId: '00000000-0000-4000-8000-000000000001',
    currentUserName: 'ผู้ทดสอบ',
    initialOptions: options(),
    initialStock: [
      {
        id: 1,
        name: 'ฟิล์ม 3M CRM 60%',
        shortName: '3M60',
        category: 'ฟิล์มกรองแสง',
        shop: 'cm',
        qty: 5,
        cost: 800,
        sellPrice: 1000,
      },
    ],
    initialCarModels: [],
    initialPriceMatrix: [],
    filmPriceMatrix: [],
    initialRetailCustomers: [],
    initialCorporateBuyers: [],
    shopInfo: { cm: { vatRegistered: true } },
    saveAction,
    optionAction: vi.fn(async () => ({ ok: true })),
  };
}

/** แก้อะไรสักอย่างบนใบงาน เพื่อให้มีของยังไม่บันทึก */
function dirtyTheTicket() {
  const color = screen.getByDisplayValue('ขาว');
  fireEvent.change(color, { target: { value: 'ดำ' } });
}

describe('TicketDetail — จังหวะสั่งพิมพ์', () => {
  let printSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    printSpy = vi.fn();
    Object.defineProperty(window, 'print', { value: printSpy, writable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('(ก) ใบงานที่ไม่มีอะไรค้างบันทึก — พิมพ์ทันทีในจังหวะที่แตะ ไม่รอรอบถัดไป', () => {
    const saveAction = vi.fn(async () => ({ ok: true, id: 'JT-CM-00214' }));
    render(<TicketDetail {...baseProps(makeTicket(), saveAction)} />);

    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));

    // ยังไม่ได้ await อะไรเลย — ถ้ามี setTimeout หรือ await คั่น ตรงนี้จะเป็น 0
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(saveAction).not.toHaveBeenCalled();
  });

  it('(ข) มีของยังไม่บันทึก — บันทึกให้ก่อน ยังไม่พิมพ์ และบอกให้กดอีกครั้ง', async () => {
    const saveAction = vi.fn(async () => ({ ok: true, id: 'JT-CM-00214' }));
    render(<TicketDetail {...baseProps(makeTicket(), saveAction)} />);

    dirtyTheTicket();
    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));

    await waitFor(() => expect(saveAction).toHaveBeenCalledTimes(1));
    expect(printSpy).not.toHaveBeenCalled();
    expect(await screen.findByText(/กดปุ่มพิมพ์อีกครั้ง/)).toBeInTheDocument();
  });

  it('(ค) แตะอีกครั้งหลังบันทึก — พิมพ์ทันที ไม่บันทึกซ้ำ', async () => {
    const saveAction = vi.fn(async () => ({ ok: true, id: 'JT-CM-00214' }));
    render(<TicketDetail {...baseProps(makeTicket(), saveAction)} />);

    dirtyTheTicket();
    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));
    await waitFor(() => expect(saveAction).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));

    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(saveAction).toHaveBeenCalledTimes(1);
  });

  it('(ง) แก้ต่อหลังบันทึก — กลับไปบันทึกก่อนอีกรอบ ไม่พิมพ์ของที่ยังไม่บันทึก', async () => {
    const saveAction = vi.fn(async () => ({ ok: true, id: 'JT-CM-00214' }));
    render(<TicketDetail {...baseProps(makeTicket(), saveAction)} />);

    dirtyTheTicket();
    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));
    await waitFor(() => expect(saveAction).toHaveBeenCalledTimes(1));

    // แก้อีกหลังบันทึก — สแนปช็อตไม่ตรงแล้ว
    fireEvent.change(screen.getByDisplayValue('ดำ'), { target: { value: 'แดง' } });
    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));

    await waitFor(() => expect(saveAction).toHaveBeenCalledTimes(2));
    expect(printSpy).not.toHaveBeenCalled();
  });

  it('(จ) บันทึกไม่ผ่าน — ไม่พิมพ์ และไม่บอกให้กดอีกครั้ง', async () => {
    const saveAction = vi.fn(async () => ({ ok: false as const, error: 'บันทึกไม่สำเร็จ' }));
    render(<TicketDetail {...baseProps(makeTicket(), saveAction)} />);

    dirtyTheTicket();
    fireEvent.click(screen.getByRole('button', { name: /ใบงานขาย/ }));

    await waitFor(() => expect(saveAction).toHaveBeenCalledTimes(1));
    expect(printSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/กดปุ่มพิมพ์อีกครั้ง/)).not.toBeInTheDocument();
  });
});
