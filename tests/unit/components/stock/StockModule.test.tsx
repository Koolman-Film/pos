import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// StockModule refreshes the server list after a write; there is no app-router
// context under jsdom. Test-environment concern only.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  // ตัวกรองของประวัติสต็อกอ่าน/เขียน URL — สองตัวนี้จึงต้องมี ไม่งั้นทั้งโมดูลพัง
  usePathname: () => '/stock',
  useSearchParams: () => new URLSearchParams(''),
}));

import { StockModule, type StockItem } from '@/components/stock/StockModule';

const stock: StockItem[] = [
  {
    id: 1,
    sku: 'SKU-FLM-3M60',
    name: 'ฟิล์ม 3M CRM 60%',
    category: 'ฟิล์มกรองแสง',
    shop: 'cm',
    qty: 15,
    min: 10,
    cost: 850,
    sellPrice: 1700,
  },
];

describe('StockModule', () => {
  it('hides cost/sellPrice when seeStockPrices is false', () => {
    render(<StockModule stock={stock} canDo={() => true} canSeeStockPrices={false} />);
    expect(screen.queryByText('850.00')).not.toBeInTheDocument();
  });

  it('shows cost/sellPrice when seeStockPrices is true', () => {
    render(<StockModule stock={stock} canDo={() => true} canSeeStockPrices={true} />);
    expect(screen.getByText(/850\.00/)).toBeInTheDocument();
  });

  it('hides the total-stock-value card when prices are not visible', () => {
    render(<StockModule stock={stock} canDo={() => true} canSeeStockPrices={false} />);
    expect(screen.queryByText('มูลค่าสต็อกรวม')).not.toBeInTheDocument();
  });

  it('uses a strict qty < min for low stock, matching the prototype (C11)', () => {
    // qty === min is NOT low (boundary excluded); qty < min IS low. The
    // prototype is the source of truth over the plan's "<=" wording.
    const atMin: StockItem[] = [{ ...stock[0], qty: 10, min: 10 }];
    const { rerender } = render(
      <StockModule stock={atMin} canDo={() => true} canSeeStockPrices={false} />,
    );
    let card = screen.getByText('ใกล้หมด').closest('div');
    expect(card?.textContent).toContain('0'); // at min → not low

    const belowMin: StockItem[] = [{ ...stock[0], qty: 9, min: 10 }];
    rerender(<StockModule stock={belowMin} canDo={() => true} canSeeStockPrices={false} />);
    card = screen.getByText('ใกล้หมด').closest('div');
    expect(card?.textContent).toContain('1'); // below min → low
  });

  it('renders the withdrawal status pill with its Thai label (C1 keyed colour map)', () => {
    render(
      <StockModule
        stock={stock}
        withdrawals={[
          {
            id: 5,
            item: 'ฟิล์ม 3M CRM 60%',
            shop: 'cm',
            qty: 2,
            type: 'สินค้าตัวอย่าง',
            by: 'คุณเอ',
            date: '1 ก.ค. 2569',
            status: 'รออนุมัติ',
          },
        ]}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canDo={() => true}
        canSeeStockPrices={false}
      />,
    );
    // The pill renders the status label; a keyed map (not a flat object) is what
    // colours it — a flat object would grey it out but still show the text.
    expect(screen.getByText('รออนุมัติ')).toBeInTheDocument();
  });
});

// --- The capability gate. This module 500'd the whole /stock route once because a
// --- Server Component handed it `canDo` as a closure, so both shapes are pinned.

const CAP_KEYS = [
  'stock.addProduct',
  'stock.adjustStock',
  'stock.withdraw',
  'stock.editDelete',
  'stock.export',
] as const;

const allCaps = (value: boolean) =>
  Object.fromEntries(CAP_KEYS.map((k) => [k, value])) as Record<string, boolean>;

