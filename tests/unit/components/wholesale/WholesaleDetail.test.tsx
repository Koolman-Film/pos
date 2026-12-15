import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// WholesaleList navigates with useRouter(); jsdom has no app-router context.
// Test-environment concern only.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

// หลักฐานการจัดส่งอัปโหลดจากเบราว์เซอร์ตรงไปที่ storage — there is no Supabase
// here, and what these tests are about is the rule, not the transport.
vi.mock('@/lib/storage/attachments', () => ({
  uploadAttachments: vi.fn(async (_bucket: string, folder: string, files: File[]) =>
    files.map((file) => ({
      path: `${folder}/${file.name}`,
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    })),
  ),
  discardAttachments: vi.fn(async () => {}),
  fileNameFromPath: (p: string) => p.split('/').pop() ?? p,
}));

import { WholesaleDetail } from '@/components/wholesale/WholesaleDetail';
import { WholesaleList } from '@/components/wholesale/WholesaleList';
import type { WsOrder } from '@/components/wholesale/types';
import { todayValue } from '@/lib/domain/now';

// The Step-3 order: a single line, no discount (requestedPrice with no
// listPrice), no returns/adjustments/payments — priced at 10 * 1000 = 10,000.
const order = {
  id: 'WS-CM-0091',
  status: 'รออนุมัติราคา',
  items: [{ name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 10, requestedPrice: 1000 }],
  returns: [],
  adjustments: [],
  payments: [],
} as unknown as WsOrder;

// A line whose offered price is below list price → a discount that needs
// approval; drives the `wholesale.priceApproval` gate.
const discountedOrder = {
  id: 'WS-CM-0092',
  status: 'รออนุมัติราคา',
  items: [
    { name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 10, listPrice: 1200, requestedPrice: 1000, reason: '' },
  ],
  returns: [],
  adjustments: [],
  payments: [],
} as unknown as WsOrder;

describe('WholesaleDetail', () => {
  it('hides the approve-price control when canDo("wholesale.priceApproval") is false', () => {
    render(<WholesaleDetail order={order} canDo={() => false} />);
    expect(screen.queryByText('อนุมัติราคานี้')).not.toBeInTheDocument();
  });

  it('shows the computed order total using orderTotal, not a re-derived number', () => {
    render(<WholesaleDetail order={order} canDo={() => true} />);
    // 10 * 1000, formatted by lib/domain/orders.ts + lib/domain/format.ts. The
    // faithful port shows this figure in both the "ยอดสุทธิ" and "คงเหลือ" rows,
    // so assert on the set rather than a single node.
    expect(screen.getAllByText(/10,000\.00/).length).toBeGreaterThan(0);
  });

  it('reveals the approve-price control only when the capability is granted', () => {
    const { rerender } = render(<WholesaleDetail order={discountedOrder} canDo={() => true} />);
    expect(screen.getByText('อนุมัติราคานี้')).toBeInTheDocument();

    rerender(<WholesaleDetail order={discountedOrder} canDo={() => false} />);
    // Gated off: the approve button is gone and the "waiting for management"
    // notice takes its place.
    expect(screen.queryByText('อนุมัติราคานี้')).not.toBeInTheDocument();
    expect(screen.getByText(/มีส่วนลดรออนุมัติจากผู้บริหาร/)).toBeInTheDocument();
  });

  it('denies every capability when neither canDo nor caps is supplied', () => {
    render(<WholesaleDetail order={discountedOrder} />);
    expect(screen.queryByText('อนุมัติราคานี้')).not.toBeInTheDocument();
  });
});

describe('WholesaleDetail totals', () => {
  const build = (over: Partial<WsOrder>) => ({ ...order, ...over }) as unknown as WsOrder;

  it('subtracts a return priced at the matching item price', () => {
    // 10 x 1000 = 10,000, less 2 returned at 1000 = 8,000.
    render(
      <WholesaleDetail
        order={build({
          returns: [{ item: 'ฟิล์ม 3M CRM (ม้วน)', qty: 2, reason: '' }],
        } as Partial<WsOrder>)}
        canDo={() => true}
      />,
    );
    expect(screen.getAllByText(/8,000\.00/).length).toBeGreaterThan(0);
  });

  it('ignores a return naming a product that is not on the order', () => {
    render(
      <WholesaleDetail
        order={build({ returns: [{ item: 'ไม่เคยขาย', qty: 5, reason: '' }] } as Partial<WsOrder>)}
        canDo={() => true}
      />,
    );
    expect(screen.getAllByText(/10,000\.00/).length).toBeGreaterThan(0);
  });

  it('applies adjustments to the total', () => {
    render(
      <WholesaleDetail
        order={build({
          adjustments: [{ amount: 500, reason: 'ค่าส่ง', date: '' }],
        } as Partial<WsOrder>)}
        canDo={() => true}
      />,
    );
    expect(screen.getAllByText(/9,500\.00/).length).toBeGreaterThan(0);
  });

  it('shows the outstanding balance after a part payment', () => {
    render(
      <WholesaleDetail
        order={build({
          payments: [{ amount: 4000, method: 'เงินสด', date: '', attachments: [] }],
        } as Partial<WsOrder>)}
        canDo={() => true}
      />,
    );
    // 10,000 billed, 4,000 paid → 6,000 outstanding.
    expect(screen.getAllByText(/6,000\.00/).length).toBeGreaterThan(0);
  });

  it('renders an order with no lines at all', () => {
    // The order id only appears inside the print portal, which is not mounted
    // here, so assert on the section that is always present.
    render(<WholesaleDetail order={build({ items: [] } as Partial<WsOrder>)} canDo={() => true} />);
    expect(screen.getAllByText(/รายการสินค้า/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/0\.00/).length).toBeGreaterThan(0);
  });
});

describe('WholesaleDetail capability gates', () => {
  it('accepts a serialisable caps map from a Server Component', () => {
    render(<WholesaleDetail order={discountedOrder} caps={{ 'wholesale.priceApproval': true }} />);
    expect(screen.getByText('อนุมัติราคานี้')).toBeInTheDocument();
  });

  it('gates bad-debt separately from price approval', () => {
    render(
      <WholesaleDetail
        order={order}
        caps={{ 'wholesale.priceApproval': true, 'wholesale.badDebt': false }}
      />,
    );
    expect(screen.queryByText(/ตัดหนี้สูญ/)).not.toBeInTheDocument();
  });
});

/**
 * เปิด PO ให้สาขาอื่นได้ (ตามสิทธิ์ที่มี).
 *
 * The branch was printed as plain text, so a new PO always belonged to whichever
 * of the caller's shops sorted first — head office could read and edit another
 * branch's PO but could not raise one for it.
 */
