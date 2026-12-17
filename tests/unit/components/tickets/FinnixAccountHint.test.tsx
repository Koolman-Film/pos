/*
  "เข้าบัญชีของ Finnix แล้ว 0.00" ตอบได้สองเรื่องที่ต่างกันมาก (ร้านแจ้ง 17 ธ.ค. 2569).

  ร้านส่งภาพหน้าจอมา: จ่ายเข้าแหล่งเงิน "เงิน FINNIX - Kbank" 3,000 แต่ใบงาน
  ขึ้นว่าเข้าบัญชีของ Finnix แล้ว 0.00 และเหลือต้องจ่ายคืนเต็มจำนวน

  ตัวเลขถูกตามกติกา — ระบบอ่านจาก "เงินในบัญชีนี้เป็นของ" ที่ตั้งไว้ใน
  การจัดการเงิน ไม่ได้อ่านจากชื่อบัญชี และ 0069 ตั้งใจไม่เดาจากชื่อ เพราะบัญชี
  ของสาขาที่บังเอิญมีคำว่า FINNIX อยู่ในชื่อจะถูกเดาผิด แล้วรายได้สาขาจะหาย

  สิ่งที่ผิดคือหน้าจอเงียบ: ศูนย์ที่แปลว่า "ยังไม่มีใครตั้งค่า" หน้าตาเหมือน
  ศูนย์ที่แปลว่า "เงินยังไม่เข้า" ทุกประการ เทสต์ชุดนี้ตรึงว่าตัวเลขไม่เปลี่ยน
  แต่หน้าจอบอกว่าทำไม
*/
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { TicketDetail } from '@/components/tickets/TicketDetail';
import type { PayAccount } from '@/lib/domain/payAccount';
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
];

function options() {
  const o = Object.fromEntries(OPTION_LISTS.map((k) => [k, [] as string[]])) as Record<
    OptionListName,
    string[]
  >;
  o.product_categories = ['ฟิล์มกรองแสง'];
  return o;
}

const FINNIX_KBANK = 'เงิน FINNIX - Kbank';

const accounts = (over: Partial<PayAccount> = {}): PayAccount[] => [
  { id: 1, shop: 'cm', name: 'เงินสดหน้าร้าน', kind: 'cash', accountNo: '' },
  { id: 2, shop: 'cm', name: FINNIX_KBANK, kind: 'bank', accountNo: '111-2', ...over },
];

/** ใบงานตามภาพที่ร้านส่งมา: ขายเป็นของ Finnix ทั้งใบ จ่ายเข้าบัญชีชื่อ FINNIX */
function makeTicket(method = FINNIX_KBANK): Ticket {
  return {
    id: 'JT-CM-00854',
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
    dropOffDateObj: new Date('2026-10-30T09:00:00+07:00'),
    pickupDateObj: new Date('2026-11-13T09:00:00+07:00'),
    extras: {},
    items: [
      {
        category: 'ฟิล์มกรองแสง',
        booked: '',
        bookedPrice: 0,
        sold: 'ฟิล์ม FINNIX CT 40%',
        soldPrice: 3000,
        finnixAmount: 3000,
      },
    ],
    payments: [{ type: 'มัดจำ', method, amount: 3000, date: '2026-10-30' }],
    notes: '',
  } as Ticket;
}

function baseProps(ticket: Ticket, payAccounts: PayAccount[]) {
  return {
    initialTicket: ticket,
    isNew: false,
    shops: [{ id: 'cm', name: 'FINNIX CM' }],
    statuses,
    canDo: () => true,
    currentUserId: '00000000-0000-4000-8000-000000000001',
    currentUserName: 'ผู้ทดสอบ',
    initialOptions: options(),
    initialStock: [],
    initialCarModels: [],
    initialPriceMatrix: [],
    filmPriceMatrix: [],
    initialRetailCustomers: [],
    initialCorporateBuyers: [],
    shopInfo: { cm: { vatRegistered: true } },
    payAccounts,
    saveAction: vi.fn(async () => ({ ok: true, id: ticket.id })),
    optionAction: vi.fn(async () => ({ ok: true })),
  };
}

const summary = () => screen.getByLabelText('สรุปรายได้ Finnix ของใบงานนี้');
/** บรรทัด "เข้าบัญชีของ Finnix แล้ว" โดยเฉพาะ — ยอดเดียวกันโผล่ได้หลายบรรทัดในกล่องนี้ */
const intoFinnix = () => within(summary()).getByText('เข้าบัญชีของ Finnix แล้ว').parentElement!;

describe('ใบงาน — เงินที่เข้าบัญชี Finnix ต้องสอดคล้องกับแหล่งเงินที่กรอก', () => {
  it('บัญชีชื่อ FINNIX แต่ยังตั้งเป็นเงินของสาขา — ยอดยังเป็น 0 และบอกว่าทำไม', () => {
    render(<TicketDetail {...baseProps(makeTicket(), accounts())} />);
    const box = summary();
    expect(within(intoFinnix()).getByText('0.00')).toBeInTheDocument();
    // ไม่เดาจากชื่อ — ตัวเลขไม่ขยับ แต่มีคำอธิบายและที่ให้ไปแก้
    expect(within(box).getByText(new RegExp(`${FINNIX_KBANK}`))).toBeInTheDocument();
    expect(within(box).getByText(/ยังตั้งเป็นเงินของสาขา/)).toBeInTheDocument();
    expect(within(box).getByRole('link', { name: /การจัดการเงิน/ })).toHaveAttribute(
      'href',
      '/money',
    );
  });

  it('ตั้งเจ้าของเป็น Finnix แล้ว — ยอดตรงกับรายการรับเงิน และคำเตือนหายไป', () => {
    render(<TicketDetail {...baseProps(makeTicket(), accounts({ owner: 'Finnix' }))} />);
    const box = summary();
    expect(within(intoFinnix()).getByText('3,000.00')).toBeInTheDocument();
    expect(within(box).queryByText(/ยังตั้งเป็นเงินของสาขา/)).not.toBeInTheDocument();
    expect(within(box).queryByRole('link')).not.toBeInTheDocument();
  });

  it('สาขายังไม่ได้ตั้งบัญชี Finnix ไว้เลย — บอกว่ายอดนี้จะเป็น 0 เสมอ', () => {
    // จ่ายเข้าเงินสดหน้าร้าน ชื่อไม่มีคำว่า Finnix จึงไม่มีบัญชีไหนให้ชี้
    render(<TicketDetail {...baseProps(makeTicket('เงินสดหน้าร้าน'), accounts())} />);
    expect(
      within(summary()).getByText(/ยังไม่ได้ตั้งว่าแหล่งเงินไหนเป็นบัญชีของ Finnix/),
    ).toBeInTheDocument();
  });

  it('สาขาตั้งบัญชี Finnix ไว้แล้ว แต่เงินก้อนนี้เข้าบัญชีสาขา — 0.00 คือคำตอบจริง ไม่ต้องเตือน', () => {
    render(
      <TicketDetail {...baseProps(makeTicket('เงินสดหน้าร้าน'), accounts({ owner: 'Finnix' }))} />,
    );
    const box = summary();
    expect(within(intoFinnix()).getByText('0.00')).toBeInTheDocument();
    expect(within(box).queryByRole('link')).not.toBeInTheDocument();
  });
});