describe('StockModule capability gate', () => {
  it('accepts a serialisable caps map, which is what a Server Component must pass', () => {
    render(<StockModule stock={stock} caps={allCaps(true)} canSeeStockPrices={false} />);
    expect(screen.getByRole('button', { name: /เพิ่มสินค้า/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ปรับสต็อก/ })).toBeInTheDocument();
  });

  it('hides every gated control when the caps map denies them', () => {
    render(<StockModule stock={stock} caps={allCaps(false)} canSeeStockPrices={false} />);
    expect(screen.queryByRole('button', { name: /เพิ่มสินค้า/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ปรับสต็อก/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /เบิกใช้ภายใน/ })).not.toBeInTheDocument();
  });

  it('denies everything when neither canDo nor caps is supplied', () => {
    // Fail closed: a wiring mistake must hide controls, never expose them.
    render(<StockModule stock={stock} canSeeStockPrices={false} />);
    expect(screen.queryByRole('button', { name: /เพิ่มสินค้า/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /เบิกใช้ภายใน/ })).not.toBeInTheDocument();
  });

  it('gates edit and delete per row independently of the other capabilities', () => {
    const { rerender } = render(
      <StockModule
        stock={stock}
        caps={{ ...allCaps(false), 'stock.editDelete': true }}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canSeeStockPrices={false}
      />,
    );
    expect(screen.getByRole('button', { name: 'แก้ไขสินค้า SKU-FLM-3M60' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบสินค้า SKU-FLM-3M60' })).toBeInTheDocument();

    rerender(
      <StockModule
        stock={stock}
        caps={allCaps(false)}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canSeeStockPrices={false}
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'แก้ไขสินค้า SKU-FLM-3M60' }),
    ).not.toBeInTheDocument();
  });

  it('gates the Excel export separately from the rest', () => {
    const { rerender } = render(
      <StockModule
        stock={stock}
        caps={{ ...allCaps(false), 'stock.export': true }}
        canSeeStockPrices={false}
      />,
    );
    expect(screen.getByRole('button', { name: /Excel/ })).toBeInTheDocument();

    rerender(<StockModule stock={stock} caps={allCaps(false)} canSeeStockPrices={false} />);
    expect(screen.queryByRole('button', { name: /Excel/ })).not.toBeInTheDocument();
  });
});

describe('StockModule totals and grouping', () => {
  const twoShops: StockItem[] = [
    { ...stock[0], id: 1, sku: 'A', shop: 'cm', qty: 10, cost: 100, sellPrice: 200 },
    {
      ...stock[0],
      id: 2,
      sku: 'B',
      shop: 'lp',
      qty: 5,
      cost: 100,
      sellPrice: 200,
      category: 'เครื่องเสียง',
    },
  ];

  it('counts every row the user can access, across shops', () => {
    render(
      <StockModule
        stock={twoShops}
        caps={allCaps(true)}
        accessibleShops={[
          { id: 'cm', name: 'เชียงใหม่' },
          { id: 'lp', name: 'ลำพูน' },
        ]}
        canSeeStockPrices={false}
      />,
    );
    const card = screen.getByText('รายการทั้งหมด').closest('div');
    expect(card?.textContent).toContain('2');
  });

  it('groups rows under their product category heading', () => {
    render(
      <StockModule
        stock={twoShops}
        caps={allCaps(true)}
        accessibleShops={[
          { id: 'cm', name: 'เชียงใหม่' },
          { id: 'lp', name: 'ลำพูน' },
        ]}
        canSeeStockPrices={false}
      />,
    );
    // The bare category name also appears in the filter <select>, so match the
    // "name (count)" group-heading form specifically.
    expect(screen.getByText('ฟิล์มกรองแสง (1)')).toBeInTheDocument();
    expect(screen.getByText('เครื่องเสียง (1)')).toBeInTheDocument();
  });

  it('renders an empty module without crashing when there is no stock at all', () => {
    render(<StockModule stock={[]} caps={allCaps(true)} canSeeStockPrices={false} />);
    expect(screen.getByText('สต็อกสินค้า')).toBeInTheDocument();
  });
});

/**
 * "ชนิดสินค้าเป็น จอ แต่ในรายละเอียดไม่มี" from the trial run. Two separate
 * defects met here: the หมวดหมู่ picker offered only the managed list, and its
 * `setOptions` was a bare setState that never reached the database — so a
 * category added in this module was gone on the next load, and a category that
 * arrived by bulk import was never in the list to begin with.
 */
describe('StockModule — ชนิดสินค้า that is not in the managed list', () => {
  const offList: StockItem[] = [
    { ...stock[0], id: 9, sku: 'SCREEN-009', name: 'จอแอนดรอยด์ AF8', category: 'จอ' },
  ];
  const categories = ['ฟิล์มกรองแสง', 'ฟิล์มกันรอย'];

  it('offers a category that products use but the list has not got', async () => {
    const user = userEvent.setup();
    render(
      <StockModule
        stock={offList}
        canDo={() => true}
        canSeeStockPrices={false}
        productCategories={categories}
      />,
    );
    await user.click(screen.getByLabelText('แก้ไขสินค้า SCREEN-009'));

    // The edit form's picker, not the page's category FILTER. It reads จอ even
    // though the managed list has not got it — a typed picker shows the saved
    // value, where the old <select> fell back to its first entry.
    expect(screen.getByRole('combobox', { name: 'เลือก...' })).toHaveValue('จอ');
  });

  it('persists a new category instead of only holding it in state', async () => {
    const user = userEvent.setup();
    const updateOptionList = vi.fn(async () => ({ ok: true }));
    render(
      <StockModule
        stock={offList}
        canDo={() => true}
        canSeeStockPrices={false}
        productCategories={categories}
        actions={{ updateOptionList }}
      />,
    );
    await user.click(screen.getByLabelText('แก้ไขสินค้า SCREEN-009'));

    await user.click(screen.getByRole('combobox', { name: 'เลือก...' }));
    await user.click(screen.getByRole('option', { name: '+ เพิ่มตัวเลือกใหม่...' }));
    await user.type(screen.getByPlaceholderText('พิมพ์ตัวเลือกใหม่...'), 'กล้องติดรถยนต์');
    await user.click(screen.getByRole('button', { name: 'เพิ่ม' }));

    expect(updateOptionList).toHaveBeenCalledWith(
      'product_categories',
      // The write also reconciles the list with what stock already uses, which
      // is how "จอ" stops being orphaned.
      expect.arrayContaining([...categories, 'จอ', 'กล้องติดรถยนต์']),
    );
  });
});

/**
 * แผนประกัน is a price list, and the list on screen has to be the one in the
 * database. The first version kept it in local state and invented an id for a
 * row it had just added — a shop that edited or deleted that row before
 * reloading would have hit a different plan, or none.
 */
describe('StockModule — ตั้งราคาประกัน', () => {
  const plans = [
    {
      id: 41,
      shop: null,
      name: 'ประกันฟิล์มกันรอย 1 ปี',
      price: 3000,
      bigPieces: 2,
      smallPieces: 20,
      months: 12,
      terms: '',
      active: true,
    },
  ];

  it('edits and deletes by the id the database gave the row', async () => {
    const user = userEvent.setup();
    const saveInsurancePlan = vi.fn(async () => {});
    const deleteInsurancePlan = vi.fn(async () => {});
    render(
      <StockModule
        stock={stock}
        canDo={() => true}
        canSeeStockPrices={false}
        insurancePlans={plans}
        actions={{ saveInsurancePlan, deleteInsurancePlan }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ตั้งราคาประกัน/ }));
    await user.click(screen.getByLabelText('แก้ไขแผนประกัน ประกันฟิล์มกันรอย 1 ปี'));
    await user.clear(screen.getByLabelText('ราคาแผนประกัน'));
    await user.type(screen.getByLabelText('ราคาแผนประกัน'), '3500');
    await user.click(screen.getByRole('button', { name: 'บันทึกแผน' }));

    expect(saveInsurancePlan).toHaveBeenCalledWith(
      expect.objectContaining({ id: 41, price: 3500 }),
    );

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByLabelText('ลบแผนประกัน ประกันฟิล์มกันรอย 1 ปี'));
    expect(deleteInsurancePlan).toHaveBeenCalledWith(41);
  });

  it('sends a brand-new plan without an id, so the database issues one', async () => {
    const user = userEvent.setup();
    // Typed through its argument so `mock.calls[0][0]` is the payload, not `never`.
    const saveInsurancePlan = vi.fn(async (input: { id?: number; name: string }) => {
      void input;
    });
    render(
      <StockModule
        stock={stock}
        canDo={() => true}
        canSeeStockPrices={false}
        insurancePlans={[]}
        actions={{ saveInsurancePlan }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ตั้งราคาประกัน/ }));
    await user.click(screen.getByRole('button', { name: /เพิ่มแผนประกัน/ }));
    await user.type(screen.getByLabelText('ชื่อแผนประกัน'), 'ประกัน 6 เดือน');
    await user.click(screen.getByRole('button', { name: 'บันทึกแผน' }));

    const sent = saveInsurancePlan.mock.calls[0][0];
    expect(sent.id).toBeUndefined();
    expect(sent.name).toBe('ประกัน 6 เดือน');
  });
});

