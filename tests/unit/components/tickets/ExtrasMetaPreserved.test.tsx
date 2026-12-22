import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { TicketDetail } from '@/components/tickets/TicketDetail';
import { extrasForSave } from '@/components/tickets/serialize';
import type { OptionListName, Ticket } from '@/components/tickets/types';

/*
  หมายเหตุในใบงานหายไปเอง โดยไม่มีใครลบ (ร้านแจ้ง 22 ธ.ค. 2569)

  หมายเหตุ ผู้บันทึก ของแถม รูป QC ยืนยันการติดตั้ง ไม่มีคอลัมน์ของตัวเองใน
  ตารางใบงาน ทั้งหมดอยู่ในคีย์ `__meta` ข้างใน `extras` และตัวโหลดฝั่งหน้าจอ
  **แกะออก** แล้วกระจายเป็นฟิลด์ของใบงาน — `t.extras` บนหน้าจอจึงไม่มี `__meta`

  ทางบันทึกแบบแคบ (ปุ่ม "บันทึกข้อมูลเพิ่มเติม" และการติ๊ก/กรอกในบล็อกนั้น)
  ส่ง `t.extras` กลับไปตรง ๆ แล้วฝั่งฐานข้อมูลเขียนทับทั้งคอลัมน์ ข้อมูลครึ่งที่
  หน้าจอไม่เคยเห็นจึงหายทุกครั้งที่กด

  ด่านกันซ้ำมี 2 ชั้น ไฟล์นี้คุมชั้นแรก (ฝั่งหน้าจอต้องส่ง `__meta` ไปด้วย)
  ชั้นที่สองอยู่ใน migration 0103 (ก้อนที่ไม่มี `__meta` จะไม่ลบของเดิม)
*/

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

function options(overrides: Partial<Record<OptionListName, string[]>> = {}) {
  const o = Object.fromEntries(OPTION_LISTS.map((k) => [k, [] as string[]])) as Record<
    OptionListName,
    string[]
  >;
  return { ...o, ...overrides };
}

/** ใบที่ปิดงานแล้ว และมีหมายเหตุ/ของแถม/QC ครบ — เหมือนใบที่ร้านแจ้ง */
function ticketWithMeta(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'JT-CM-00233',
    shop: 'cm',
    customer: 'คุณ เอ',
    phone: '081',
    plate: '250 กก',
    carType: 'เก๋งเล็ก',
    brand: 'Toyota',
    model: 'Vios',
    color: 'ขาว',
    serviceType: '',
    status: 'ส่งมอบแล้ว',
    locked: true,
    bookingChannel: '',
    techByCategory: {},
    dropOffDateObj: new Date('2026-07-24T09:00:00+07:00'),
    pickupDateObj: new Date('2026-07-25T09:00:00+07:00'),
    extras: {},
    items: [],
    payments: [],
    notes: 'ลอกฟิล์มเดิมออกก่อน ห้ามใช้ใบมีด',
    notesByCategory: { ฟิล์มกันรอย: 'เน้นมุมล่างขวา' },
    wrapOptions: ['แถม หน้าจอ'],
    createdBy: 'แอดมินระบบ',
    qcBy: 'ช่างเอก',
    qcAlbumUrl: 'https://photos.example/album',
    installConfirmed: true,
    installConfirmedAt: '2026-11-01',
    ...overrides,
  };
}

function baseProps(ticket: Ticket) {
  return {
    initialTicket: ticket,
    isNew: false,
    shops: [{ id: 'cm', name: 'FINNIX CM' }],
    statuses: [
      { key: 'จองแล้ว', short: 'จองแล้ว', bg: '#F1EDE7', text: '#6B5F55', dot: '#B5AAA1' },
      { key: 'ส่งมอบแล้ว', short: 'ส่งมอบแล้ว', bg: '#DEEEEC', text: '#286B62', dot: '#2F8F82' },
    ],
    canDo: () => true,
    currentUserId: '00000000-0000-4000-8000-000000000001',
    currentUserName: 'ผู้ทดสอบ',
    initialOptions: options({ extra_options: ['Service', 'ประกัน'] }),
    initialStock: [],
    initialCarModels: [],
    initialPriceMatrix: [],
    filmPriceMatrix: [],
    initialRetailCustomers: [],
    initialCorporateBuyers: [],
    shopInfo: { cm: { vatRegistered: true } },
    saveAction: vi.fn(async () => ({ ok: true, id: 'JT-CM-00233' })),
    optionAction: vi.fn(async () => ({ ok: true })),
  };
}