describe('WholesaleDetail — เลือกสาขาตอนเปิด PO ใหม่', () => {
  const SHOPS = [
    { id: 'cm', name: 'FINNIX FILM เชียงใหม่' },
    { id: 'lpg', name: 'FINNIX FILM ลำปาง' },
  ];
  const blank = { ...order, id: '', shop: 'cm' } as unknown as WsOrder;

  it('offers the branches the caller may act for', () => {
    render(<WholesaleDetail order={blank} isNew shops={SHOPS} canDo={() => true} />);
    // Buttons, like every other branch choice (ร้านแจ้ง 21 ก.ย. 2569).
    const picker = screen.getByRole('group', { name: 'สาขาที่เปิด PO' });
    expect(within(picker).getByRole('button', { name: /เชียงใหม่/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(picker).getByRole('button', { name: /ลำปาง/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('keeps it fixed on a PO that already exists', () => {
    // Its number, its stock and the customer's paperwork all name the branch.
    render(
      <WholesaleDetail
        order={{ ...order, shop: 'lpg' } as unknown as WsOrder}
        shops={SHOPS}
        canDo={() => true}
      />,
    );
    expect(screen.queryByLabelText('สาขาที่เปิด PO')).not.toBeInTheDocument();
    expect(screen.getByText(SHOPS[1].name)).toBeInTheDocument();
  });

  it('says nothing when the caller has one branch', () => {
    render(<WholesaleDetail order={blank} isNew shops={[SHOPS[0]]} canDo={() => true} />);
    expect(screen.queryByLabelText('สาขาที่เปิด PO')).not.toBeInTheDocument();
  });
});

/**
 * ตัดสต็อกไม่สำเร็จตอนบันทึก PO.
 *
 * Saving a PO deducts what was sold. When that fails — the product was renamed,
 * or the branch has no such product registered — the save still succeeds, which
 * is right: losing the sale over a stock lookup would be the worse failure. What
 * was wrong is that the failure was swallowed whole, so goods left the shelf and
 * the count never moved, and nobody knew until a stocktake months later.
 */
describe('WholesaleList — เตือนเมื่อตัดสต็อกไม่สำเร็จ', () => {
  const listProps = {
    orders: [],
    customers: [],
    wsStatuses: {},
    accessibleShops: [{ id: 'cm', name: 'FINNIX FILM เชียงใหม่' }],
  };

  it('shows what could not be deducted', () => {
    render(
      <WholesaleList
        {...listProps}
        canDo={() => true}
        stockWarning="บันทึก PO แล้ว แต่ตัดสต็อกไม่สำเร็จ: ฟิล์ม 3M CRM 60%"
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('ฟิล์ม 3M CRM 60%');
  });

  it('says nothing when everything deducted', () => {
    render(<WholesaleList {...listProps} canDo={() => true} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

/**
 * สต็อกของสาขาที่เลือก และการลบ PO.
 *
 * Two defects found in the first real week of the wholesale module: a PO could
 * not be deleted at all, and a new PO moved to another branch was offered no
 * products, because the stock it was handed was pinned to whichever branch the
 * draft happened to open on.
 */
describe('WholesaleDetail — สาขา และ ถังขยะ', () => {
  const shops = [
    { id: 'cm', name: 'FINNIX FILM เชียงใหม่' },
    { id: 'north', name: 'Finnix North' },
  ];
  const stock = [
    { id: 1, name: 'ฟิล์ม CT 40%', shortName: 'CT40', shop: 'cm', qty: 5, sellPrice: 900 },
    { id: 2, name: 'ฟิล์มกันรอย', shortName: 'PPF', shop: 'north', qty: 20, sellPrice: 1500 },
  ];
  const draft = { ...order, id: 'WS-NEW-1234', shop: 'cm', items: [] } as unknown as WsOrder;

  it('offers the chosen branch’s stock, not only the branch the draft opened on', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={draft} isNew shops={shops} stock={stock} canDo={() => true} />);

    await user.click(screen.getByText(/เพิ่มรายการสินค้า|เพิ่มสินค้า/));
    // The picker is type-to-search: the list opens on focus, and what it offers
    // is the shelf of the branch the PO is currently on.
    await user.click(screen.getByLabelText('สินค้าในรายการ'));
    expect(screen.getByText(/ฟิล์ม CT 40%/)).toBeInTheDocument();
    expect(screen.queryByText(/ฟิล์มกันรอย/)).not.toBeInTheDocument();

    // Switch to the wholesale-only branch: its shelf is what the PO now sells.
    await user.click(
      within(screen.getByRole('group', { name: 'สาขาที่เปิด PO' })).getByRole('button', {
        name: 'Finnix North',
      }),
    );
    await user.click(screen.getByLabelText('สินค้าในรายการ'));
    expect(screen.getByText(/ฟิล์มกันรอย/)).toBeInTheDocument();
  });

  it('ค้นหาสินค้าด้วยการพิมพ์ ทั้งชื่อเต็มและชื่อย่อ', async () => {
    // A branch carrying 135+ products whose names share long prefixes cannot be
    // scrolled through, and staff know the short name rather than the full one.
    const user = userEvent.setup();
    render(<WholesaleDetail order={draft} isNew shops={shops} stock={stock} canDo={() => true} />);

    await user.click(screen.getByText(/เพิ่มรายการสินค้า|เพิ่มสินค้า/));
    await user.type(screen.getByLabelText('สินค้าในรายการ'), 'CT40');
    expect(screen.getByText(/ฟิล์ม CT 40%/)).toBeInTheDocument();

    await user.click(screen.getByText(/ฟิล์ม CT 40%/));
    // Choosing a product still fills the price from that branch's stock.
    expect(screen.getByLabelText('สินค้าในรายการ')).toHaveValue('CT40 · ฟิล์ม CT 40%');
    // ราคามาตรฐาน and ราคาที่เสนอ both come from that shelf, so both read 900.
    expect(screen.getAllByDisplayValue('900')).toHaveLength(2);
  });

  it('drops a product the new branch does not carry rather than selling from an empty shelf', async () => {
    const user = userEvent.setup();
    const withItem = {
      ...draft,
      items: [{ name: 'ฟิล์ม CT 40%', qty: 2, listPrice: 900, requestedPrice: 900, reason: '' }],
    } as unknown as WsOrder;
    render(
      <WholesaleDetail order={withItem} isNew shops={shops} stock={stock} canDo={() => true} />,
    );

    await user.click(
      within(screen.getByRole('group', { name: 'สาขาที่เปิด PO' })).getByRole('button', {
        name: 'Finnix North',
      }),
    );
    // Kept as a line (the quantity is still wanted) but no longer claiming to
    // sell a product that branch has never stocked.
    expect(screen.getByLabelText('สินค้าในรายการ')).toHaveValue('');
  });

  it('offers ลบ PO only on a saved PO, and only with the capability', () => {
    const onDeleteOrder = vi.fn(async () => ({ ok: true }));
    const { rerender } = render(
      <WholesaleDetail order={order} canDo={() => true} onDeleteOrder={onDeleteOrder} />,
    );
    expect(screen.getByText('ลบ PO นี้')).toBeInTheDocument();

    // A draft has nothing to delete — ยกเลิก already throws it away.
    rerender(
      <WholesaleDetail order={order} isNew canDo={() => true} onDeleteOrder={onDeleteOrder} />,
    );
    expect(screen.queryByText('ลบ PO นี้')).not.toBeInTheDocument();

    rerender(<WholesaleDetail order={order} canDo={() => false} onDeleteOrder={onDeleteOrder} />);
    expect(screen.queryByText('ลบ PO นี้')).not.toBeInTheDocument();
  });

  it('warns that money was already received before deleting', async () => {
    const user = userEvent.setup();
    const paidOrder = {
      ...order,
      payments: [{ amount: 4000, method: 'เงินสด', date: '', attachments: [] }],
    } as unknown as WsOrder;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onDeleteOrder = vi.fn(async () => ({ ok: true }));

    render(<WholesaleDetail order={paidOrder} canDo={() => true} onDeleteOrder={onDeleteOrder} />);
    await user.click(screen.getByText('ลบ PO นี้'));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('4,000.00'));
    // Declined at the prompt → nothing is deleted.
    expect(onDeleteOrder).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('surfaces a refused delete instead of pretending it worked', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onDeleteOrder = vi.fn(async () => ({ ok: false, error: 'ไม่มีสิทธิ์ลบ PO' }));

    render(<WholesaleDetail order={order} canDo={() => true} onDeleteOrder={onDeleteOrder} />);
    await user.click(screen.getByText('ลบ PO นี้'));

    expect(await screen.findByText('ไม่มีสิทธิ์ลบ PO')).toBeInTheDocument();
    confirm.mockRestore();
  });
});

/**
 * เอกสารขายส่ง สี่ใบ และวันที่ที่มากับสองใบในนั้น.
 *
 * ขายส่งไม่ออกใบกำกับภาษี — ใบแจ้งหนี้ ใบส่งของ ใบรับคืนสินค้า ใบเสร็จรับเงิน
 * เท่านั้น. Two of them are also the accounting events: a ใบส่งของ IS the
 * delivery, which is when a wholesale sale is earned (the shop delivers first
 * and is paid weeks later), and a ใบรับคืนสินค้า IS the return.
 */
describe('WholesaleDetail — เอกสารขายส่ง', () => {
  const saved = {
    ...order,
    items: [
      { name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 10, listPrice: 1000, requestedPrice: 1000, uid: 'u1' },
    ],
    returns: [],
    payments: [],
  } as unknown as WsOrder;

  it('offers exactly the four wholesale documents, and no ใบกำกับภาษี', () => {
    render(<WholesaleDetail order={saved} canDo={() => true} />);
    for (const label of ['ใบแจ้งหนี้', 'ใบส่งของ', 'ใบรับคืนสินค้า', 'ใบเสร็จรับเงิน']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    expect(screen.queryByText(/ใบกำกับภาษี/)).not.toBeInTheDocument();
  });

  it('will not issue ใบรับคืนสินค้า until something has been returned', () => {
    render(<WholesaleDetail order={saved} canDo={() => true} />);
    expect(screen.getByRole('button', { name: /ใบรับคืนสินค้า/ })).toBeDisabled();
    expect(screen.getByText(/ต้องบันทึกการคืนสินค้าก่อน/)).toBeInTheDocument();
  });

  /*
    ใบส่งของใบแรก ต้องมีหลักฐานก่อน (migration 0055).

    Pressing the button no longer records anything on its own: the same
    transition takes the goods off the shelf and counts the sale, and a bare
    date settles nothing when a customer says the delivery never came.
  */
  it('asks for การจัดส่ง before ใบส่งของ is issued the first time', async () => {
    const user = userEvent.setup();
    const onRecordDelivery = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail order={saved} canDo={() => true} onRecordDelivery={onRecordDelivery} />,
    );
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    expect(onRecordDelivery).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/ขนส่ง \/ เลขพัสดุ \/ ผู้รับ/)).toBeInTheDocument();
  });

  it('refuses to record a delivery with no ข้อมูลการจัดส่ง', async () => {
    const user = userEvent.setup();
    const onRecordDelivery = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail order={saved} canDo={() => true} onRecordDelivery={onRecordDelivery} />,
    );
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    await user.click(screen.getByRole('button', { name: /บันทึกการจัดส่ง/ }));
    expect(onRecordDelivery).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/ต้องกรอกข้อมูลการจัดส่ง/);
  });

  it('refuses to record a delivery with no หลักฐาน attached', async () => {
    const user = userEvent.setup();
    const onRecordDelivery = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail order={saved} canDo={() => true} onRecordDelivery={onRecordDelivery} />,
    );
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    await user.type(screen.getByLabelText(/ขนส่ง \/ เลขพัสดุ \/ ผู้รับ/), 'นิ่มซี่เส็ง NMS123456');
    await user.click(screen.getByRole('button', { name: /บันทึกการจัดส่ง/ }));
    expect(onRecordDelivery).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/ต้องแนบหลักฐาน/);
  });

  it('records the delivery with its evidence once both are given', async () => {
    const user = userEvent.setup();
    const onRecordDelivery = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail
        order={{ ...saved, shop: 'cm' } as unknown as WsOrder}
        canDo={() => true}
        onRecordDelivery={onRecordDelivery}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    await user.type(screen.getByLabelText(/ขนส่ง \/ เลขพัสดุ \/ ผู้รับ/), 'นิ่มซี่เส็ง NMS123456');
    // แยกตามสาขาและตาม PO — one folder per order keeps the bucket navigable
    // when somebody has to go and look for a slip from last quarter.
    await user.upload(
      screen.getByLabelText(/แนบหลักฐาน/),
      new File(['x'], 'slip.jpg', { type: 'image/jpeg' }),
    );
    await user.click(screen.getByRole('button', { name: /บันทึกการจัดส่ง/ }));
    expect(onRecordDelivery).toHaveBeenCalledWith(
      saved.id,
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      'นิ่มซี่เส็ง NMS123456',
      [`cm/${saved.id}/slip.jpg`],
    );
  });

  /*
    บันทึกการจัดส่งแล้ว ต้องกด "ใบส่งของ" อีกครั้งถึงจะพิมพ์ (ร้านแจ้ง 15 ธ.ค. 2569).

    การบันทึกรอบจัดส่งต้อง \`await\` เซิร์ฟเวอร์ และ Safari บน iPhone ทิ้งคำสั่ง
    พิมพ์ที่ตามหลัง await ไปเงียบ ๆ — ของเดิมบนมือถือคือ "บันทึกแล้วแต่ใบส่งของ
    ไม่ออก" (เหตุผลเต็ม: lib/print/userGesture.ts)
  */
  it('บันทึกการจัดส่งแล้วยังไม่พิมพ์ — กด ใบส่งของ อีกครั้งถึงพิมพ์', async () => {
    const user = userEvent.setup();
    const print = vi.fn();
    Object.defineProperty(window, 'print', { value: print, writable: true });
    const onRecordDelivery = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail
        order={{ ...saved, shop: 'cm' } as unknown as WsOrder}
        canDo={() => true}
        onRecordDelivery={onRecordDelivery}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    await user.type(screen.getByLabelText(/ขนส่ง \/ เลขพัสดุ \/ ผู้รับ/), 'นิ่มซี่เส็ง NMS123456');
    await user.upload(
      screen.getByLabelText(/แนบหลักฐาน/),
      new File(['x'], 'slip.jpg', { type: 'image/jpeg' }),
    );
    await user.click(screen.getByRole('button', { name: /บันทึกการจัดส่ง/ }));

    await waitFor(() => expect(onRecordDelivery).toHaveBeenCalledTimes(1));
    expect(print).not.toHaveBeenCalled();
    expect(await screen.findByText(/กด "ใบส่งของ" อีกครั้งเพื่อพิมพ์/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    expect(print).toHaveBeenCalledTimes(1);
    // ไม่บันทึกรอบจัดส่งซ้ำ — แตะที่สองคือการพิมพ์อย่างเดียว
    expect(onRecordDelivery).toHaveBeenCalledTimes(1);
  });

  it('does NOT re-date a delivery that already happened', async () => {
    // A second ใบส่งของ is a reprint. Re-dating the sale because somebody printed
    // it again would move revenue between months with nobody deciding to.
    const user = userEvent.setup();
    const onRecordDelivery = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail
        order={
          {
            ...saved,
            deliveredAt: '2026-08-20',
            // ส่งครบแล้วจริง ๆ — ซึ่งคือสิ่งที่ PO เก่าทุกใบได้จากการ backfill
            // ของ 0077 การกดอีกครั้งจึงเป็นการพิมพ์ซ้ำ ไม่ใช่รอบใหม่
            deliveries: [
              {
                uid: 'd1',
                date: '2026-08-20',
                note: 'นิ่มซี่เส็ง',
                attachments: [],
                items: [{ itemUid: 'u1', name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 10 }],
              },
            ],
          } as unknown as WsOrder
        }
        canDo={() => true}
        onRecordDelivery={onRecordDelivery}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
    expect(onRecordDelivery).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/ขนส่ง \/ เลขพัสดุ \/ ผู้รับ/)).toBeNull();
    expect(screen.getByText(/ส่งของแล้วเมื่อ 20 ส\.ค\. 2569/)).toBeInTheDocument();
  });

  /**
   * ส่งของหลายรอบใน PO เดียว (migration 0077).
   *
   * ลูกค้าสั่ง 200 ม้วน รับไปก่อน 80 ที่เหลือรออีกสองสัปดาห์ (ร้านแจ้ง 28 ก.ย.
   * 2569). แผงเดิมจึงถามเพิ่มว่ารอบนี้ส่งอะไรไปเท่าไหร่ โดยตั้งต้นที่ของที่ยัง
   * ค้างทั้งหมด — ส่งครั้งเดียวจบยังเป็นการกดยืนยันครั้งเดียวเหมือนเดิม
   */
  describe('ส่งหลายรอบ', () => {
    type DeliveryInput = {
      orderId: string;
      uid: string;
      date: string;
      note: string;
      attachments: string[];
      items: { uid: string; name: string; qty: number }[];
    };

    const bigOrder = {
      ...saved,
      items: [
        { name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 200, listPrice: 1200, requestedPrice: 1200, uid: 'u1' },
        { name: 'ลำโพง 6 นิ้ว', qty: 10, listPrice: 500, requestedPrice: 450, uid: 'u2' },
      ],
    } as unknown as WsOrder;

    const fillEvidence = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.type(screen.getByLabelText(/ขนส่ง \/ เลขพัสดุ \/ ผู้รับ/), 'นิ่มซี่เส็ง NMS1');
      await user.upload(
        screen.getByLabelText(/แนบหลักฐาน/),
        new File(['x'], 'slip.jpg', { type: 'image/jpeg' }),
      );
    };

    it('ตั้งต้นที่ของที่ยังค้างทั้งหมด', async () => {
      const user = userEvent.setup();
      render(<WholesaleDetail order={bigOrder} canDo={() => true} onSaveDelivery={vi.fn()} />);
      await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
      expect(screen.getByLabelText('จำนวนที่ส่ง ฟิล์ม 3M CRM (ม้วน)')).toHaveValue(200);
      expect(screen.getByLabelText('จำนวนที่ส่ง ลำโพง 6 นิ้ว')).toHaveValue(10);
    });

    it('ส่งบางส่วนได้ และส่งไปเฉพาะบรรทัดที่มีจำนวน', async () => {
      const user = userEvent.setup();
      // Typed through its argument, so `mock.calls[0][0]` is the round.
      const onSaveDelivery = vi.fn<(input: DeliveryInput) => Promise<{ ok: boolean }>>(
        async () => ({ ok: true }),
      );
      render(
        <WholesaleDetail order={bigOrder} canDo={() => true} onSaveDelivery={onSaveDelivery} />,
      );
      await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
      const film = screen.getByLabelText('จำนวนที่ส่ง ฟิล์ม 3M CRM (ม้วน)');
      await user.clear(film);
      await user.type(film, '80');
      const speaker = screen.getByLabelText('จำนวนที่ส่ง ลำโพง 6 นิ้ว');
      await user.clear(speaker);
      await user.type(speaker, '0');
      await fillEvidence(user);
      await user.click(screen.getByRole('button', { name: /บันทึกการจัดส่ง/ }));

      expect(onSaveDelivery).toHaveBeenCalledTimes(1);
      const sent = onSaveDelivery.mock.calls[0][0];
      // ลำโพงที่ยังไม่ได้ส่ง ต้องไม่ถูกส่งไปเป็นศูนย์ — แถวศูนย์ในรอบส่งของคือ
      // เอกสารที่บอกว่าเคยส่งของจำนวนศูนย์ ซึ่งไม่ใช่เหตุการณ์ที่เกิดขึ้น
      expect(sent.items).toEqual([{ uid: 'u1', name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 80 }]);
    });

    it('ส่งเกินของที่ยังค้าง ถูกปฏิเสธก่อนถึงเซิร์ฟเวอร์', async () => {
      const user = userEvent.setup();
      const onSaveDelivery = vi.fn(async () => ({ ok: true }));
      render(
        <WholesaleDetail
          order={
            {
              ...bigOrder,
              deliveries: [
                {
                  uid: 'd1',
                  date: '2026-09-10',
                  note: 'รอบแรก',
                  attachments: [],
                  items: [{ itemUid: 'u1', name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 80 }],
                },
              ],
            } as unknown as WsOrder
          }
          canDo={() => true}
          onSaveDelivery={onSaveDelivery}
        />,
      );
      await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));
      // ค้างอยู่ 120 — ตั้งต้นให้เท่านั้น ไม่ใช่ 200
      const film = screen.getByLabelText('จำนวนที่ส่ง ฟิล์ม 3M CRM (ม้วน)');
      expect(film).toHaveValue(120);
      await user.clear(film);
      await user.type(film, '130');
      await fillEvidence(user);
      await user.click(screen.getByRole('button', { name: /บันทึกการจัดส่ง/ }));
      expect(onSaveDelivery).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(/เหลือให้ส่งอีก 120/);
    });

    it('บอกความคืบหน้าของแต่ละรายการ และแสดงรอบที่ส่งไปแล้ว', () => {
      render(
        <WholesaleDetail
          order={
            {
              ...bigOrder,
              deliveries: [
                {
                  id: 7,
                  uid: 'd1',
                  date: '2026-09-10',
                  note: 'นิ่มซี่เส็ง NMS123456',
                  attachments: [],
                  items: [{ itemUid: 'u1', name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 80 }],
                },
              ],
            } as unknown as WsOrder
          }
          canDo={() => true}
        />,
      );
      expect(screen.getByText(/ส่งแล้ว 80\/200/)).toBeInTheDocument();
      expect(screen.getByText(/ค้างอีก 120/)).toBeInTheDocument();
      expect(screen.getByText(/รอบส่งของ \(1\)/)).toBeInTheDocument();
      expect(screen.getByText(/นิ่มซี่เส็ง NMS123456/)).toBeInTheDocument();
    });
  });
});

/**
 * หัวเอกสารของสาขาที่ขายผ่านพนักงานขาย.
 *
 * Finnix North sells through โหน่ง and เคน, and a wholesale buyer rings the
 * person who sold to them — not a branch switchboard. So those documents carry
 * the shop name and THAT rep's phone, and nothing else: an address block buries
 * the one number the customer wants.
 */
describe('WholesaleDetail — หัวเอกสาร และใบส่งของ', () => {
  const NORTH = [
    { id: 1, shop: 'north', name: 'โหน่ง', phone: '081-111-2222' },
    { id: 2, shop: 'north', name: 'เคน', phone: '082-333-4444' },
  ];
  const shopInfo = {
    north: {
      companyName: 'บริษัท ฟินนิกซ์ นอร์ท จำกัด',
      address: '99 ถนนทดสอบ เชียงใหม่',
      phone: '053-000-000',
      paymentChannels: [],
    },
  };
  const northOrder = {
    ...order,
    shop: 'north',
    salesBy: 'โหน่ง',
    createdAt: '2026-09-01T02:00:00Z',
    items: [{ name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 10, listPrice: 1000, requestedPrice: 1000 }],
    returns: [],
    payments: [],
  } as unknown as WsOrder;

  const printed = () => document.querySelector('.print-area')!;

  it('heads the document with the rep’s phone, not the branch address', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={northOrder}
        canDo={() => true}
        salesPeople={NORTH}
        shopInfo={shopInfo}
        shops={[{ id: 'north', name: 'Finnix North' }]}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบแจ้งหนี้/ }));

    const sheet = printed();
    expect(sheet.textContent).toContain('โหน่ง โทร 081-111-2222');
    expect(sheet.textContent).not.toContain('99 ถนนทดสอบ');
    expect(sheet.textContent).not.toContain('053-000-000');
  });

  it('signs the issuer’s line for them, and leaves the customer’s blank', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<WholesaleDetail order={northOrder} canDo={() => true} salesPeople={NORTH} />);
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));

    const sheet = printed();
    expect(sheet.textContent).toContain('ลงชื่อ โหน่ง ผู้ส่งของ');
    expect(sheet.textContent).toContain('ผู้รับของ');
    expect(sheet.textContent).toMatch(/ลงชื่อ\.+ ผู้รับของ/);
  });

  it('puts the invoice reference and the PO date on the ใบส่งของ', async () => {
    // The two dates on a wholesale sale are days apart, and this is the only
    // document where the customer can see both.
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<WholesaleDetail order={northOrder} canDo={() => true} salesPeople={NORTH} />);
    await user.click(screen.getByRole('button', { name: /ใบส่งของ/ }));

    const sheet = printed();
    expect(sheet.textContent).toContain('อ้างอิง INV-CM-0091');
    expect(sheet.textContent).toContain('เปิด PO 1 ก.ย. 2569');
    // Same form as the invoice: the amounts are on it.
    expect(sheet.textContent).toContain('ยอดรวมสุทธิ');
  });

  it('ไม่พิมพ์ที่อยู่บนเอกสารขายส่ง ไม่ว่าใบไหน', async () => {
    // เอกสารขายส่งระบุแค่ชื่อร้านกับชื่อพนักงานขาย. A wholesale buyer rings the
    // person who sold to them; the address buries that line, and for a
    // wholesale-only branch it is not a place anyone visits.
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={northOrder}
        canDo={() => true}
        salesPeople={NORTH}
        shopInfo={shopInfo}
        shops={[{ id: 'north', name: 'Finnix North' }]}
      />,
    );

    for (const doc of [/ใบแจ้งหนี้/, /ใบส่งของ/]) {
      await user.click(screen.getByRole('button', { name: doc }));
      expect(printed().textContent).not.toContain('99 ถนนทดสอบ');
    }
  });

  it('พิมพ์ชื่อพนักงานขาย แม้ยังไม่ได้บันทึกเบอร์โทรไว้', async () => {
    // The production case this was found in: the reps were named on the POs but
    // had no rows in `sales_people`, so the letterhead — which looked the phone
    // up first — printed no seller at all. The PO says who sold it; that is the
    // fact the document has to carry.
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={northOrder}
        canDo={() => true}
        salesPeople={[]}
        shopInfo={shopInfo}
        shops={[{ id: 'north', name: 'Finnix North' }]}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบแจ้งหนี้/ }));

    const sheet = printed();
    expect(sheet.textContent).toContain('โหน่ง');
    expect(sheet.textContent).toContain('ลงชื่อ โหน่ง');
    expect(sheet.textContent).not.toContain('99 ถนนทดสอบ');
  });
});