/**
 * "รออนุมัติ" was a pill and nothing else — no button in the app could ever
 * change it, so every withdrawal sat pending for good. The goods leave the shelf
 * when the withdrawal is recorded, so approving moves nothing; REJECTING is the
 * one that has to put the stock back.
 */
describe('StockModule — อนุมัติใบเบิก', () => {
  const pending = [
    {
      id: 5,
      item: 'ฟิล์ม 3M CRM 60%',
      shop: 'cm',
      qty: 2,
      type: 'สินค้าตัวอย่าง',
      by: 'คุณเอ',
      date: '1 ก.ค. 2569',
      status: 'รออนุมัติ',
    },
  ];

  function renderWithdrawals(over: Record<string, unknown> = {}) {
    const decideWithdrawal = vi.fn(async () => {});
    render(
      <StockModule
        stock={stock}
        withdrawals={pending}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canDo={() => true}
        canSeeStockPrices={false}
        actions={{ decideWithdrawal }}
        {...over}
      />,
    );
    return { decideWithdrawal };
  }

  it('offers a decision on a pending withdrawal', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { decideWithdrawal } = renderWithdrawals();

    await user.click(screen.getByLabelText('อนุมัติใบเบิก ฟิล์ม 3M CRM 60%'));
    expect(decideWithdrawal).toHaveBeenCalledWith({ id: 5, approve: true });
  });

  it('sends the rejection, which is what returns the stock', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { decideWithdrawal } = renderWithdrawals();

    await user.click(screen.getByLabelText('ไม่อนุมัติใบเบิก ฟิล์ม 3M CRM 60%'));
    expect(decideWithdrawal).toHaveBeenCalledWith({ id: 5, approve: false });
  });

  it('keeps the decision away from someone who may only request', () => {
    // A หัวหน้าช่าง can take stock; signing off their own request is a different
    // permission (migration 0026).
    renderWithdrawals({ canDo: (k: string) => k !== 'stock.approveWithdraw' });
    expect(screen.queryByLabelText(/^อนุมัติใบเบิก/)).not.toBeInTheDocument();
  });

  it('offers nothing on a withdrawal already decided', () => {
    renderWithdrawals({ withdrawals: [{ ...pending[0], status: 'อนุมัติแล้ว' }] });
    expect(screen.queryByLabelText(/^อนุมัติใบเบิก/)).not.toBeInTheDocument();
  });
});

