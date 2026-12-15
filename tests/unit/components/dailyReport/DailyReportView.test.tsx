import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), replace: vi.fn() }),
}));

/*
  `html-to-image` วาดผ่าน <foreignObject> ของ SVG ซึ่ง jsdom แปลงเป็นรูปไม่ได้
  สิ่งที่เทสต์ได้จึงเป็นสัญญารอบ ๆ มัน: วาดจากกรอบไหน ตัดอะไรออก ตั้งชื่อไฟล์ว่า
  อะไร และกดพิมพ์แล้วใบพิมพ์เป็นรูปนั้นจริงไหม — ส่วนหน้าตาของรูป ตรวจบนเบราว์เซอร์จริง
*/
type CaptureOptions = { backgroundColor?: string; filter?: (node: Node) => boolean };
const capture = vi.hoisted(() => ({
  toPng: vi.fn<(node: HTMLElement, options?: CaptureOptions) => Promise<string>>(
    async () => 'data:image/png;base64,AAAA',
  ),
}));
vi.mock('html-to-image', () => ({ toPng: capture.toPng }));

import type { DailyReport } from '@/components/dailyReport/buildDailyReport';
import { DailyReportView } from '@/components/dailyReport/DailyReportView';

/**
 * รายงานการเงินรายวัน — the screen. The arithmetic is pinned in
 * buildDailyReport.test.ts; this pins that every section shows it, and that
 * the day and branch are URLs.
 */

const REPORT: DailyReport = {
  day: '2026-09-22',
  sales: {
    channels: [
      {
        channel: 'ปลีก',
        total: 11500,
        count: 3,
        categories: [
          {
            name: 'ฟิล์มกรองแสง',
            amount: 7500,
            count: 2,
            items: [
              { label: 'JT-CM-00101', amount: 5000, href: '/tickets/JT-CM-00101' },
              { label: 'JT-CM-00102', amount: 2500, href: '/tickets/JT-CM-00102' },
            ],
          },
          {
            name: 'เครื่องเสียง',
            amount: 4000,
            count: 1,
            items: [{ label: 'JT-CM-00103', amount: 4000, href: '/tickets/JT-CM-00103' }],
          },
        ],
        items: [
          { label: 'JT-CM-00101', amount: 5000, href: '/tickets/JT-CM-00101' },
          { label: 'JT-CM-00103', amount: 4000, href: '/tickets/JT-CM-00103' },
          { label: 'JT-CM-00102', amount: 2500, href: '/tickets/JT-CM-00102' },
        ],
      },
      {
        channel: 'ขายส่ง',
        total: 8000,
        count: 1,
        categories: [
          {
            name: 'ลำโพง',
            amount: 8000,
            count: 1,
            items: [{ label: 'WS-CM-0007', amount: 8000, href: '/wholesale/WS-CM-0007' }],
          },
        ],
        items: [{ label: 'WS-CM-0007', amount: 8000, href: '/wholesale/WS-CM-0007' }],
      },
    ],
    items: [
      { label: 'WS-CM-0007', amount: 8000, href: '/wholesale/WS-CM-0007' },
      { label: 'JT-CM-00101', amount: 5000, href: '/tickets/JT-CM-00101' },
      { label: 'JT-CM-00103', amount: 4000, href: '/tickets/JT-CM-00103' },
      { label: 'JT-CM-00102', amount: 2500, href: '/tickets/JT-CM-00102' },
    ],
    total: 19500,
    previousTotal: 10000,
    held: 700,
    documents: 4,
    outstanding: {
      count: 5,
      amount: 42300,
      items: [
        { label: 'JT-CM-00099', note: 'รอส่งมอบ', amount: 42300, href: '/tickets/JT-CM-00099' },
      ],
    },
  },
  inflow: {
    rows: [
      {
        key: 'a1',
        shop: 'cm',
        accountId: 1,
        name: 'เงินสดหน้าร้าน',
        amount: 7500,
        count: 2,
        items: [
          {
            label: 'JT-CM-00101',
            note: 'คุณ เอ · เงินสด',
            amount: 5000,
            href: '/tickets/JT-CM-00101',
          },
          {
            label: 'JT-CM-00102',
            note: 'คุณ บี · เงินสด',
            amount: 2500,
            href: '/tickets/JT-CM-00102',
          },
        ],
      },
      {
        key: 'lcm:โอน TTB',
        shop: 'cm',
        accountId: null,
        name: 'โอน TTB',
        amount: 700,
        count: 1,
        items: [{ label: 'โอน TTB', amount: 700 }],
      },
    ],
    total: 8200,
  },
  outflow: {
    rows: [
      {
        key: 'a3',
        shop: 'cm',
        accountId: 3,
        name: 'เงินสดย่อย',
        amount: 350,
        count: 1,
        items: [
          { label: 'POS-0012', note: 'ค่ากาแฟ · ของใช้สำนักงาน', amount: 350, href: '/accounting' },
        ],
      },
    ],
    total: 350,
  },
  balances: [
    {
      shop: 'cm',
      name: 'Finnix Film เชียงใหม่',
      total: 7650,
      accounts: [
        {
          accountId: 3,
          shop: 'cm',
          name: 'เงินสดย่อย',
          kind: 'petty',
          opening: 200,
          inflow: 0,
          outflow: 350,
          transfer: 0,
          closing: -150,
        },
      ],
    },
  ],
  hasUnmatched: true,
};