/**
 * ตัวกรองและสรุปรายพนักงานขาย.
 *
 * Finnix North sells through โหน่ง and เคน, and the shop needs to see each
 * person's own POs, sales and outstanding balance without exporting to Excel
 * first. Branches that do not record a seller must be unaffected.
 */
describe('WholesaleList — พนักงานขาย', () => {
  // Dated today so the default period (this month) keeps them on screen.
  const today = todayValue();
  const po = (id: string, salesBy: string, qty: number, paid = 0) =>
    ({
      id,
      shop: 'north',
      customerId: 1,
      status: 'ค้างชำระ',
      createdAt: today,
      salesBy,
      items: [{ name: 'ฟิล์ม 3M CRM (ม้วน)', qty, requestedPrice: 1000 }],
      returns: [],
      adjustments: [],
      payments: paid ? [{ amount: paid, method: 'เงินสด', date: today }] : [],
    }) as unknown as WsOrder;

  const listProps = {
    customers: [{ id: 1, name: 'ร้านทดสอบ', phone: '', address: '' }],
    wsStatuses: {},
    accessibleShops: [{ id: 'north', name: 'Finnix North' }],
    canDo: () => true,
  };

  const orders = [
    po('WS-N-0001', 'โหน่ง', 10, 4000),
    po('WS-N-0002', 'เคน', 3),
    po('WS-N-0003', '', 1),
  ];

  it('สรุปยอดขายและค้างรับรายคน', () => {
    render(<WholesaleList {...listProps} orders={orders} />);
    const summary = screen.getByText('สรุปรายพนักงานขาย').closest('div') as HTMLElement;

    // โหน่ง: one PO of 10,000 with 4,000 paid → 6,000 still owed.
    expect(within(summary).getByText('โหน่ง')).toBeInTheDocument();
    expect(within(summary).getByText(/6,000\.00/)).toBeInTheDocument();
    // เคน: 3,000 and nothing paid.
    expect(within(summary).getByText('เคน')).toBeInTheDocument();
    // The unassigned PO belongs to nobody and gets no line of its own.
    expect(within(summary).queryByText('ไม่ระบุ')).not.toBeInTheDocument();
  });

  it('กรองรายการตามพนักงานขาย และนับ "ไม่ระบุ" แยก', async () => {
    const user = userEvent.setup();
    render(<WholesaleList {...listProps} orders={orders} />);

    await user.selectOptions(screen.getByLabelText('กรองตามพนักงานขาย'), 'เคน');
    // The id shows on the row and again in the print sheet, which the same
    // filter feeds — assert on presence, not on a single node.
    expect(screen.getAllByText(/WS-N-0002/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/WS-N-0001/)).toHaveLength(0);

    // ไม่ระบุ is a choice of its own — "which of mine have no seller".
    await user.selectOptions(screen.getByLabelText('กรองตามพนักงานขาย'), 'unassigned');
    expect(screen.getAllByText(/WS-N-0003/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/WS-N-0002/)).toHaveLength(0);
  });

  it('สรุปนับเฉพาะรายการที่แสดงอยู่ ไม่ใช่ทั้งหมด', async () => {
    const user = userEvent.setup();
    render(<WholesaleList {...listProps} orders={orders} />);

    await user.selectOptions(screen.getByLabelText('กรองตามพนักงานขาย'), 'เคน');
    const summary = screen.getByText('สรุปรายพนักงานขาย').closest('div') as HTMLElement;
    // The summary sits above the rows and has to agree with them.
    expect(within(summary).queryByText('โหน่ง')).not.toBeInTheDocument();
    expect(within(summary).getByText('เคน')).toBeInTheDocument();
  });

  it('ไม่แสดงตัวกรองในสาขาที่ไม่ได้บันทึกพนักงานขาย', () => {
    const anon = [
      { ...orders[0], salesBy: '' },
      { ...orders[1], salesBy: '' },
    ].map((o) => o as unknown as WsOrder);
    render(<WholesaleList {...listProps} orders={anon} />);
    // Every PO unassigned means there is nobody to filter BY; the "ไม่ระบุ"
    // choice alone would filter to the whole list.
    expect(screen.queryByText('สรุปรายพนักงานขาย')).not.toBeInTheDocument();
  });
});