/**
 * เหตุผลการเบิก (0093).
 *
 * ฟอร์มมีช่อง "เหตุผล" มาตั้งแต่ต้น พนักงานกรอกมาตลอด แต่ไม่มีคอลัมน์รองรับ
 * และ action ก็ไม่เคยส่งค่านี้ไปไหน — ประวัติจึงบอกได้แค่ว่าใครเบิกอะไรไป
 * ซึ่งเป็นสาเหตุที่ร้านต้องเดินไปถามคนเบิกทุกครั้ง (ร้านแจ้ง 1 ธ.ค. 2569)
 */
describe('StockModule — เหตุผลและใบงานของใบเบิก (0093)', () => {
  const base = {
    id: 9,
    item: 'ฟิล์ม 3M CRM 60%',
    shop: 'cm',
    qty: 2,
    type: 'สินค้าตัวอย่าง',
    by: 'คุณเอ',
    date: '1 ธ.ค. 2569',
    status: 'อนุมัติแล้ว',
  };

  function renderHistory(over: Record<string, unknown> = {}) {
    render(
      <StockModule
        stock={stock}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canDo={() => true}
        canSeeStockPrices={false}
        {...over}
      />,
    );
  }

  it('shows the reason in the history instead of dropping it', () => {
    renderHistory({ withdrawals: [{ ...base, reason: 'ติดฟิล์มกระจกหน้าร้าน' }] });
    expect(screen.getByText('ติดฟิล์มกระจกหน้าร้าน')).toBeInTheDocument();
  });

  it('links a withdrawal to the ticket it was taken for', () => {
    renderHistory({ withdrawals: [{ ...base, reason: 'งานลูกค้า', ticketId: 'CM-0042' }] });
    const link = screen.getByRole('link', { name: 'CM-0042' });
    expect(link).toHaveAttribute('href', '/tickets/CM-0042');
  });

  it('says nothing extra when the withdrawal has neither', () => {
    // การเบิกใช้ในร้านไม่ได้ผูกกับใบงานไหน และเป็นการเบิกส่วนใหญ่ — แถวต้อง
    // หน้าตาเหมือนก่อน 0093 ทุกประการ ไม่ใช่โชว์ช่องว่างหรือขีด
    renderHistory({ withdrawals: [base] });
    expect(screen.queryByRole('link', { name: /^CM-/ })).not.toBeInTheDocument();
  });

  it('sends the reason and the ticket with the withdrawal', async () => {
    const user = userEvent.setup();
    const withdraw = vi.fn(async () => {});
    renderHistory({
      actions: { withdraw },
      openTickets: [{ id: 'CM-0042', customer: 'คุณบี', plate: 'กก 1234' }],
    });

    await user.click(screen.getByRole('button', { name: /เบิกใช้ภายใน/ }));
    await user.type(screen.getByLabelText('เหตุผลที่เบิก'), 'ตัวอย่างให้ลูกค้าดู');
    await user.click(screen.getByRole('button', { name: /^บันทึกการเบิก/ }));

    expect(withdraw).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'ตัวอย่างให้ลูกค้าดู' }),
    );
  });
});