describe('extrasForSave', () => {
  it('ประกอบ __meta กลับเข้าไปใน extras ที่หน้าจอถืออยู่', () => {
    const t = ticketWithMeta({ extras: { Service: { checked: true } } });

    const out = extrasForSave(t);

    expect(out.Service).toEqual({ checked: true });
    expect(out.__meta).toEqual({
      notes: 'ลอกฟิล์มเดิมออกก่อน ห้ามใช้ใบมีด',
      notesByCategory: { ฟิล์มกันรอย: 'เน้นมุมล่างขวา' },
      wrapOptions: ['แถม หน้าจอ'],
      createdBy: 'แอดมินระบบ',
      qcBy: 'ช่างเอก',
      qcPhotos: [],
      qcAlbumUrl: 'https://photos.example/album',
      installConfirmed: true,
      installConfirmedAt: '2026-11-01',
    });
  });

  it('รับ extras ก้อนใหม่มาแทนก้อนบนใบได้ โดย __meta ยังมาจากใบเดิม', () => {
    const t = ticketWithMeta({ extras: { Service: { checked: false } } });

    const out = extrasForSave(t, { Service: { checked: true } });

    expect(out.Service).toEqual({ checked: true });
    expect((out.__meta as Record<string, unknown>).notes).toBe('ลอกฟิล์มเดิมออกก่อน ห้ามใช้ใบมีด');
  });
});

describe('TicketDetail — บันทึกข้อมูลเพิ่มเติมแล้วหมายเหตุต้องไม่หาย', () => {
  it('ปุ่ม "บันทึกข้อมูลเพิ่มเติม" ส่ง __meta ไปด้วย', async () => {
    const t = ticketWithMeta({ extras: { Service: { checked: true } } });
    // พิมพ์ชนิดของ input ไว้ เพื่อให้ `mock.calls[0][0]` ไม่กลายเป็น never
    const extrasAction = vi.fn(
      async (input: { ticketId: string; extras: Record<string, unknown> }) => ({
        ok: true,
        ticketId: input.ticketId,
      }),
    );
    render(<TicketDetail {...baseProps(t)} extrasAction={extrasAction} />);

    fireEvent.click(screen.getByRole('button', { name: /บันทึกข้อมูลเพิ่มเติม/ }));

    await vi.waitFor(() => expect(extrasAction).toHaveBeenCalled());
    const sent = extrasAction.mock.calls[0][0];
    const meta = sent.extras.__meta as Record<string, unknown>;
    expect(meta.notes).toBe('ลอกฟิล์มเดิมออกก่อน ห้ามใช้ใบมีด');
    expect(meta.wrapOptions).toEqual(['แถม หน้าจอ']);
    expect(meta.createdBy).toBe('แอดมินระบบ');
    expect(meta.qcBy).toBe('ช่างเอก');
    expect(meta.installConfirmed).toBe(true);
    // และของบนหน้าจอยังไปครบ
    expect(sent.extras.Service).toEqual({ checked: true });
  });

  it('ติ๊กรายการใน ข้อมูลเพิ่มเติม ก็ยังส่ง __meta ไปด้วย', async () => {
    const t = ticketWithMeta({ extras: {} });
    // พิมพ์ชนิดของ input ไว้ เพื่อให้ `mock.calls[0][0]` ไม่กลายเป็น never
    const extrasAction = vi.fn(
      async (input: { ticketId: string; extras: Record<string, unknown> }) => ({
        ok: true,
        ticketId: input.ticketId,
      }),
    );
    render(<TicketDetail {...baseProps(t)} extrasAction={extrasAction} />);

    fireEvent.click(screen.getByLabelText('Service'));
    fireEvent.click(screen.getByRole('button', { name: /บันทึกข้อมูลเพิ่มเติม/ }));

    await vi.waitFor(() => expect(extrasAction).toHaveBeenCalled());
    const sent = extrasAction.mock.calls.at(-1)![0];
    expect((sent.extras.__meta as Record<string, unknown>).notes).toBe(
      'ลอกฟิล์มเดิมออกก่อน ห้ามใช้ใบมีด',
    );
  });
});