const SHOPS = [
  { id: 'cm', name: 'Finnix Film เชียงใหม่' },
  { id: 'north', name: 'Central Audio' },
];

function renderView() {
  return render(
    <DailyReportView
      report={REPORT}
      today="2026-09-23"
      shopFilter="all"
      shops={SHOPS}
      scopeName="ทุกสาขา"
      showShopColumn={false}
    />,
  );
}

describe('DailyReportView', () => {
  beforeEach(() => nav.push.mockReset());

  it('shows the four headline figures', () => {
    renderView();
    // เงินรับเข้า explains itself: ยอดขาย plus the money held for another shop.
    const inflowTile = screen.getAllByText('เงินรับเข้า')[0].closest('.card') as HTMLElement;
    expect(within(inflowTile).getByText('เงินรอคืน Finnix')).toBeInTheDocument();
    expect(within(inflowTile).getByText('700.00')).toBeInTheDocument();
    expect(screen.getAllByText('19,500.00').length).toBeGreaterThan(0);
    // จำนวนงานเป็นปุ่มของตัวเองแล้ว (กดดูที่มาได้) ข้อความจึงถูกแยกเป็นสองชิ้น
    expect(screen.getByText(/▲ 95% จากเมื่อวาน/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' })).toHaveTextContent('4 งาน');
    expect(screen.getAllByText('+7,850.00').length).toBeGreaterThan(0);
  });

  it('splits sales into ขายปลีก and ขายส่ง, then by ชนิดสินค้า', () => {
    renderView();
    const sales = screen
      .getByRole('heading', { name: /① ยอดขาย/ })
      .closest('.card')! as HTMLElement;
    expect(within(sales).getByText('ขายปลีก')).toBeInTheDocument();
    expect(within(sales).getByText('ขายส่ง')).toBeInTheDocument();
    expect(within(sales).getByText('ฟิล์มกรองแสง')).toBeInTheDocument();
    expect(within(sales).queryByText(/เงินรอคืน Finnix/)).toBeNull();
  });

  it('shows how many jobs each line is, and the jobs still owed money', () => {
    renderView();
    const sales = screen.getByRole('heading', { name: /① ยอดขาย/ }).closest('.card') as HTMLElement;
    const film = within(sales).getByText('ฟิล์มกรองแสง').closest('tr') as HTMLElement;
    expect(within(film).getByText('2')).toBeInTheDocument();
    const due = within(sales).getByText('งานขายค้างชำระ').closest('tr') as HTMLElement;
    expect(within(due).getByText('5')).toBeInTheDocument();
    expect(within(due).getByText('42,300.00')).toBeInTheDocument();
  });

  it('flags a label no account claims, and a negative balance', () => {
    renderView();
    expect(screen.getByText(/ยังไม่ได้ผูกกับบัญชีใด/)).toBeInTheDocument();
    expect(screen.getByText('-150.00 ⚠')).toBeInTheDocument();
  });

  it('moves between days and branches by URL', async () => {
    renderView();
    await userEvent.click(screen.getByRole('button', { name: 'วันก่อนหน้า' }));
    expect(nav.push).toHaveBeenLastCalledWith('/finance-report?d=2026-09-21&shop=all');
    await userEvent.click(screen.getByRole('button', { name: 'วันถัดไป' }));
    expect(nav.push).toHaveBeenLastCalledWith('/finance-report?d=2026-09-23&shop=all');
    await userEvent.click(screen.getByRole('button', { name: 'Central Audio' }));
    expect(nav.push).toHaveBeenLastCalledWith('/finance-report?d=2026-09-22&shop=north');
  });
});

/**
 * บันทึกเป็นรูป / พิมพ์ — ภาพเดียวกัน (ร้านขอ 2 ต.ค. 2569).
 *
 * ร้านบอกว่า PDF ตารางเปล่าของเดิมดูยากกว่าหน้าจอ ทางที่ตรงที่สุดคือให้สิ่งที่
 * ออกไปเป็นหน้าจอ ไม่ใช่การจัดหน้าใหม่ให้คล้ายหน้าจอ
 */
describe('DailyReportView — บันทึกเป็นรูป และพิมพ์', () => {
  beforeEach(() => {
    capture.toPng.mockClear();
    capture.toPng.mockResolvedValue('data:image/png;base64,AAAA');
  });

  it('ตั้งชื่อไฟล์ด้วยวันที่นำหน้า แล้วตามด้วยขอบเขตที่ดูอยู่', async () => {
    // เรียงตัวเองได้ในโฟลเดอร์ เพราะคนเปิดหาคือหา "ของวันไหน"
    const user = userEvent.setup();
    const clicks: { download: string; href: string }[] = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicks.push({ download: this.download, href: this.href });
    };
    try {
      renderView();
      await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }));
      expect(clicks[0].download).toBe('2026-09-22-ทุกสาขา.png');
      expect(clicks[0].href).toContain('data:image/png');
    } finally {
      HTMLAnchorElement.prototype.click = orig;
    }
  });

  it('ไม่เอาปุ่มและตัวเลือกวัน/สาขาติดไปในรูป', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }));

    const filter = capture.toPng.mock.calls[0][1]!.filter!;
    const hidden = document.querySelector('[data-capture-hide]')!;
    expect(filter(hidden)).toBe(false);
    // ส่วนที่เป็นเนื้อรายงานยังผ่านตามปกติ
    expect(filter(screen.getByRole('heading', { name: /① ยอดขาย/ }))).toBe(true);
  });

  it('พื้นหลังขาวเสมอ ไม่ใช่สีของธีมที่เปิดอยู่', async () => {
    // คนที่เปิดโหมดมืดก็ยังส่งรูปให้คนอื่นอ่าน และพื้นดำที่พิมพ์ลงกระดาษคือหมึกเต็มหน้า
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }));
    expect(capture.toPng.mock.calls[0][1]).toMatchObject({ backgroundColor: '#ffffff' });
  });

  /*
    สองจังหวะ: แตะแรกเตรียมรูป แตะที่สองสั่งพิมพ์ (ร้านแจ้ง 15 ธ.ค. 2569).

    การวาดรูปต้อง `await` และ Safari บน iPhone ทิ้งคำสั่งพิมพ์ที่ตามหลัง
    `await` ไปเงียบ ๆ — ของเดิมจึงกดแล้วไม่มีอะไรเกิดขึ้นบนมือถือ
    (เหตุผลเต็ม: lib/print/userGesture.ts)
  */
  it('แตะแรกเตรียมรูป แตะที่สองพิมพ์ทันที และใบที่พิมพ์คือรูปนั้น', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    try {
      renderView();
      await user.click(screen.getByRole('button', { name: /พิมพ์ \/ PDF/ }));
      await vi.waitFor(() => expect(capture.toPng).toHaveBeenCalledTimes(1));
      // ยังไม่สั่งพิมพ์ — จังหวะที่นิ้วแตะหมดไปกับการรอวาดรูปแล้ว
      expect(print).not.toHaveBeenCalled();

      await user.click(await screen.findByRole('button', { name: /พิมพ์เลย/ }));
      expect(print).toHaveBeenCalledTimes(1);
      // ไม่วาดใหม่ — รูปที่เตรียมไว้ยังใช้ได้
      expect(capture.toPng).toHaveBeenCalledTimes(1);
      expect(document.querySelector('.print-area.print-capture img')).toBeTruthy();
    } finally {
      print.mockRestore();
    }
  });

  it('แคปไม่สำเร็จ บอกออกมา ไม่ใช่เงียบ', async () => {
    capture.toPng.mockRejectedValueOnce(new Error('วาดรูปไม่สำเร็จ'));
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('วาดรูปไม่สำเร็จ');
  });
});