/**
 * The ledger is the answer to "why did this drop from 20 to 8". Every row
 * carries the quantity before and after, so a balance can be walked back to a
 * date instead of only showing where it landed.
 */
describe('StockModule — ประวัติสต็อก', () => {
  const movements = [
    {
      id: 1,
      itemName: 'ฟิล์ม 3M CRM 60%',
      shop: 'cm',
      kind: 'รับเข้า',
      documentId: '',
      change: 10,
      qtyBefore: 5,
      qtyAfter: 15,
      costTotal: 0,
      note: 'ล็อตใหม่',
      movedAt: '2026-08-01T03:00:00Z',
      movedBy: 'แอดมินระบบ',
    },
    {
      id: 2,
      itemName: 'ฟิล์ม 3M CRM 60%',
      shop: 'lp',
      kind: 'ใบงาน',
      documentId: 'JT-LP-00003',
      change: -2,
      qtyBefore: 15,
      qtyAfter: 13,
      costTotal: 0,
      note: '',
      movedAt: '2026-08-02T03:00:00Z',
      movedBy: 'ช่างเอก',
    },
  ];

  it('shows what each movement did, and where it left the count', async () => {
    const user = userEvent.setup();
    render(
      <StockModule
        stock={stock}
        movements={movements}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canDo={() => true}
        canSeeStockPrices={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ประวัติสต็อก/ }));
    expect(screen.getByText('+10')).toBeInTheDocument();
    expect(screen.getByText(/5 → 15/)).toBeInTheDocument();
    expect(screen.getByText('JT-LP-00003')).toBeInTheDocument();
  });

  it('ตัวกรองถามเซิร์ฟเวอร์ ไม่ได้กรองแถวที่ถืออยู่ในมือ', async () => {
    /*
      เดิมข้อนี้ติ๊กประเภทการเคลื่อนไหวแล้วดูว่าตารางสั้นลง ซึ่งพิสูจน์ว่า
      "กรองในหน้าจอ" ทำงาน — แต่นั่นคือพฤติกรรมที่ถูกเปลี่ยนทิ้งไปแล้ว
      (ร้านขอ 17 พ.ย. 2569) การกรองในหน้าจอค้นได้แค่กองที่หน้าจอบังเอิญถืออยู่
      และสมุดบัญชีสต็อกยาวกว่านั้นเสมอ

      ตอนนี้ตัวกรองเขียนค่าลง URL แล้วหน้าเซิร์ฟเวอร์ถามฐานข้อมูลใหม่ สิ่งที่
      ยังพิสูจน์ได้จากที่นี่คือ หน้าจอแสดงแถวที่ได้รับมา ไม่หักอะไรออกเอง
      ส่วนการเขียน URL อยู่ใน StockLedgerFilters.test.tsx
    */
    const user = userEvent.setup();
    render(
      <StockModule
        stock={stock}
        movements={movements}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canDo={() => true}
        canSeeStockPrices={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ประวัติสต็อก/ }));
    await user.click(screen.getByLabelText('กรองประวัติสต็อกตามประเภทการเคลื่อนไหว'));
    await user.click(screen.getByLabelText('รับเข้า'));

    expect(screen.getByText('+10')).toBeInTheDocument();
    expect(screen.getByText('JT-LP-00003')).toBeInTheDocument();
  });
});