/**
 * เช็คลงวันที่ล่วงหน้า และการยืนยันเงินเข้า (migration 0048).
 *
 * The shop is paid mostly by post-dated cheque, so a payment row now spans
 * three days: taken in, dated on its face, and actually cleared. Only the last
 * one is money, and only `wholesale.confirmPayment` may declare it.
 */
describe('WholesaleDetail — การรับเงินแบบเช็ค', () => {
  const chequePayment = {
    amount: 20000,
    method: 'เช็คธนาคารกสิกร',
    date: '2026-09-01',
    uid: 'p-cheque-1',
    status: 'แจ้งแล้ว',
    chequeNo: '0012345',
    chequeBank: 'KBANK',
    chequeDate: '2026-10-15',
    attachments: [],
  };
  const chequeOrder = {
    ...order,
    id: 'WS-N-0101',
    shop: 'north',
    payments: [chequePayment],
  } as unknown as WsOrder;

  it('ยอดที่แจ้งแล้วไม่ถูกนับเป็นชำระแล้ว', () => {
    render(<WholesaleDetail order={chequeOrder} canDo={() => true} />);
    // 10,000 owed and a 20,000 cheque in the drawer: still 10,000 outstanding.
    expect(screen.getByText('แจ้งแล้ว รอยืนยัน')).toBeInTheDocument();
    expect(screen.queryByText('ชำระครบแล้ว')).not.toBeInTheDocument();
  });

  it('ให้กรอกเลขที่เช็ค ธนาคาร และวันที่หน้าเช็ค เมื่อวิธีชำระเป็นเช็ค', () => {
    render(<WholesaleDetail order={chequeOrder} canDo={() => true} />);
    expect(screen.getByLabelText('เลขที่เช็ค')).toHaveValue('0012345');
    expect(screen.getByLabelText('ธนาคารของเช็ค')).toHaveValue('KBANK');
    expect(screen.getByLabelText('วันที่หน้าเช็ค')).toHaveValue('2026-10-15');
  });

  /*
    ธนาคารเลือกจากรายการ ไม่ใช่พิมพ์เอง (ร้านขอ 6 พ.ย. 2569).

    ช่องพิมพ์เปล่าทำให้ธนาคารเดียวกันถูกบันทึกได้หลายแบบ แล้วเช็คของธนาคาร
    เดียวกันก็ไม่รวมกันในรายการเช็คค้างรับ
  */
  it('ธนาคารเป็น dropdown ของธนาคารไทย', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={chequeOrder} canDo={() => true} />);

    const bank = screen.getByLabelText('ธนาคารของเช็ค');
    expect(bank.tagName).toBe('SELECT');
    const names = within(bank)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(names).toContain('กสิกรไทย');
    expect(names).toContain('ไทยพาณิชย์');
    expect(names).toContain('ออมสิน');

    await user.selectOptions(bank, 'ไทยพาณิชย์');
    expect(bank).toHaveValue('ไทยพาณิชย์');
  });

  it('ชื่อธนาคารที่พิมพ์ไว้ก่อนมี dropdown ยังอยู่ในรายการ', () => {
    // ถ้ามันหลุดไป การเปิดใบเก่ามาแก้ยอดเงินจะล้างธนาคารของเช็คทิ้งโดยไม่มีใคร
    // ตั้งใจ — หลักฐานว่าเป็นเช็คของธนาคารไหน หายไปพร้อมกับการกดบันทึก
    render(<WholesaleDetail order={chequeOrder} canDo={() => true} />);
    const bank = screen.getByLabelText('ธนาคารของเช็ค');
    expect(within(bank).getByRole('option', { name: 'KBANK' })).toBeInTheDocument();
    expect(bank).toHaveValue('KBANK');
  });

  it('เลือกธนาคารแล้ว ค่าไปถึงตอนบันทึก PO', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(<WholesaleDetail order={chequeOrder} canDo={() => true} onSaveOrder={onSaveOrder} />);

    await user.selectOptions(screen.getByLabelText('ธนาคารของเช็ค'), 'กรุงเทพ');
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));

    const sent = onSaveOrder.mock.calls[0][0] as WsOrder;
    expect(sent.payments[0].chequeBank).toBe('กรุงเทพ');
  });

  it('ซ่อนปุ่มยืนยันเงินเข้าเมื่อไม่มีสิทธิ์', () => {
    render(
      <WholesaleDetail
        order={chequeOrder}
        caps={{ 'wholesale.confirmPayment': false }}
        onConfirmPayment={async () => ({ ok: true })}
      />,
    );
    expect(screen.queryByText('ยืนยันเงินเข้า')).not.toBeInTheDocument();
  });

  it('ยืนยันเงินเข้าแล้วยอดที่รอยืนยันหายไป', async () => {
    const user = userEvent.setup();
    const onConfirmPayment = vi.fn(async () => ({ ok: true }));
    render(
      <WholesaleDetail
        order={chequeOrder}
        caps={{ 'wholesale.confirmPayment': true }}
        onConfirmPayment={onConfirmPayment}
      />,
    );

    await user.click(screen.getByText('ยืนยันเงินเข้า'));
    await user.clear(screen.getByLabelText('วันที่เงินเข้าจริง'));
    await user.type(screen.getByLabelText('วันที่เงินเข้าจริง'), '2026-10-16');
    await user.click(screen.getByText('ยืนยันว่าเงินเข้าแล้ว'));

    // The date the money landed is the confirmer's to type: a cheque banked on
    // Friday and credited on Monday belongs to Monday.
    expect(onConfirmPayment).toHaveBeenCalledWith('WS-N-0101', 'p-cheque-1', '2026-10-16');
    expect(screen.queryByText('แจ้งแล้ว รอยืนยัน')).not.toBeInTheDocument();
  });

  it('ไม่ให้ยืนยันรายการที่ยังไม่ได้บันทึก', async () => {
    const user = userEvent.setup();
    render(
      <WholesaleDetail
        order={{ ...chequeOrder, payments: [] } as unknown as WsOrder}
        caps={{ 'wholesale.confirmPayment': true }}
        onConfirmPayment={async () => ({ ok: true })}
      />,
    );
    await user.click(screen.getByText(/เพิ่มรายการรับเงิน/));
    // The server cannot confirm a row it has never seen, and the error it would
    // return is not something the user could act on.
    expect(screen.getByText(/บันทึก PO ก่อน/)).toBeInTheDocument();
    expect(screen.queryByText('ยืนยันเงินเข้า')).not.toBeInTheDocument();
  });

  it('ใบเสร็จออกได้ตั้งแต่รับเช็ค และพิมพ์รายละเอียดเช็คไว้บนใบ', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<WholesaleDetail order={chequeOrder} canDo={() => true} />);

    await user.click(screen.getByRole('button', { name: /ใบเสร็จรับเงิน/ }));
    const sheet = document.querySelector('.print-area') as HTMLElement;
    expect(sheet.textContent).toContain('0012345');
    expect(sheet.textContent).toContain('KBANK');
    // Says on its own face that the money has not arrived — a receipt reading
    // only "รับเงินแล้ว 20,000" against a cheque dated next month is read by
    // each side as meaning something different.
    expect(sheet.textContent).toContain('ยังไม่ได้ขึ้นเงิน');
    expect(sheet.textContent).toContain('หนี้จะถูกตัดเมื่อเช็คขึ้นเงิน');
  });

  /*
    ใบเสร็จบอกแค่ จ่ายวันไหน และจ่ายเท่าไหร่ (ร้านขอ 27 ต.ค. 2569).

    แหล่งรับเงินคือบัญชีฝั่งร้านที่เงินก้อนนั้นไปลง ลูกค้าไม่ได้ถือใบนี้ไว้
    เพื่อรู้เรื่องนั้น — ส่วนรายละเอียดเช็คอยู่ต่อ เพราะนั่นคือตัวเช็คที่
    ลูกค้ายื่นมาเอง ไม่ใช่บัญชีของร้าน
  */
  it('ใบเสร็จไม่บอกว่าเงินเข้าบัญชีไหนของร้าน', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={
          {
            ...chequeOrder,
            payments: [
              {
                ...chequePayment,
                method: 'กสิกร ออมทรัพย์',
                chequeNo: '',
                chequeBank: '',
                chequeDate: '',
              },
            ],
          } as unknown as WsOrder
        }
        canDo={() => true}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ใบเสร็จรับเงิน/ }));
    const sheet = document.querySelector('.print-area') as HTMLElement;
    expect(sheet.textContent).not.toContain('กสิกร ออมทรัพย์');
    // วันที่กับยอดยังต้องอยู่ครบ — นั่นคือทั้งหมดที่ใบเสร็จรับรอง
    expect(sheet.textContent).toContain('1 ก.ย. 2569');
    expect(sheet.textContent).toContain('20,000.00');
  });
});

