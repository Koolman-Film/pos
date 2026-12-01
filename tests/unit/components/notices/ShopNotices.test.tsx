import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { ShopNoticesPanel } from '@/components/notices/ShopNoticesPanel';
import { UrgentNoticeBanner } from '@/components/notices/UrgentNoticeBanner';
import type { ShopNotice } from '@/lib/notices/shopNotices';

/**
 * ประกาศจากร้าน (0094, docs/DESIGN-whats-new.md).
 *
 * ร้านตอบ 1 ธ.ค. 2569 สองข้อ: แอดมินเป็นคนประกาศ และประกาศด่วนต้องเด่นกว่า
 * แถบปกติ เทสต์ชุดนี้ยึดสองข้อนั้นเป็นหลัก
 */
const notice = (over: Partial<ShopNotice> = {}): ShopNotice => ({
  id: 1,
  shopId: null,
  title: 'ปิดปรับปรุงระบบ 1 ธ.ค.',
  body: 'ปิด 09:00–12:00',
  urgent: false,
  startsOn: '2026-12-01',
  endsOn: null,
  read: false,
  ...over,
});

const shops = [{ id: 'cm', name: 'FINNIX FILM เชียงใหม่' }];

function panel(over: Record<string, unknown> = {}) {
  const saveAction = vi.fn(async () => ({ ok: true }));
  const deleteAction = vi.fn(async () => ({ ok: true }));
  const acknowledgeAction = vi.fn(async () => ({ ok: true }));
  render(
    <ShopNoticesPanel
      active={[notice()]}
      expired={[]}
      shops={shops}
      today="2026-12-01"
      isAdmin={false}
      saveAction={saveAction}
      deleteAction={deleteAction}
      acknowledgeAction={acknowledgeAction}
      {...over}
    />,
  );
  return { saveAction, deleteAction, acknowledgeAction };
}

describe('ShopNoticesPanel — ใครพิมพ์ได้', () => {
  it('ไม่ให้คนที่ไม่ใช่แอดมินเขียนประกาศ', () => {
    // ประกาศขึ้นหน้าจอของทุกคนในร้าน การให้สิทธิ์นี้คือการให้สิทธิ์พูดแทนร้าน
    panel();
    expect(screen.queryByRole('button', { name: /เพิ่มประกาศ/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^แก้ไขประกาศ/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^ลบประกาศ/ })).not.toBeInTheDocument();
  });

  it('ให้แอดมินเขียน แก้ และลบได้', () => {
    panel({ isAdmin: true });
    expect(screen.getByRole('button', { name: /เพิ่มประกาศ/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^แก้ไขประกาศ/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^ลบประกาศ/ })).toBeInTheDocument();
  });

  it('ซ่อนทั้งบล็อกจากคนทั่วไป เมื่อไม่มีประกาศ', () => {
    // หัวข้อว่าง ๆ ที่ขึ้นทุกวันโดยไม่มีอะไรข้างใต้ คือสิ่งที่คนเลิกมอง
    const { container } = render(
      <ShopNoticesPanel
        active={[]}
        expired={[]}
        shops={shops}
        today="2026-12-01"
        isAdmin={false}
        saveAction={vi.fn(async () => ({ ok: true }))}
        deleteAction={vi.fn(async () => ({ ok: true }))}
        acknowledgeAction={vi.fn(async () => ({ ok: true }))}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('แอดมินยังเห็นประกาศที่ไม่ได้แสดงอยู่ เพื่อแก้วันหรือลบ', () => {
    panel({ isAdmin: true, expired: [notice({ id: 9, title: 'ประกาศเก่า' })] });
    expect(screen.getByText(/ประกาศที่ไม่ได้แสดงอยู่ \(1\)/)).toBeInTheDocument();
  });

  it('ส่งประกาศใหม่พร้อมช่วงวันที่และความด่วน', async () => {
    const user = userEvent.setup();
    const { saveAction } = panel({ isAdmin: true, active: [] });

    await user.click(screen.getByRole('button', { name: /เพิ่มประกาศ/ }));
    await user.type(screen.getByLabelText('หัวข้อประกาศ'), 'หยุดสิ้นปี');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'ประกาศ' }));

    expect(saveAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'หยุดสิ้นปี', urgent: true, startsOn: '2026-12-01' }),
    );
  });
});

describe('UrgentNoticeBanner — ด่วนต้องเด่นกว่าแถบปกติ', () => {
  it('ไม่มีปุ่มไว้ก่อน มีแต่รับทราบ', async () => {
    const user = userEvent.setup();
    const ack = vi.fn(async () => ({ ok: true }));
    render(<UrgentNoticeBanner notices={[notice({ urgent: true })]} acknowledgeAction={ack} />);

    expect(screen.queryByRole('button', { name: 'ไว้ก่อน' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'รับทราบ' }));
    expect(ack).toHaveBeenCalledWith(1);
  });

  it('ขึ้นทุกใบพร้อมกัน ไม่ใช่ทีละใบ', () => {
    // ซ่อนใบที่สองไว้ข้างหลังใบแรก แปลว่าคนที่รีบกดรับทราบจะไม่มีวันรู้ว่ามีใบที่สอง
    render(
      <UrgentNoticeBanner
        notices={[
          notice({ id: 1, urgent: true, title: 'ใบแรก' }),
          notice({ id: 2, urgent: true, title: 'ใบที่สอง' }),
        ]}
        acknowledgeAction={vi.fn(async () => ({ ok: true }))}
      />,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('ไม่เรนเดอร์อะไรเลยเมื่อไม่มีประกาศด่วน', () => {
    const { container } = render(
      <UrgentNoticeBanner notices={[]} acknowledgeAction={vi.fn(async () => ({ ok: true }))} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