/**
 * โอนไปสาขาอื่น and the reorder point.
 *
 * Transferring had no operation at all — the shop withdrew here and added there.
 * And every product ever created was born with a reorder point of 5, whatever it
 * was: a roll of film and a set of speakers do not run low at the same number.
 */
describe('StockModule — โอนสาขา และ จุดสั่งซื้อ', () => {
  const shops = [
    { id: 'cm', name: 'เชียงใหม่' },
    { id: 'lp', name: 'ลำพูน' },
  ];

  it('sends the transfer to the branch that was chosen', async () => {
    const user = userEvent.setup();
    const transferStock = vi.fn(async () => {});
    render(
      <StockModule
        stock={stock}
        accessibleShops={shops}
        canDo={() => true}
        canSeeStockPrices={false}
        actions={{ transferStock }}
      />,
    );

    await user.click(screen.getByLabelText('โอนสินค้า SKU-FLM-3M60 ไปสาขาอื่น'));
    await user.clear(screen.getByLabelText('จำนวนที่โอน'));
    await user.type(screen.getByLabelText('จำนวนที่โอน'), '4');
    await user.type(screen.getByLabelText('หมายเหตุการโอน'), 'ลูกค้ารอที่ลำพูน');
    await user.click(screen.getByRole('button', { name: 'ยืนยันการโอน' }));

    expect(transferStock).toHaveBeenCalledWith({
      id: 1,
      toShop: 'lp',
      qty: 4,
      note: 'ลูกค้ารอที่ลำพูน',
    });
  });

  it('never offers the branch the goods are already at', async () => {
    const user = userEvent.setup();
    render(
      <StockModule
        stock={stock}
        accessibleShops={shops}
        canDo={() => true}
        canSeeStockPrices={false}
        actions={{ transferStock: vi.fn(async () => {}) }}
      />,
    );

    await user.click(screen.getByLabelText('โอนสินค้า SKU-FLM-3M60 ไปสาขาอื่น'));
    const options = Array.from(
      (screen.getByLabelText('สาขาปลายทาง') as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(options).toEqual(['lp']);
  });

  it('hides the transfer from a shop that has nowhere to send it', () => {
    render(
      <StockModule
        stock={stock}
        accessibleShops={[shops[0]]}
        canDo={() => true}
        canSeeStockPrices={false}
        actions={{ transferStock: vi.fn(async () => {}) }}
      />,
    );
    expect(screen.queryByLabelText(/^โอนสินค้า/)).not.toBeInTheDocument();
  });

  it('lets a new product set its own reorder point', async () => {
    // แผงรับของเป็นหลายบรรทัดแล้ว (ร้านขอ 24 พ.ย. 2569) ชื่อช่องจึงมีเลขรายการ
    // ต่อท้าย และผู้ขายย้ายไปอยู่หัวใบ เพราะเป็นของทั้งใบ ไม่ใช่ของบรรทัด
    const user = userEvent.setup();
    const receiveDelivery = vi.fn(async () => ({ ok: true, received: 1 }));
    render(
      <StockModule
        stock={stock}
        accessibleShops={shops}
        canDo={() => true}
        canSeeStockPrices={false}
        productCategories={['ฟิล์มกรองแสง']}
        actions={{ receiveDelivery }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /เพิ่มสินค้า/ }));
    await user.click(screen.getByRole('button', { name: 'ขึ้นทะเบียนสินค้าใหม่' }));
    await user.type(screen.getByLabelText('ชื่อสินค้าใหม่ของรายการที่ 1'), 'ฟิล์มทดสอบ');
    await user.clear(screen.getByLabelText('จุดสั่งซื้อของรายการที่ 1'));
    await user.type(screen.getByLabelText('จุดสั่งซื้อของรายการที่ 1'), '12');
    await user.type(screen.getByLabelText('ผู้ขาย'), '3M');
    await user.click(screen.getByRole('button', { name: /^บันทึกรับสินค้า/ }));

    expect(receiveDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        supplier: '3M',
        lines: [expect.objectContaining({ min: 12, newName: 'ฟิล์มทดสอบ' })],
      }),
    );
  });
});