/**
 * ลบรายการสินค้า และลบรายการคืน.
 *
 * Neither row could be removed at all: a line typed by mistake stayed on the PO
 * and on every document it printed. The adjustment rows had a bin from the
 * start, so this is filling a gap rather than adding a feature.
 */
describe('WholesaleDetail — ลบรายการ', () => {
  const twoLines = {
    ...order,
    id: 'WS-CM-0101',
    items: [
      { name: 'ฟิล์ม A', qty: 2, listPrice: 1000, requestedPrice: 1000, reason: '' },
      { name: 'ฟิล์ม B', qty: 3, listPrice: 500, requestedPrice: 500, reason: '' },
    ],
    returns: [{ item: 'ฟิล์ม A', qty: 1, reason: 'ของชำรุด', date: '2026-09-10' }],
  } as unknown as WsOrder;

  it('ลบรายการสินค้าออกได้ และยอดรวมลดตาม', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={twoLines} canDo={() => true} />);

    // 2*1,000 + 3*500 = 3,500, less the 1,000 return = 2,500.
    expect(screen.getAllByText(/2,500.00/).length).toBeGreaterThan(0);

    await user.click(screen.getByLabelText('ลบรายการสินค้าที่ 1'));
    // ฟิล์ม A is gone, so its return prices at nothing: 1,500 left.
    expect(screen.getAllByText(/1,500.00/).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('ลบรายการสินค้าที่ 2')).not.toBeInTheDocument();
  });

  it('ลบรายการคืนสินค้าออกได้', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={twoLines} canDo={() => true} />);

    await user.click(screen.getByLabelText('ลบรายการคืนสินค้าที่ 1'));
    // The return no longer reduces the total: back to the full 3,500.
    expect(screen.getAllByText(/3,500.00/).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('ลบรายการคืนสินค้าที่ 1')).not.toBeInTheDocument();
  });
});

/**
 * กำหนดชำระเงิน (migration 0049).
 *
 * ขายส่งส่งของก่อนแล้วเก็บเงินทีหลัง so every PO carries a credit term, and the
 * system recorded it nowhere — the invoice went out saying what was owed and
 * nothing about when, which left the shop chasing on memory.
 */
describe('WholesaleDetail — กำหนดชำระเงิน', () => {
  const dueOrder = {
    ...order,
    id: 'WS-CM-0120',
    dueAt: '2026-10-31',
    deliveredAt: '2026-09-30',
  } as unknown as WsOrder;
  const printed = () => document.querySelector('.print-area')!;

  it('พิมพ์ลงในใบแจ้งหนี้และใบส่งของ', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<WholesaleDetail order={dueOrder} canDo={() => true} />);

    for (const doc of [/ใบแจ้งหนี้/, /ใบส่งของ/]) {
      await user.click(screen.getByRole('button', { name: doc }));
      expect(printed().textContent).toContain('กำหนดชำระเงิน 31 ต.ค. 2569');
    }
  });

  it('ไม่พิมพ์บนใบเสร็จ เพราะจ่ายไปแล้ว', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={
          {
            ...dueOrder,
            payments: [{ amount: 10000, method: 'เงินสด', date: '2026-10-02', attachments: [] }],
          } as unknown as WsOrder
        }
        canDo={() => true}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบเสร็จรับเงิน/ }));
    expect(printed().textContent).not.toContain('กำหนดชำระเงิน');
  });

  it('ไม่มีวันที่ตกลงกันไว้ ก็ไม่พิมพ์อะไรเลย', async () => {
    // Inventing one from the delivery date would put a demand on the customer's
    // paperwork that nobody agreed to.
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={{ ...dueOrder, dueAt: '' } as unknown as WsOrder}
        canDo={() => true}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบแจ้งหนี้/ }));
    expect(printed().textContent).not.toContain('กำหนดชำระเงิน');
  });
});

/**
 * เปิดจากแดชบอร์ดแล้วเห็นเฉพาะรายการที่กดมา.
 *
 * Clicking a counter that says 3 and landing on a list of 40 leaves the reader
 * to find those three by eye — which is the job the counter was supposed to
 * have done for them.
 */
describe('WholesaleList — กรองตามที่กดมาจากแดชบอร์ด', () => {
  const today = todayValue();
  const po = (id: string, status: string, over: Record<string, unknown> = {}) =>
    ({
      id,
      shop: 'cm',
      customerId: 1,
      status,
      createdAt: today,
      items: [{ name: 'ฟิล์ม A', qty: 1, listPrice: 1000, requestedPrice: 1000 }],
      returns: [],
      adjustments: [],
      payments: [],
      ...over,
    }) as unknown as WsOrder;

  const orders = [
    po('WS-CM-0001', 'ค้างชำระ'),
    po('WS-CM-0002', 'ปิดงานแล้ว'),
    // A discount waiting on ผู้บริหาร.
    po('WS-CM-0003', 'รออนุมัติราคา', {
      items: [{ name: 'ฟิล์ม A', qty: 1, listPrice: 1000, requestedPrice: 800 }],
    }),
    // A reduction written after delivery, also waiting.
    po('WS-CM-0004', 'จัดส่งแล้ว', {
      adjustments: [{ amount: 200, reason: 'ต่อรอง', date: today, status: 'รออนุมัติ' }],
    }),
  ];

  const listProps = {
    orders,
    customers: [{ id: 1, name: 'ร้านทดสอบ', phone: '', address: '' }],
    wsStatuses: {},
    accessibleShops: [{ id: 'cm', name: 'FINNIX FILM เชียงใหม่' }],
    canDo: () => true,
  };

  it('เปิดด้วยสถานะ แสดงเฉพาะสถานะนั้น', () => {
    render(<WholesaleList {...listProps} initialStatus="ค้างชำระ" />);
    expect(screen.getAllByText(/WS-CM-0001/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/WS-CM-0002/)).toHaveLength(0);
  });

  it('เปิดด้วย approval=pending แสดงทั้งส่วนลดและปรับราคาที่รออนุมัติ', () => {
    render(<WholesaleList {...listProps} initialApproval="pending" />);
    // Both kinds reach the same person, so both belong in the same list.
    expect(screen.getAllByText(/WS-CM-0003/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/WS-CM-0004/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/WS-CM-0001/)).toHaveLength(0);
  });

  it('บอกว่ากำลังกรองอยู่ และกดล้างได้', async () => {
    const user = userEvent.setup();
    render(<WholesaleList {...listProps} initialApproval="pending" />);
    const chip = screen.getByText(/กำลังกรอง: รอผู้บริหารอนุมัติ/);
    expect(chip).toBeInTheDocument();

    // A list that silently shows 2 of 4 because of something the previous
    // screen decided is a list the reader cannot trust.
    await user.click(chip);
    expect(screen.getAllByText(/WS-CM-0001/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/กำลังกรอง: รอผู้บริหารอนุมัติ/)).not.toBeInTheDocument();
  });

  it('ไม่ได้กดมาจากแดชบอร์ด ก็แสดงทั้งหมดเหมือนเดิม', () => {
    render(<WholesaleList {...listProps} />);
    for (const id of ['WS-CM-0001', 'WS-CM-0002', 'WS-CM-0003', 'WS-CM-0004']) {
      expect(screen.getAllByText(new RegExp(id)).length).toBeGreaterThan(0);
    }
  });
});