/**
 * ชี้เมาส์หรือกดค้างที่ตัวเลข "จำนวน" แล้วเห็นที่มา (ร้านขอ 2 ต.ค. 2569).
 *
 * "1 งาน" ตอบได้แค่ว่ามีกี่อัน และคำถามถัดไปคือ "อันไหน" เสมอ — เดิมต้องออกจาก
 * รายงานไปเปิดอีกโมดูลแล้วไล่หาเอง ซึ่งแปลว่าเลิกอ่านรายงานกลางคัน
 */
describe('DailyReportView — ที่มาของจำนวน', () => {
  it('ชี้เมาส์ที่จำนวนงาน แล้วเห็นใบงานที่จ่ายเงินเข้ามา', async () => {
    const user = userEvent.setup();
    renderView();
    await user.hover(screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' }));
    const panel = await screen.findByRole('dialog', { name: 'ใบงาน / PO ที่จ่ายเงินเข้ามาวันนี้' });
    expect(within(panel).getByText('WS-CM-0007')).toBeInTheDocument();
    expect(within(panel).getByText('JT-CM-00101')).toBeInTheDocument();
    // รวมท้ายกล่อง เพื่อให้เทียบกับตัวเลขบนการ์ดได้ทันทีว่าครบไหม
    expect(within(panel).getByText('19,500.00')).toBeInTheDocument();
  });

  it('เปิดเอกสารต้นทางได้จากในป๊อปอัพ', async () => {
    const user = userEvent.setup();
    renderView();
    await user.hover(screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' }));
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByRole('link', { name: 'WS-CM-0007' })).toHaveAttribute(
      'href',
      '/wholesale/WS-CM-0007',
    );
  });

  it('จำนวนรายการของแต่ละแหล่งเงิน บอกว่าเงินก้อนไหนบ้าง', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: 'ดูที่มาของ2 รายการของ เงินสดหน้าร้าน' }));
    const panel = await screen.findByRole('dialog', { name: 'เงินสดหน้าร้าน' });
    expect(within(panel).getByText('คุณ เอ · เงินสด')).toBeInTheDocument();
  });

  it('งานค้างชำระ บอกสถานะ ณ วันนั้นของแต่ละงาน', async () => {
    // ไม่ใช่สถานะวันนี้ — รายงานของเมื่อวานต้องอ่านเหมือนเมื่อวาน
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: 'ดูที่มาของ5 งานขายค้างชำระ' }));
    const panel = await screen.findByRole('dialog', { name: 'งานขายค้างชำระ ณ สิ้นวัน' });
    expect(within(panel).getByText('รอส่งมอบ')).toBeInTheDocument();
  });

  it('คลิกคือการปักหมุด กล่องอยู่ต่อแม้เมาส์ออกไปแล้ว', async () => {
    // คนที่จะกดลิงก์ข้างในต้องเลื่อนเมาส์ออกจากตัวเลขก่อนเสมอ
    const user = userEvent.setup();
    renderView();
    const btn = screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' });
    await user.click(btn);
    await user.unhover(btn);
    expect(screen.queryByRole('dialog')).toBeInTheDocument();
  });

  it('ชี้เมาส์เฉย ๆ แล้วเอาเมาส์ออก กล่องปิดเอง', async () => {
    const user = userEvent.setup();
    renderView();
    const btn = screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' });
    await user.hover(btn);
    expect(screen.queryByRole('dialog')).toBeInTheDocument();
    await user.unhover(btn);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('กด Escape แล้วปิด แม้ปักหมุดไว้', async () => {
    const user = userEvent.setup();
    renderView();
    const btn = screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' });
    await user.click(btn);
    await user.keyboard('{Escape}');
    await user.unhover(btn);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ป๊อปอัพไม่ติดไปในรูปที่แคป', async () => {
    // รูปของรายงานต้องเป็นรายงาน ไม่ใช่รายงานที่มีกล่องลอยบังอยู่
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' }));
    expect(screen.getByRole('dialog').closest('[data-capture-hide]')).not.toBeNull();
  });
});