describe('StockModule — ตั้งราคาฟิล์ม แยกตามสาขา', () => {
  const shops = [
    { id: 'cm', name: 'เชียงใหม่' },
    { id: 'lp', name: 'ลำปาง' },
  ];
  const matrix = [
    {
      category: 'ฟิล์มกรองแสง',
      product: 'ฟิล์ม 3M CRM 60%',
      position: 'บานหน้า',
      carType: 'เก๋ง',
      price: 2500,
      shop: '',
    },
  ];

  function renderPanel(setFilmPrice: (input: unknown) => Promise<void>) {
    return render(
      <StockModule
        stock={stock}
        canDo={() => true}
        canSeeStockPrices={false}
        isAdmin={true}
        accessibleShops={shops}
        carTypes={['เก๋ง']}
        filmPositions={['บานหน้า']}
        filmPriceMatrix={matrix}
        actions={{ setFilmPrice }}
      />,
    );
  }

  async function openGrid(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /ตั้งราคาฟิล์ม/ }));
    await user.selectOptions(screen.getByLabelText('สินค้าสำหรับตั้งราคา'), 'ฟิล์ม 3M CRM 60%');
  }

  it('เก็บราคาไว้กับสาขาที่เลือก — ราคากลางไม่ถูกทับ', async () => {
    // The bug this replaces: one shared row per combination, so setting ลำปาง's
    // price rewrote เชียงใหม่'s with nothing on screen to say so.
    const user = userEvent.setup();
    const setFilmPrice = vi.fn(async () => {});
    renderPanel(setFilmPrice);
    await openGrid(user);

    const cell = () => screen.getByLabelText('ราคา บานหน้า เก๋ง');
    expect(cell()).toHaveValue(2500);

    await user.selectOptions(screen.getByLabelText('สาขาสำหรับตั้งราคา'), 'lp');
    // A branch that has not set its own price reads as EMPTY, with the ราคากลาง
    // behind it as the placeholder — not as 2,500 already belonging to ลำปาง.
    expect(cell()).toHaveValue(null);
    expect(cell()).toHaveAttribute('placeholder', '2500');

    await user.type(cell(), '2800');
    expect(setFilmPrice).toHaveBeenLastCalledWith(
      expect.objectContaining({ shop: 'lp', price: 2800, product: 'ฟิล์ม 3M CRM 60%' }),
    );

    // …and the ราคากลาง is still 2,500 when you switch back to it.
    await user.selectOptions(screen.getByLabelText('สาขาสำหรับตั้งราคา'), '');
    expect(cell()).toHaveValue(2500);
  });

  it('ล้างช่องของสาขา = กลับไปใช้ราคากลาง', async () => {
    const user = userEvent.setup();
    const setFilmPrice = vi.fn(async () => {});
    render(
      <StockModule
        stock={stock}
        canDo={() => true}
        canSeeStockPrices={false}
        isAdmin={true}
        accessibleShops={shops}
        carTypes={['เก๋ง']}
        filmPositions={['บานหน้า']}
        filmPriceMatrix={[...matrix, { ...matrix[0], price: 2800, shop: 'lp' }]}
        actions={{ setFilmPrice }}
      />,
    );
    await openGrid(user);
    await user.selectOptions(screen.getByLabelText('สาขาสำหรับตั้งราคา'), 'lp');

    const cell = () => screen.getByLabelText('ราคา บานหน้า เก๋ง');
    expect(cell()).toHaveValue(2800);

    await user.clear(cell());
    // Cleared means "no override", not "sells for zero" — the row goes away and
    // the branch quotes the ราคากลาง again.
    expect(setFilmPrice).toHaveBeenLastCalledWith(
      expect.objectContaining({ shop: 'lp', price: 0 }),
    );
    expect(cell()).toHaveValue(null);
    expect(cell()).toHaveAttribute('placeholder', '2500');
  });
});

describe('StockModule — ล็อตสินค้า', () => {
  const batches = [
    {
      id: 1,
      stockId: 1,
      receivedAt: '2026-08-01',
      supplier: '3M',
      docNo: 'PO-001',
      qtyReceived: 10,
      qtyRemaining: 4,
      unitCost: 850,
      note: '',
      receivedBy: 'แอดมินระบบ',
    },
  ];

  it('lists a lot with what that round cost', async () => {
    // Rendering the panel with lots in it is the whole point of this test: the
    // filter reads the branch filter, and reading it before it is declared threw
    // at module scope — a 500 on /stock that no test with an empty list could see.
    const user = userEvent.setup();
    render(
      <StockModule
        stock={stock}
        batches={batches}
        accessibleShops={[{ id: 'cm', name: 'เชียงใหม่' }]}
        canDo={() => true}
        canSeeStockPrices={true}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ล็อตสินค้า/ }));
    expect(screen.getByText(/PO-001/)).toBeInTheDocument();
    expect(screen.getByText('3,400.00')).toBeInTheDocument();
  });
});