/**
 * จ่าหน้ากล่องส่งของ — A5 แนวนอน.
 *
 * Not one of the four documents: it is taped to a carton, carries no amounts,
 * and the only thing on it that has to be legible from a trolley is who it is
 * going to.
 */
describe('WholesaleDetail — จ่าหน้ากล่อง', () => {
  const shopInfo = { north: { companyName: '', address: '99 ถ.ทดสอบ', phone: '053-000-000' } };
  const shipOrder = {
    ...order,
    id: 'WS-NT-0201',
    shop: 'north',
    salesBy: 'โหน่ง',
    customerId: 7,
  } as unknown as WsOrder;
  const customers = [
    { id: 7, name: 'ร้านออโต้สไตล์', phone: '081-234-5678', address: '12/3 เชียงใหม่ 50100' },
  ];
  const reps = [{ id: 1, shop: 'north', name: 'โหน่ง', phone: '081-111-2222' }];
  const printed = () => document.querySelector('.print-area')!;

  it('ผู้รับคือลูกค้า ผู้ส่งคือร้านกับเซล และเป็นกระดาษคนละขนาด', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={shipOrder}
        canDo={() => true}
        customers={customers}
        salesPeople={reps}
        shopInfo={shopInfo}
        shops={[{ id: 'north', name: 'Finnix North' }]}
      />,
    );

    await user.click(screen.getByRole('button', { name: /จ่าหน้ากล่อง/ }));
    const sheet = printed();
    // Its own @page size — a label is the paper, not a page of a document.
    expect(sheet.className).toContain('ship-label');
    expect(sheet.textContent).toContain('ผู้ส่ง');
    expect(sheet.textContent).toContain('Finnix North');
    expect(sheet.textContent).toContain('โหน่ง โทร 081-111-2222');
    expect(sheet.textContent).toContain('ผู้รับ');
    expect(sheet.textContent).toContain('ร้านออโต้สไตล์');
    expect(sheet.textContent).toContain('12/3 เชียงใหม่ 50100');
    // Which carton belongs to which paperwork, at both ends.
    expect(sheet.textContent).toContain('WS-NT-0201');
    // No money on a box.
    expect(sheet.textContent).not.toContain('ยอดรวมสุทธิ');
  });

  it('ยังไม่ได้เลือกลูกค้า ก็พิมพ์จ่าหน้าไม่ได้', () => {
    render(
      <WholesaleDetail
        order={{ ...shipOrder, customerId: null } as unknown as WsOrder}
        canDo={() => true}
        customers={customers}
      />,
    );
    expect(screen.getByRole('button', { name: /จ่าหน้ากล่อง/ })).toBeDisabled();
    expect(screen.getByText(/ต้องเลือกลูกค้าก่อน/)).toBeInTheDocument();
  });
});

/**
 * ยอดขายเป็นของเซลล์ที่เลือก ไม่ใช่ของคนที่เปิด PO (migration 0057).
 *
 * A rep on the road has somebody in the office raise the PO. The form has to
 * credit the rep, make the person keying it choose one, and still show who
 * actually opened it.
 */
describe('WholesaleDetail — เซลล์เจ้าของยอดขาย', () => {
  const REPS = [
    { id: 1, shop: 'north', name: 'โหน่ง', phone: '089-431-2278' },
    { id: 2, shop: 'north', name: 'เคน', phone: '086-514-9903' },
  ];
  const northDraft = {
    ...order,
    id: 'WS-NEW-1234',
    shop: 'north',
    status: 'รอจัดส่ง',
    salesBy: '',
    items: [{ name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 1, listPrice: 1000, requestedPrice: 1000 }],
  } as unknown as WsOrder;

  it('will not save a new PO until the rep who owns the sale is chosen', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn(async () => {});
    render(
      <WholesaleDetail
        order={northDraft}
        isNew
        canDo={() => true}
        salesPeople={REPS}
        onSaveOrder={onSaveOrder}
      />,
    );
    await user.click(screen.getByRole('button', { name: /บันทึก PO/ }));
    expect(onSaveOrder).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/เลือกพนักงานขายเจ้าของยอดขาย/);
  });

  it('saves once a rep is chosen, whoever is keying it', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn(async () => {});
    render(
      <WholesaleDetail
        order={northDraft}
        isNew
        canDo={() => true}
        salesPeople={REPS}
        onSaveOrder={onSaveOrder}
      />,
    );
    await user.selectOptions(screen.getByLabelText('พนักงานขายของ PO นี้'), 'เคน');
    await user.click(screen.getByRole('button', { name: /บันทึก PO/ }));
    expect(onSaveOrder).toHaveBeenCalledWith(expect.objectContaining({ salesBy: 'เคน' }), true);
  });

  it('says the sale follows the rep, not the login', () => {
    render(<WholesaleDetail order={northDraft} isNew canDo={() => true} salesPeople={REPS} />);
    expect(screen.getByText(/นับเป็นของพนักงานขายที่เลือก ไม่ใช่คนที่เปิด PO/)).toBeInTheDocument();
  });

  it('shows who opened a saved PO, apart from whose sale it is', () => {
    render(
      <WholesaleDetail
        order={
          {
            ...northDraft,
            id: 'WS-NT-0009',
            salesBy: 'เคน',
            createdBy: 'u-office',
            createdAt: '2026-09-14T03:00:00Z',
          } as unknown as WsOrder
        }
        canDo={() => true}
        salesPeople={REPS}
        staffNames={{ 'u-office': 'แอดมินระบบ' }}
      />,
    );
    expect(screen.getByText(/เปิด PO โดย แอดมินระบบ/)).toBeInTheDocument();
    expect(screen.getByLabelText('พนักงานขายของ PO นี้')).toHaveValue('เคน');
  });

  it('lets an old PO saved without a rep be saved as it is', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn(async () => {});
    render(
      <WholesaleDetail
        order={{ ...northDraft, id: 'WS-NT-0003' } as unknown as WsOrder}
        canDo={() => true}
        salesPeople={REPS}
        onSaveOrder={onSaveOrder}
      />,
    );
    await user.click(screen.getByRole('button', { name: /บันทึก PO/ }));
    expect(onSaveOrder).toHaveBeenCalled();
  });
});

/**
 * วันที่เปิด PO (ร้านขอ 21 ก.ย. 2569) — today by default, changeable.
 */
describe('WholesaleDetail — วันที่เปิด PO', () => {
  const draft = {
    ...order,
    id: 'WS-NEW-1234',
    shop: 'cm',
    createdAt: undefined,
  } as unknown as WsOrder;
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

  it('starts a new PO on today', () => {
    render(<WholesaleDetail order={draft} isNew canDo={() => true} />);
    expect(screen.getByLabelText('วันที่เปิด PO')).toHaveValue(today());
  });

  it('shows a saved PO on the day it was opened', () => {
    render(
      <WholesaleDetail
        order={{ ...order, createdAt: '2026-09-10T03:30:00Z' } as unknown as WsOrder}
        canDo={() => true}
      />,
    );
    expect(screen.getByLabelText('วันที่เปิด PO')).toHaveValue('2026-09-10');
  });

  it('carries a changed day to the save', async () => {
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={{ ...order, createdAt: '2026-09-10T03:30:00Z' } as unknown as WsOrder}
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    fireEvent.change(screen.getByLabelText('วันที่เปิด PO'), { target: { value: '2026-09-08' } });
    await userEvent.setup().click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).toHaveBeenCalledWith(
      expect.objectContaining({ openedOn: '2026-09-08' }),
      false,
    );
  });
});

/**
 * บัญชีรับชำระบนใบแจ้งหนี้ (ร้านขอ 21 ก.ย. 2569) — "เพื่อให้ลูกค้ารู้ว่าจ่ายเงิน
 * ไปที่ไหน".
 */
describe('WholesaleDetail — บัญชีรับชำระ', () => {
  const ACCOUNTS = [
    { id: 11, shop: 'cm', name: 'กสิกร ออมทรัพย์', kind: 'bank', accountNo: '236-1-38053-6' },
    { id: 12, shop: 'cm', name: 'เงินสดย่อย', kind: 'petty', accountNo: '' },
    { id: 21, shop: 'lpg', name: 'SCB ลำปาง', kind: 'bank', accountNo: '999-9' },
  ];
  const cmOrder = { ...order, id: 'WS-CM-0130', shop: 'cm' } as unknown as WsOrder;
  const printed = () => document.querySelector('.print-area')!;

  it('offers only this branch’s accounts a customer can pay into', () => {
    render(<WholesaleDetail order={cmOrder} payAccounts={ACCOUNTS} canDo={() => true} />);
    const options = within(screen.getByLabelText('บัญชีรับชำระ'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual([
      'ใช้ช่องทางการชำระเงินของสาขา',
      'กสิกร ออมทรัพย์ · เลขที่บัญชี 236-1-38053-6',
    ]);
  });

  it('prints the chosen account on the ใบแจ้งหนี้', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={{ ...cmOrder, payToAccountId: 11 } as unknown as WsOrder}
        payAccounts={ACCOUNTS}
        canDo={() => true}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบแจ้งหนี้/ }));
    expect(printed().textContent).toContain('ชำระเงินเข้าบัญชี');
    expect(printed().textContent).toContain('236-1-38053-6');
  });

  it('keeps printing the branch channels when no account is chosen', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <WholesaleDetail
        order={cmOrder}
        payAccounts={ACCOUNTS}
        shopInfo={{
          cm: { companyName: '', address: '', phone: '', paymentChannels: ['โอน TTB 111-2'] },
        }}
        canDo={() => true}
      />,
    );
    await user.click(screen.getByRole('button', { name: /ใบแจ้งหนี้/ }));
    expect(printed().textContent).toContain('โอน TTB 111-2');
    expect(printed().textContent).not.toContain('ชำระเงินเข้าบัญชี');
  });

  it('saves the choice with the PO', async () => {
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={cmOrder}
        payAccounts={ACCOUNTS}
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('บัญชีรับชำระ'), '11');
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).toHaveBeenCalledWith(
      expect.objectContaining({ payToAccountId: 11 }),
      false,
    );
  });
});

/**
 * หมายเหตุ 2 แบบ (ร้านขอ 22 ก.ย. 2569) — one for the customer's paperwork, one
 * the customer must never see.
 */