/**
 * กล่องต้องอยู่ในจอ และต้องไม่ถูกอะไรตัด (ร้านเจอซ้ำ 2 และ 16 ต.ค. 2569).
 *
 * รอบแรก: กล่องกางไปนอนใต้แถบเมนู อ่านชื่อใบงานไม่ได้
 * รอบสอง: กล่องถูก `overflow-x-auto` ของตารางตัด บางใบว่างเปล่าทั้งกล่อง
 *
 * วิธีแก้สุดท้ายคือแขวนกล่องไว้ที่ body แล้ววางด้วยพิกัดของหน้าต่าง จึงไม่เหลือ
 * บรรพบุรุษให้ตัด และตำแหน่งยังถูกหนีบให้อยู่ในคอลัมน์เนื้อหาเหมือนเดิม
 */
describe('DailyReportView — กล่องที่มาต้องไม่ล้นจอและไม่ถูกตัด', () => {
  const rect = (left: number, right: number, top = 100, bottom = 120) =>
    ({ left, right, top, bottom, width: right - left, height: bottom - top }) as DOMRect;

  const openPanel = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'ดูที่มาของ4 งาน' }));
    return screen.findByRole('dialog');
  };

  it('แขวนไว้ที่ body ไม่ได้อยู่ใต้ตารางที่มี overflow', async () => {
    /*
      นี่คือรอบที่สอง: กล่องอยู่ครบทุกพิกเซล แต่ถูกกล่องที่เลื่อนได้ของตารางตัด
      จนมองไม่เห็น การเลื่อนตำแหน่งแก้ไม่ได้ ต้องออกไปจากกล่องนั้นเลย
    */
    const user = userEvent.setup();
    renderView();
    const panel = await openPanel(user);
    expect(panel.closest('table')).toBeNull();
    expect(panel.parentElement).toBe(document.body);
    // jsdom ไม่ได้โหลด Tailwind คลาสจึงเป็นสิ่งเดียวที่ยืนยันได้ว่าวางแบบ fixed
    expect(panel.className).toContain('fixed');
  });

  it('ล้นขอบซ้าย ถูกดันกลับเข้ามา', async () => {
    const user = userEvent.setup();
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(rect(-120, 120));
    try {
      renderView();
      const panel = await openPanel(user);
      // ขอบซ้ายไม่ต่ำกว่าระยะขอบที่เผื่อไว้ ไม่ว่าตัวเลขจะอยู่ตรงไหน
      expect(parseFloat(panel.style.left)).toBeGreaterThanOrEqual(8);
    } finally {
      spy.mockRestore();
    }
  });

  it('อยู่ในจอแต่จะไปนอนใต้แถบเมนู ก็ยังต้องดันเข้ามา', async () => {
    /*
      ด่านรอบแรกหนีบไว้กับขอบหน้าต่างอย่างเดียว กล่องเลยผ่านด่านทั้งที่ไปนอนอยู่
      ใต้แถบเมนูที่ลอยทับซ้ายมืออยู่ — พื้นที่อ่านได้คือคอลัมน์เนื้อหา
    */
    const user = userEvent.setup();
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        // แถบเมนูกว้าง 256 — เนื้อหาเริ่มที่ 256 ส่วนตัวเลขอยู่ที่ 70
        return this.tagName === 'MAIN' ? rect(256, 1000) : rect(70, 310);
      });
    try {
      render(
        <main>
          <DailyReportView
            report={REPORT}
            today="2026-09-23"
            shopFilter="all"
            shops={SHOPS}
            scopeName="ทุกสาขา"
            showShopColumn={false}
          />
        </main>,
      );
      const panel = await openPanel(user);
      expect(parseFloat(panel.style.left)).toBeGreaterThanOrEqual(264);
    } finally {
      spy.mockRestore();
    }
  });

  it('ข้างล่างไม่พอ ก็พลิกขึ้นไปข้างบน', async () => {
    // ยืนยันกางลงล่างทั้งที่ชนขอบจอ คือกล่องที่อ่านได้ครึ่งเดียว
    const user = userEvent.setup();
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        // ตัวเลขอยู่เกือบก้นจอ (jsdom สูง 768)
        return this.tagName === 'MAIN' ? rect(0, 1024, 0, 768) : rect(200, 440, 740, 760);
      });
    try {
      renderView();
      const panel = await openPanel(user);
      expect(parseFloat(panel.style.top)).toBeLessThan(740);
    } finally {
      spy.mockRestore();
    }
  });
});