describe('WholesaleDetail — หมายเหตุสำหรับลูกค้า / สำหรับร้าน', () => {
  const noted = {
    ...order,
    id: 'WS-CM-0140',
    customerNote: 'สินค้ารับประกัน 1 ปี',
    note: 'ลูกค้ารายนี้ชอบต่อราคา',
  } as unknown as WsOrder;
  const printed = () => document.querySelector('.print-area')?.textContent ?? '';

  it('offers both, each saying who reads it', () => {
    render(<WholesaleDetail order={noted} canDo={() => true} />);
    expect(screen.getByLabelText('หมายเหตุสำหรับลูกค้า')).toHaveValue('สินค้ารับประกัน 1 ปี');
    expect(screen.getByLabelText('หมายเหตุสำหรับร้าน')).toHaveValue('ลูกค้ารายนี้ชอบต่อราคา');
  });

  it('prints the customer’s note on every document, and never the shop’s', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<WholesaleDetail order={noted} canDo={() => true} />);
    for (const doc of [/ใบแจ้งหนี้/, /ใบส่งของ/]) {
      await user.click(screen.getByRole('button', { name: doc }));
      expect(printed()).toContain('สินค้ารับประกัน 1 ปี');
      expect(printed()).not.toContain('ลูกค้ารายนี้ชอบต่อราคา');
    }
  });

  it('saves both with the PO', async () => {
    const onSaveOrder = vi.fn();
    render(<WholesaleDetail order={order} canDo={() => true} onSaveOrder={onSaveOrder} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('หมายเหตุสำหรับลูกค้า'), 'ส่งภายใน 3 วัน');
    await user.type(screen.getByLabelText('หมายเหตุสำหรับร้าน'), 'โทรก่อนส่ง');
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customerNote: 'ส่งภายใน 3 วัน', note: 'โทรก่อนส่ง' }),
      false,
    );
  });
});

/**
 * วิธีชำระขายส่ง = แหล่งเงินของสาขา และเช็คเป็นช่องของตัวเอง (migration 0064).
 */
describe('WholesaleDetail — วิธีชำระจากแหล่งเงิน', () => {
  const ACCOUNTS = [
    { id: 1, shop: 'cm', name: 'เงินสดหน้าร้าน', kind: 'cash', accountNo: '' },
    { id: 2, shop: 'cm', name: 'กสิกร ออมทรัพย์', kind: 'bank', accountNo: '236-1' },
    { id: 4, shop: 'lpg', name: 'SCB ลำปาง', kind: 'bank', accountNo: '9' },
  ];
  const cmOrder = { ...order, id: 'WS-CM-0150', shop: 'cm' } as unknown as WsOrder;

  it('offers only this branch’s accounts for where the money lands', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={cmOrder} payAccounts={ACCOUNTS} canDo={() => true} />);
    await user.click(screen.getByRole('button', { name: /เพิ่มรายการรับเงิน/ }));
    const picker = screen.getByLabelText('เงินเข้าแหล่งเงิน');
    expect(picker).toHaveValue('เงินสดหน้าร้าน');
    expect(
      within(picker)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['เลือกแหล่งเงินที่เงินเข้า...', 'เงินสดหน้าร้าน', 'กสิกร ออมทรัพย์']);
  });

  it('asks for the cheque details when the box is ticked, and saves the tick', async () => {
    const onSaveOrder = vi.fn();
    const user = userEvent.setup();
    render(
      <WholesaleDetail
        order={cmOrder}
        payAccounts={ACCOUNTS}
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    await user.click(screen.getByRole('button', { name: /เพิ่มรายการรับเงิน/ }));
    expect(screen.queryByLabelText('เลขที่เช็ค')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'ชำระด้วยเช็ค' }));
    expect(screen.getByLabelText('เลขที่เช็ค')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        payments: [expect.objectContaining({ isCheque: true, method: 'เงินสดหน้าร้าน' })],
      }),
      false,
    );
  });

  it('still reads a cheque saved before the tick box existed as a cheque', () => {
    render(
      <WholesaleDetail
        order={
          {
            ...cmOrder,
            payments: [
              {
                amount: 5000,
                method: 'เช็คธนาคารกสิกร',
                date: '2026-09-01',
                uid: 'pOLD',
                status: 'แจ้งแล้ว',
                attachments: [],
              },
            ],
          } as unknown as WsOrder
        }
        payAccounts={ACCOUNTS}
        canDo={() => true}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'ชำระด้วยเช็ค' })).toBeChecked();
    expect(screen.getByLabelText('เงินเข้าแหล่งเงิน')).toHaveValue('เช็คธนาคารกสิกร');
  });
});

/**
 * แบ่งชำระเป็นงวด (migration 0078).
 *
 * มัดจำ 30% วันเปิด PO ที่เหลืออีก 30 วัน — ระบบเดิมเก็บกำหนดชำระได้วันเดียว
 * ต่อใบ จึงพูดไม่ได้ว่างวดไหนค้าง และใบแจ้งหนี้ก็ไม่มีตารางให้ลูกค้ายึด
 */
describe('WholesaleDetail — งวดชำระ', () => {
  const withSchedule = {
    ...order,
    items: [
      { name: 'ฟิล์ม 3M CRM (ม้วน)', qty: 10, listPrice: 1000, requestedPrice: 1000, uid: 'u1' },
    ],
    returns: [],
    adjustments: [],
    payments: [],
    dueAt: '2026-10-01',
    installments: [
      { uid: 'i1', seq: 1, dueAt: '2026-09-01', amount: 3000, note: 'มัดจำ' },
      { uid: 'i2', seq: 2, dueAt: '2026-10-01', amount: 7000, note: '' },
    ],
  } as unknown as WsOrder;

  it('PO ที่ไม่ได้แบ่งงวด บอกว่าใช้กำหนดชำระทั้งใบ', () => {
    render(<WholesaleDetail order={order} canDo={() => true} />);
    expect(screen.getByText(/ไม่ได้แบ่งงวด/)).toBeInTheDocument();
  });

  it('เพิ่มงวดแล้วบันทึก ตารางงวดไปกับ payload', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={
          {
            ...order,
            items: [{ name: 'ฟิล์ม', qty: 10, listPrice: 1000, requestedPrice: 1000, uid: 'u1' }],
            payments: [],
          } as unknown as WsOrder
        }
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    await user.click(screen.getByRole('button', { name: /เพิ่มงวดชำระ/ }));
    const amount = screen.getByLabelText('จำนวนเงินงวดที่ 1');
    await user.clear(amount);
    await user.type(amount, '3000');
    await user.click(screen.getByRole('button', { name: /^บันทึก PO/ }));

    const sent = onSaveOrder.mock.calls[0][0] as WsOrder;
    expect(sent.installments).toHaveLength(1);
    expect(sent.installments![0]).toMatchObject({ amount: '3000' });
    // งวดแรกตั้งต้นที่ยอดทั้งใบ แล้วค่อยแก้ลง — ไม่ใช่ศูนย์ให้พิมพ์เองทุกครั้ง
    expect(sent.installments![0].uid).toBeTruthy();
  });

  it('บอกว่าแต่ละงวดเก็บไปแล้วเท่าไหร่ ยังค้างเท่าไหร่', () => {
    render(
      <WholesaleDetail
        order={
          {
            ...withSchedule,
            payments: [
              {
                amount: 3000,
                method: 'เงินสด',
                date: '2026-09-01',
                uid: 'p1',
                status: 'รับเงินแล้ว',
                installmentUid: 'i1',
                attachments: [],
              },
            ],
          } as unknown as WsOrder
        }
        canDo={() => true}
      />,
    );
    expect(screen.getByText(/รับครบแล้ว/)).toBeInTheDocument();
    expect(screen.getByText(/ค้าง 7,000/)).toBeInTheDocument();
  });

  it('เตือนเมื่อรวมทุกงวดไม่เท่ายอดสุทธิ แต่ยังบันทึกได้', async () => {
    // ไม่ใช่ด่าน: การปรับราคาหลังส่งของทำให้ยอดขยับได้เสมอ
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={
          {
            ...withSchedule,
            installments: [{ uid: 'i1', seq: 1, dueAt: '2026-09-01', amount: 3000 }],
          } as unknown as WsOrder
        }
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    expect(screen.getByText(/ไม่เท่ายอดสุทธิ/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^บันทึก PO/ }));
    expect(onSaveOrder).toHaveBeenCalled();
  });

  it('รายการรับเงินเลือกงวดได้ เมื่อ PO แบ่งงวดไว้', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={
          {
            ...withSchedule,
            payments: [
              {
                amount: 3000,
                method: 'เงินสด',
                date: '2026-09-01',
                uid: 'p1',
                status: 'แจ้งแล้ว',
                attachments: [],
              },
            ],
          } as unknown as WsOrder
        }
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    const picker = screen.getByLabelText('ตัดเข้างวด รายการรับเงินที่ 1');
    await user.selectOptions(picker, 'i2');
    await user.click(screen.getByRole('button', { name: /^บันทึก PO/ }));
    expect((onSaveOrder.mock.calls[0][0] as WsOrder).payments[0].installmentUid).toBe('i2');
  });

  it('ลบงวดแล้ว การรับเงินที่จิ้มงวดนั้นไว้ ไม่ค้างชี้ไปที่งวดที่ไม่มี', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={
          {
            ...withSchedule,
            payments: [
              {
                amount: 3000,
                method: 'เงินสด',
                date: '2026-09-01',
                uid: 'p1',
                status: 'รับเงินแล้ว',
                installmentUid: 'i1',
                attachments: [],
              },
            ],
          } as unknown as WsOrder
        }
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'ลบงวดที่ 1' }));
    await user.click(screen.getByRole('button', { name: /^บันทึก PO/ }));
    const sent = onSaveOrder.mock.calls[0][0] as WsOrder;
    expect(sent.installments).toHaveLength(1);
    expect(sent.payments[0].installmentUid).toBe('');
  });
});

/**
 * ของที่คืน เลือกบรรทัดได้ ไม่ใช่แค่ชื่อ (migration 0080).
 *
 * PO ใบเดียวมีสินค้าชื่อเดียวกันสองบรรทัดคนละราคาได้ — ขายล็อตเก่า 900 ล็อตใหม่
 * 700 การคืนที่อ้างด้วยชื่ออย่างเดียวจะคืนเงินผิดราคาเสมอ
 */
describe('WholesaleDetail — บรรทัดที่ของถูกคืนกลับมา', () => {
  const sameName = {
    ...order,
    items: [
      { name: 'ฟิล์มใส', qty: 5, listPrice: 900, requestedPrice: 900, uid: 'a' },
      { name: 'ฟิล์มใส', qty: 5, listPrice: 900, requestedPrice: 700, uid: 'b' },
    ],
    returns: [],
    payments: [],
  } as unknown as WsOrder;

  it('ชื่อซ้ำกัน ตัวเลือกบอกราคาให้แยกออก', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={sameName} canDo={() => true} />);
    await user.click(screen.getByRole('button', { name: /บันทึกการคืนสินค้า/ }));
    const picker = screen.getByLabelText('สินค้าที่รับคืน');
    const labels = Array.from(picker.querySelectorAll('option')).map((o) => o.textContent ?? '');
    expect(labels.some((l) => l.includes('900'))).toBe(true);
    expect(labels.some((l) => l.includes('700'))).toBe(true);
  });

  it('เลือกบรรทัดที่สอง แล้วบันทึก ตัวเลขผูกไปกับบรรทัดนั้น', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(<WholesaleDetail order={sameName} canDo={() => true} onSaveOrder={onSaveOrder} />);
    await user.click(screen.getByRole('button', { name: /บันทึกการคืนสินค้า/ }));
    await user.selectOptions(screen.getByLabelText('สินค้าที่รับคืน'), 'u:b');
    await user.click(screen.getByRole('button', { name: /^บันทึก PO/ }));

    const sent = onSaveOrder.mock.calls[0][0] as WsOrder;
    expect(sent.returns[0]).toMatchObject({ item: 'ฟิล์มใส', itemUid: 'b' });
  });

  it('รายการคืนที่เคยบันทึกไว้ เปิดมาแล้วยังชี้บรรทัดเดิม', () => {
    render(
      <WholesaleDetail
        order={
          {
            ...sameName,
            returns: [
              { item: 'ฟิล์มใส', itemUid: 'b', qty: 2, reason: '', date: '2026-09-10', uid: 'r1' },
            ],
          } as unknown as WsOrder
        }
        canDo={() => true}
      />,
    );
    expect(screen.getByLabelText('สินค้าที่รับคืน')).toHaveValue('u:b');
  });
});

/**
 * ช่อง "ปรับราคา" รับยอดใหม่ที่จะเรียกเก็บ ไม่ใช่ส่วนต่าง (ร้านขอ 8 ธ.ค. 2569).
 *
 * ร้านเปิดใบเดิมแล้วจำไม่ได้ว่าช่องนี้คือราคาหลังปรับ หรือจำนวนที่จะปรับ แล้วบอกว่า
 * "การใส่ยอดส่วนต่างยุ่งยากเกินไป" — ยอดที่ตกลงกับลูกค้าคือยอดใหม่ ส่วนส่วนต่าง
 * เป็นเลขที่ต้องคิดเอาเองทุกครั้ง ระบบคิดแทนได้ก็ควรคิด
 *
 * ฐานข้อมูลยังเก็บเป็นส่วนต่างเหมือนเดิม เพราะการอนุมัติ รายงานรายได้ และรายงาน
 * รายเดือน อ่านตัวเลขนี้เป็นยอดที่หักออกมาตั้งแต่ 0050 — เทสต์ชุดนี้จึงตรึงทั้ง
 * สิ่งที่คนเห็น (ยอดใหม่) และสิ่งที่ถูกส่งไปเก็บ (ส่วนต่าง) ว่าตรงกัน
 */
describe('WholesaleDetail — ปรับราคาด้วยยอดใหม่', () => {
  const build = (over: Partial<WsOrder>) => ({ ...order, ...over }) as unknown as WsOrder;
  // order = 10 x 1,000 = 10,000
  const adj = (amount: number, over: Record<string, unknown> = {}) =>
    build({
      adjustments: [
        { amount, reason: 'ลูกค้าต่อรอง', date: todayValue(), status: 'อนุมัติแล้ว', ...over },
      ],
    } as Partial<WsOrder>);
  const amountBox = () => screen.getByLabelText('ยอดใหม่ที่จะเรียกเก็บ รายการที่ 1');

  it('บอกให้ใส่ยอดใหม่ และบอกว่าเหตุผลเป็นของบังคับ', () => {
    render(<WholesaleDetail order={order} canDo={() => true} />);
    expect(
      screen.getByText(/ใส่ยอดใหม่ที่จะเรียกเก็บ — ระบบคิดส่วนต่างให้เอง/),
    ).toBeInTheDocument();
    expect(screen.getByText(/ต้องใส่เหตุผลทุกรายการ/)).toBeInTheDocument();
  });

  it('รายการที่บันทึกไว้แล้ว ช่องแสดงยอดใหม่ ไม่ใช่ส่วนต่างที่เก็บไว้', () => {
    // เก็บไว้เป็นส่วนต่าง 500 — คนต้องเห็น 9,500 ซึ่งเป็นยอดที่ตกลงกับลูกค้า
    render(<WholesaleDetail order={adj(500)} canDo={() => true} />);
    expect(amountBox()).toHaveValue(9500);
  });

  it('ยอดที่เก็บเพิ่ม เก็บเป็นส่วนต่างติดลบ แต่ช่องยังแสดงยอดใหม่ตามปกติ', () => {
    render(<WholesaleDetail order={adj(-500)} canDo={() => true} />);
    expect(amountBox()).toHaveValue(10500);
  });

  it('พิมพ์ยอดใหม่ลงไป สิ่งที่ถูกส่งไปเก็บคือส่วนต่าง', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(<WholesaleDetail order={adj(0)} canDo={() => true} onSaveOrder={onSaveOrder} />);

    await user.clear(amountBox());
    await user.type(amountBox(), '9500');
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));

    expect((onSaveOrder.mock.calls[0][0] as WsOrder).adjustments[0].amount).toBe(500);
  });

  it('อธิบายผลเป็นคำ พร้อมยอดเดิมที่เทียบมา', () => {
    render(<WholesaleDetail order={adj(500)} canDo={() => true} />);
    expect(screen.getByText(/จากยอดเดิม 10,000\.00 — เก็บน้อยลง 500\.00 บาท/)).toBeInTheDocument();
  });

  it('เก็บเพิ่ม ก็บอกเป็นคำว่าเก็บเพิ่ม ไม่ปล่อยให้อ่านเครื่องหมายเอง', () => {
    render(<WholesaleDetail order={adj(-500)} canDo={() => true} />);
    expect(screen.getByText(/เก็บเพิ่มขึ้น 500\.00 บาท/)).toBeInTheDocument();
  });

  it('แถวที่ยังรออนุมัติ บอกด้วยว่ายอดจะขยับเมื่ออนุมัติแล้ว', () => {
    render(<WholesaleDetail order={adj(500, { status: 'รออนุมัติ' })} canDo={() => true} />);
    expect(screen.getByText(/เก็บน้อยลง 500\.00 บาท \(เมื่ออนุมัติแล้ว\)/)).toBeInTheDocument();
  });

  it('ยอดขยับแต่ไม่มีเหตุผล บันทึก PO ไม่ได้', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={adj(500, { reason: '' })}
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );

    expect(
      screen.getByText(/ใส่เหตุผลด้วย — บันทึก PO ไม่ได้จนกว่าจะมีเหตุผล/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).not.toHaveBeenCalled();
    expect(
      screen.getByText(/ใส่เหตุผลของการปรับราคาให้ครบทุกรายการก่อนบันทึก/),
    ).toBeInTheDocument();
  });

  it('ใส่เหตุผลแล้ว บันทึกได้', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={adj(500, { reason: '' })}
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );

    await user.type(
      screen.getByLabelText('เหตุผลที่ปรับราคา รายการที่ 1'),
      'ลูกค้าต่อรองหลังส่งของ',
    );
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).toHaveBeenCalledTimes(1);
  });

  it('แถวเปล่าที่ยอดไม่ขยับ ไม่บังคับเหตุผล — ยังไม่ได้กรอก ไม่ใช่ไม่มีเหตุผล', async () => {
    const user = userEvent.setup();
    const onSaveOrder = vi.fn();
    render(
      <WholesaleDetail
        order={adj(0, { reason: '' })}
        canDo={() => true}
        onSaveOrder={onSaveOrder}
      />,
    );

    expect(screen.queryByText(/ใส่เหตุผลด้วย/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaveOrder).toHaveBeenCalledTimes(1);
  });
});

/**
 * บันทึกแล้วอยู่หน้าเดิม (ร้านขอ 8 ธ.ค. 2569).
 *
 * _"ให้หลังจากกดบันทึก หรือมีการปรับแก้ไขแล้ว ให้ค้างอยู่หน้าเดิม ป้องกันการ
 * เด้งกลับหน้าอื่นแล้วหางานเดิมไม่เจอ"_ — `saveOrder` เคยจบด้วย redirect กลับ
 * หน้ารายการ จะทำงานกับ PO ใบเดิมต่อก็ต้องไปหามันใหม่ทุกครั้งที่บันทึก
 *
 * ใบงานเลิกทำแบบนี้ไปตั้งแต่ก่อนหน้า ขายส่งเป็นที่สุดท้ายที่ยังเหลืออยู่
 */
describe('WholesaleDetail — บันทึกแล้วอยู่หน้าเดิม', () => {
  it('บันทึกสำเร็จ ขึ้นข้อความพร้อมเลขที่ใบ', async () => {
    const user = userEvent.setup();
    render(
      <WholesaleDetail
        order={order}
        canDo={() => true}
        onSaveOrder={async () => ({ ok: true, id: 'WS-CM-0091' })}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(await screen.findByRole('status')).toHaveTextContent('บันทึก PO แล้ว · WS-CM-0091');
  });

  it('PO ใบใหม่ บอกหน้าเพจให้เปลี่ยน URL ไปที่เลขที่จริง', async () => {
    // ไม่เปลี่ยน URL กดบันทึกอีกครั้งจะได้ใบที่สอง
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <WholesaleDetail
        order={order}
        isNew
        canDo={() => true}
        onSaveOrder={async () => ({ ok: true, id: 'WS-CM-0100' })}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaved).toHaveBeenCalledWith('WS-CM-0100', true);
  });

  it('ใบเดิม ก็บอกหน้าเพจเหมือนกัน เพื่อให้โหลดข้อมูลฝั่งเซิร์ฟเวอร์ใหม่', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <WholesaleDetail
        order={order}
        canDo={() => true}
        onSaveOrder={async () => ({ ok: true, id: 'WS-CM-0091' })}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(onSaved).toHaveBeenCalledWith('WS-CM-0091', false);
  });

  it('แอ็กชันที่ไม่คืนอะไรมา ก็ยังบันทึกได้ และยังขึ้นข้อความ', async () => {
    const user = userEvent.setup();
    render(<WholesaleDetail order={order} canDo={() => true} onSaveOrder={async () => {}} />);

    await user.click(screen.getByRole('button', { name: 'บันทึก PO' }));
    expect(await screen.findByRole('status')).toHaveTextContent('บันทึก PO แล้ว · WS-CM-0091');
  });
});
