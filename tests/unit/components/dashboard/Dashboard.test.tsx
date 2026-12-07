import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// The trend chart mounts Chart.js against a real canvas, which jsdom does not
// provide; and JobCalendar calls next/navigation's useRouter, which needs an app
// router context. Both are unrelated to what these tests assert, so stub them.
vi.mock('@/components/charts/LineChart', () => ({ LineChart: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));

import { fmtThaiDate, shopDayKey } from '@/lib/domain/format';
import {
  Dashboard,
  appointmentDate,
  groupUpcoming,
  type RecentJob,
} from '@/components/dashboard/Dashboard';

const emptyTrend = { labels: [], revenue: [], expense: [], profit: [] };

describe('Dashboard', () => {
  it('hides the revenue card when hasDashboardWidget("revenue") is false', () => {
    render(
      <Dashboard
        hasDashboardWidget={(k) => k !== 'revenue'}
        revenue={99999}
        totalExpenses={0}
        moneySources={{ branches: [], total: 0, hasUnmatched: false }}
        arItems={[]}
        apItems={[]}
        revenueByCategory={[]}
        expenseByCategory={[]}
        trend={emptyTrend}
      />,
    );
    expect(screen.queryByText('ยอดขายรวม (บาท)')).not.toBeInTheDocument();
  });

  it('shows the receivables card with items when the widget is enabled', () => {
    render(
      <Dashboard
        hasDashboardWidget={() => true}
        revenue={0}
        totalExpenses={0}
        moneySources={{ branches: [], total: 0, hasUnmatched: false }}
        arItems={[{ id: 'JT-1', name: 'คุณ เอ (1กก)', amount: 3100, source: 'ใบงานติดตั้ง' }]}
        apItems={[]}
        revenueByCategory={[]}
        expenseByCategory={[]}
        trend={emptyTrend}
      />,
    );
    expect(screen.getByText('คุณ เอ (1กก)')).toBeInTheDocument();
  });
});

// --- The four row-shaped widgets restored by correction C13 ---

const STATUSES = [
  { key: 'จองแล้ว', short: 'จองแล้ว', bg: '#EEE', text: '#555', dot: '#B5AAA1' },
  { key: 'กำลังติดตั้ง', short: 'กำลังติดตั้ง', bg: '#DFF', text: '#066', dot: '#2F8F82' },
];

const base = {
  hasDashboardWidget: () => true,
  revenue: 0,
  totalExpenses: 0,
  moneySources: { branches: [], total: 0, hasUnmatched: false },
  arItems: [],
  apItems: [],
  revenueByCategory: [],
  expenseByCategory: [],
  trend: emptyTrend,
  statuses: STATUSES,
};

function job(over: Partial<RecentJob> = {}): RecentJob {
  return {
    id: 'JT-1',
    customer: 'คุณ เอ',
    brand: 'Toyota',
    model: 'Vios',
    plate: '1กก',
    serviceType: 'เข้าทำ/ติดตั้ง',
    categories: ['ฟิล์มกรองแสง'],
    products: ['Ceramic 40'],
    status: 'จองแล้ว',
    ...over,
  };
}

describe('Dashboard job-status totals', () => {
  it('renders one bar per status, using the short label and the live count', () => {
    render(
      <Dashboard
        {...base}
        totalJobs={4}
        statusTotals={[
          { key: 'จองแล้ว', count: 3, pct: 75 },
          { key: 'กำลังติดตั้ง', count: 1, pct: 25 },
        ]}
      />,
    );
    // Bare numbers like "4" appear in several cards, so scope to this one.
    const card = screen.getByText('งานทั้งหมด').closest('.card') as HTMLElement;
    expect(within(card).getByText('4')).toBeInTheDocument();
    expect(within(card).getByText('จองแล้ว')).toBeInTheDocument();
    expect(within(card).getByText('3')).toBeInTheDocument();
    expect(within(card).getByText('กำลังติดตั้ง')).toBeInTheDocument();
  });
});

describe('Dashboard upcoming bookings', () => {
  it('groups the window by day and then by appointment type', () => {
    const day = new Date('2026-07-27T09:00:00+07:00');
    render(
      <Dashboard
        {...base}
        upcoming={[
          { ...job({ id: 'JT-1' }), dropOff: day },
          { ...job({ id: 'JT-2', customer: 'คุณ บี', serviceType: 'ถอดฟิล์ม' }), dropOff: day },
        ]}
      />,
    );
    // Both appointment types appear as their own subheading under the one day.
    expect(screen.getByText('เข้าทำ/ติดตั้ง')).toBeInTheDocument();
    expect(screen.getByText('ถอดฟิล์ม')).toBeInTheDocument();
    expect(screen.getByText(/การนัดหมายวันนี้/)).toHaveTextContent('(2)');
  });

  it('marks a job that is under today because it goes BACK today', async () => {
    const day = new Date('2026-07-27T09:00:00+07:00');
    render(
      <Dashboard
        {...base}
        upcoming={[
          {
            ...job({ id: 'JT-9', customer: 'คุณ วิภา', status: 'รอส่งมอบ' }),
            dropOff: new Date('2026-07-20T09:00:00+07:00'),
            pickup: day,
          },
        ]}
      />,
    );
    // The badge carries the STATUS, so the card and the board say the same word.
    expect(screen.getByText('รอส่งมอบ')).toBeInTheDocument();
  });

  it('shows the time of the appointment and the product once one is chosen', () => {
    render(
      <Dashboard
        {...base}
        upcoming={[
          {
            ...job({ id: 'JT-7', products: ['ฟิล์ม 3M CRM 60%'] }),
            dropOff: new Date('2026-07-27T14:30:00+07:00'),
          },
        ]}
      />,
    );
    expect(screen.getByText('14:30')).toBeInTheDocument();
    expect(screen.getByText('ฟิล์ม 3M CRM 60%')).toBeInTheDocument();
  });

  it('prints no time and no product line when neither was recorded', () => {
    render(
      <Dashboard
        {...base}
        upcoming={[
          {
            ...job({ id: 'JT-8', products: [] }),
            // Midnight is what a ticket with no slot picked stores.
            dropOff: new Date('2026-07-27T00:00:00+07:00'),
          },
        ]}
      />,
    );
    expect(screen.queryByText('00:00')).not.toBeInTheDocument();
  });

  it('shows the empty state when nothing is booked in the window', () => {
    render(<Dashboard {...base} upcoming={[]} />);
    expect(screen.getByText('ยังไม่มีนัดหมายในช่วงนี้')).toBeInTheDocument();
  });
});

describe('Dashboard pending approvals', () => {
  it('shows both counters and opens the list filtered to what each one counted', () => {
    render(<Dashboard {...base} pendingApprovals={{ discount: 2, badDebt: 1 }} />);
    const discount = screen.getByText('ส่วนลด/ปรับราคา PO รออนุมัติ').closest('a');
    // A number that says 2 opening a list of 40 makes the reader find those
    // two by eye — which is the job the number was supposed to have done.
    expect(discount).toHaveAttribute('href', '/wholesale?approval=pending');
    expect(discount).toHaveTextContent('2');

    const badDebt = screen.getByText('ขอตัดหนี้สูญ').closest('a');
    expect(badDebt).toHaveTextContent('1');
    expect(badDebt?.getAttribute('href')).toContain('/wholesale?status=');
    expect(decodeURIComponent(badDebt?.getAttribute('href') ?? '')).toBe(
      '/wholesale?status=ค้างชำระ',
    );
  });

  it('is hidden when the pendingApprovals widget permission is off', () => {
    render(
      <Dashboard
        {...base}
        hasDashboardWidget={(k) => k !== 'pendingApprovals'}
        pendingApprovals={{ discount: 2, badDebt: 1 }}
      />,
    );
    expect(screen.queryByText('รอการอนุมัติ')).not.toBeInTheDocument();
  });
});

describe('Dashboard recent jobs', () => {
  it('renders a row linking to the ticket, with its products and categories', () => {
    render(<Dashboard {...base} recentJobs={[job()]} />);
    expect(screen.getByText('คุณ เอ · Toyota Vios · 1กก')).toBeInTheDocument();
    expect(screen.getByText('Ceramic 40')).toBeInTheDocument();
    expect(screen.getByText(/ฟิล์มกรองแสง/)).toBeInTheDocument();
    expect(screen.getByLabelText('เปิดใบงาน JT-1')).toHaveAttribute('href', '/tickets/JT-1');
  });

  it('falls back to the prototype placeholder copy when a job has no details', () => {
    render(
      <Dashboard {...base} recentJobs={[job({ serviceType: '', categories: [], products: [] })]} />,
    );
    expect(screen.getByText(/ยังไม่ระบุการนัดหมาย · ยังไม่ระบุชนิดสินค้า/)).toBeInTheDocument();
    expect(screen.getByText('ยังไม่ระบุสินค้า')).toBeInTheDocument();
  });

  it('calls the status action with the ticket id and the newly picked status', async () => {
    const onUpdateTicketStatus = vi.fn().mockResolvedValue(undefined);
    render(
      <Dashboard {...base} recentJobs={[job()]} onUpdateTicketStatus={onUpdateTicketStatus} />,
    );

    await userEvent.selectOptions(screen.getByLabelText('สถานะของ JT-1'), 'กำลังติดตั้ง');

    expect(onUpdateTicketStatus).toHaveBeenCalledWith('JT-1', 'กำลังติดตั้ง');
  });

  it('disables the status select when no action is wired', () => {
    render(<Dashboard {...base} recentJobs={[job()]} />);
    expect(screen.getByLabelText('สถานะของ JT-1')).toBeDisabled();
  });

  it('shows the empty state when there are no jobs', () => {
    render(<Dashboard {...base} recentJobs={[]} />);
    expect(screen.getByText('ยังไม่มีใบงาน')).toBeInTheDocument();
  });

  it("shows the job's total beside its status, as the Book งาน list does", () => {
    render(<Dashboard {...base} recentJobs={[job({ total: 9600 })]} />);
    expect(screen.getByLabelText('ยอดรวม 9,600.00 บาท')).toBeInTheDocument();
  });

  it('leaves out the separator for a car that was not recorded', () => {
    render(<Dashboard {...base} recentJobs={[job({ brand: '', model: '' })]} />);
    expect(screen.getByText('คุณ เอ · 1กก')).toBeInTheDocument();
  });

  /*
    ป้าย "ยังไม่ตัดสต็อก" บนงานล่าสุด (ร้านขอ 7 ธ.ค. 2569).

    จำนวนแถวนับมาจากเซิร์ฟเวอร์แล้ว (app/(app)/dashboard/page.tsx) เพราะกฎ
    ตัดสินจากลำดับของสถานะ หน้านี้จึงมีหน้าที่แค่แสดง — เทสต์จึงป้อนตัวเลข
    ส่วนกฎว่าเมื่อไหร่ควรเป็นเท่าไหร่ อยู่ใน techQty.test.ts
  */
  it('งานที่ยังไม่ได้ตัดสต็อก ขึ้นป้ายบนแถว', () => {
    render(<Dashboard {...base} recentJobs={[job({ uncutRows: 1 })]} />);
    expect(screen.getByText('ยังไม่ตัดสต็อก')).toBeInTheDocument();
  });

  it('ค้างหลายแถว บอกจำนวนไปด้วย', () => {
    render(<Dashboard {...base} recentJobs={[job({ uncutRows: 3 })]} />);
    expect(screen.getByText(/ยังไม่ตัดสต็อก/)).toHaveTextContent('3');
  });

  it('ตัดสต็อกครบแล้ว ไม่มีป้าย', () => {
    render(<Dashboard {...base} recentJobs={[job({ uncutRows: 0 })]} />);
    expect(screen.queryByText('ยังไม่ตัดสต็อก')).toBeNull();
  });
});

describe('Dashboard create-ticket button', () => {
  it('appears only with the list.createNew capability', () => {
    const { unmount } = render(<Dashboard {...base} canDo={() => false} />);
    expect(screen.queryByText('สร้างใบงานใหม่')).not.toBeInTheDocument();
    unmount();

    render(<Dashboard {...base} canDo={(k) => k === 'list.createNew'} />);
    expect(screen.getByText(/สร้างใบงานใหม่/)).toHaveAttribute('href', '/tickets/new');
  });
});

/**
 * วันที่นัด — which day a job is listed under (การนัดหมายวันนี้ – อีก 7 วันข้างหน้า).
 *
 * The shop photographs this card and sends it out, so the grouping IS the
 * deliverable: วันที่นัด → การนัดหมาย → ชนิดสินค้า, one line per car.
 */
describe('appointmentDate', () => {
  const drop = new Date('2026-07-20T09:00:00+07:00');
  const pick = new Date(2026, 6, 27, 17, 0, 0);

  it('lists a job under the day the car comes in', () => {
    expect(appointmentDate({ status: 'จองแล้ว', dropOff: drop, pickup: pick })).toBe(drop);
  });

  it('lists a รอส่งมอบ job under the day it goes back', () => {
    // It came in last week; under the drop-off date it would sit in the past,
    // out of the window entirely, on no day anyone is looking at.
    expect(appointmentDate({ status: 'รอส่งมอบ', dropOff: drop, pickup: pick })).toBe(pick);
  });

  it('falls back to the drop-off when a รอส่งมอบ job has no pickup date', () => {
    expect(appointmentDate({ status: 'รอส่งมอบ', dropOff: drop, pickup: null })).toBe(drop);
  });
});

describe('groupUpcoming', () => {
  const day = new Date('2026-07-27T09:00:00+07:00');
  const later = new Date('2026-08-03T17:00:00+07:00');
  const row = (over: Partial<ReturnType<typeof baseUpcoming>> = {}) => ({
    ...baseUpcoming(),
    ...over,
  });
  function baseUpcoming() {
    return {
      id: 'JT-1',
      customer: 'คุณ เอ',
      brand: 'Toyota',
      model: 'Vios',
      plate: '1กก',
      serviceType: 'เข้าทำ/ติดตั้ง',
      categories: ['ฟิล์มกรองแสง'],
      products: ['ฟิล์ม 3M CRM 60%'],
      dropOff: day,
      status: 'จองแล้ว',
      pickup: null as Date | null,
    };
  }

  it('nests ชนิดสินค้า under การนัดหมาย under วันที่', () => {
    const days = groupUpcoming([
      row(),
      row({ id: 'JT-2', categories: ['ฟิล์มกันรอย'] }),
      row({ id: 'JT-3', serviceType: 'ถอดฟิล์ม' }),
    ]);
    expect(days).toHaveLength(1);
    expect(days[0].byService.map((g) => g.serviceType)).toEqual(['เข้าทำ/ติดตั้ง', 'ถอดฟิล์ม']);
    expect(days[0].byService[0].byCategory.map((c) => c.category)).toEqual([
      'ฟิล์มกรองแสง',
      'ฟิล์มกันรอย',
    ]);
  });

  it('keeps a job with two ชนิดสินค้า as one line, not two cars', () => {
    const days = groupUpcoming([row({ categories: ['ฟิล์มกันรอย', 'เครื่องเสียง'] })]);
    const cats = days[0].byService[0].byCategory;
    expect(cats).toHaveLength(1);
    expect(cats[0].category).toBe('ฟิล์มกันรอย, เครื่องเสียง');
    expect(cats[0].tickets).toHaveLength(1);
  });

  it('files a รอส่งมอบ job under its handover day, not its drop-off day', () => {
    const days = groupUpcoming([row(), row({ id: 'JT-2', status: 'รอส่งมอบ', pickup: later })]);
    expect(days.map((d) => d.key)).toEqual([shopDayKey(day), shopDayKey(later)]);
  });

  it('names the empty cases rather than dropping the row', () => {
    const days = groupUpcoming([row({ serviceType: '', categories: [] })]);
    expect(days[0].byService[0].serviceType).toBe('ยังไม่ระบุการนัดหมาย');
    expect(days[0].byService[0].byCategory[0].category).toBe('ยังไม่ระบุชนิดสินค้า');
  });
});

/**
 * งานแก้ และ เซอร์วิส บนการ์ดนัดหมาย.
 *
 * A car coming back is an appointment on its own day, under its own heading —
 * not a line hidden inside the booking it came from. The card groups by
 * การนัดหมาย, so all it takes is giving those rows their own one.
 */
describe('Dashboard — งานแก้/เซอร์วิส เป็นหัวข้อนัดหมายของตัวเอง', () => {
  const day = new Date('2026-07-27T09:00:00+07:00');

  it('heads them separately from เข้าทำ/ติดตั้ง', () => {
    render(
      <Dashboard
        {...base}
        upcoming={[
          { ...job({ id: 'JT-1' }), dropOff: day },
          {
            ...job({ id: 'JT-1', serviceType: 'แก้งาน', products: ['ฟิล์มมีฝุ่น'] }),
            dropOff: day,
          },
          { ...job({ id: 'JT-2', serviceType: 'Service' }), dropOff: day },
        ]}
      />,
    );
    expect(screen.getByText('เข้าทำ/ติดตั้ง')).toBeInTheDocument();
    expect(screen.getByText('แก้งาน')).toBeInTheDocument();
    expect(screen.getByText('Service')).toBeInTheDocument();
    expect(screen.getByText(/การนัดหมายวันนี้/)).toHaveTextContent('(3)');
  });

  it('lists the same ticket twice when it is two appointments', () => {
    // The booking and the rework are different days' work on the same car; a
    // duplicate id must not collapse them into one row.
    const days = groupUpcoming([
      { ...job({ id: 'JT-1' }), dropOff: day, pickup: null },
      { ...job({ id: 'JT-1', serviceType: 'แก้งาน' }), dropOff: day, pickup: null },
    ]);
    expect(days[0].byService.map((g) => g.serviceType)).toEqual(['เข้าทำ/ติดตั้ง', 'แก้งาน']);
  });
});

/**
 * งานแก้ / เซอร์วิส บนการ์ดงานทั้งหมด และบนปฏิทิน.
 *
 * The risk this pins is arithmetic. The status bars partition the jobs — one
 * status per ticket — so an EVENT on a ticket that already has a status cannot
 * join them without counting the same car twice and leaving the bars adding up
 * to more than the total printed above them.
 */
describe('Dashboard — นัดหมายนับแยกจากสถานะ', () => {
  it('counts them beside the bars, not inside the total', () => {
    render(
      <Dashboard
        {...base}
        totalJobs={8}
        statusTotals={[
          { key: 'จองแล้ว', count: 5, pct: 62 },
          { key: 'ส่งมอบแล้ว', count: 3, pct: 38 },
        ]}
        statuses={[
          { key: 'จองแล้ว', short: 'จองแล้ว', bg: '#eee', text: '#333', dot: '#B5AAA1' },
          { key: 'ส่งมอบแล้ว', short: 'ส่งมอบแล้ว', bg: '#eee', text: '#333', dot: '#B5AAA1' },
        ]}
        visitTotals={[
          { key: 'แก้งาน', label: 'แก้งาน', count: 2, dot: '#B23A48' },
          { key: 'Service', label: 'Service', count: 4, dot: '#2563EB' },
        ]}
      />,
    );
    const card = screen.getByText('งานทั้งหมด').closest('div')!.parentElement!;
    // The total still describes the jobs, not the jobs plus their visits.
    expect(within(card).getByText('8')).toBeInTheDocument();
    expect(within(card).getByText(/ไม่รวมในยอดงานทั้งหมด/)).toBeInTheDocument();
    expect(within(card).getByText('แก้งาน')).toBeInTheDocument();
    expect(within(card).getByText('Service')).toBeInTheDocument();
  });

  it('says nothing when the period holds no visits', () => {
    render(<Dashboard {...base} totalJobs={8} visitTotals={[]} />);
    expect(screen.queryByText(/ไม่รวมในยอดงานทั้งหมด/)).not.toBeInTheDocument();
  });
});

/**
 * ยอดขายแยกตามชนิดสินค้า.
 *
 * The breakdown inside the ยอดขายรวม card used to be the JOB COUNT per branch —
 * a different question from the baht figure above it, and from the ค่าใช้จ่าย
 * card beside it, whose breakdown has always been amounts by category.
 */
describe('Dashboard — ยอดขายแยกตามชนิดสินค้า', () => {
  const base = {
    hasDashboardWidget: () => true,
    revenue: 33_000,
    totalExpenses: 0,
    moneySources: { branches: [], total: 0, hasUnmatched: false },
    arItems: [],
    apItems: [],
    expenseByCategory: [],
    trend: { labels: [], revenue: [], expense: [], profit: [] },
  } as unknown as Parameters<typeof Dashboard>[0];

  it('lists each ชนิดสินค้า with its baht, not a count', () => {
    render(
      <Dashboard
        {...base}
        revenueByCategory={[
          { name: 'ฟิล์มกรองแสง', amount: 20_500 },
          { name: 'เครื่องเสียง', amount: 10_000 },
          { name: 'ประกัน', amount: 2_500 },
        ]}
      />,
    );
    expect(screen.getByText('ฟิล์มกรองแสง')).toBeInTheDocument();
    expect(screen.getByText('20,500.00')).toBeInTheDocument();
    // ประกัน hangs off no ticket line, so it needs a row of its own or the
    // rows would not add up to the figure above them.
    expect(screen.getByText('ประกัน')).toBeInTheDocument();
    expect(screen.getByText('2,500.00')).toBeInTheDocument();
  });

  it('says so rather than drawing an empty bar chart when nothing sold', () => {
    render(<Dashboard {...base} revenueByCategory={[]} />);
    expect(screen.getByText('ยังไม่มียอดขายในช่วงเวลานี้')).toBeInTheDocument();
  });
});

/**
 * ปลีก / ขายส่ง ในการ์ดยอดขาย.
 *
 * Wholesale takings were in no dashboard figure at all until now, so folding
 * them into ยอดขายรวม silently would read as a branch's takings jumping for no
 * reason. The line says where the jump came from.
 */
describe('Dashboard — ยอดขายรวมแยกช่องทาง', () => {
  const props = {
    hasDashboardWidget: () => true,
    revenue: 68_600,
    totalExpenses: 0,
    moneySources: { branches: [], total: 0, hasUnmatched: false },
    arItems: [],
    apItems: [],
    revenueByCategory: [],
    expenseByCategory: [],
    trend: { labels: [], revenue: [], expense: [], profit: [] },
  } as unknown as Parameters<typeof Dashboard>[0];

  it('บอกว่าส่วนไหนเป็นปลีก ส่วนไหนเป็นขายส่ง', () => {
    render(<Dashboard {...props} retailRevenue={33_000} wholesaleRevenue={35_600} />);
    const card = screen.getByText('ยอดขายรวม (บาท)').parentElement!;
    expect(card).toHaveTextContent('68,600.00');
    expect(card).toHaveTextContent('ปลีก 33,000.00');
    expect(card).toHaveTextContent('ขายส่ง 35,600.00');
  });

  it('ไม่ขึ้นบรรทัดแยกช่องทาง ในสาขาที่ไม่ได้ขายส่ง', () => {
    render(<Dashboard {...props} retailRevenue={68_600} wholesaleRevenue={0} />);
    expect(screen.queryByText(/ขายส่ง /)).not.toBeInTheDocument();
  });
});

/**
 * ปฏิทินงาน กับ แถบงานทั้งหมด ต้องใช้สีสถานะชุดเดียวกัน (ร้านแจ้ง 21 ก.ย. 2569).
 *
 * The calendar was never handed the shop's statuses and fell back to a palette
 * built into it. A colour changed in จัดการสิทธิ์ reached the bars and not the
 * calendar — ส่งมอบแล้ว blue under งานทั้งหมด, grey on every calendar day — and
 * a status the shop added itself never showed on the calendar at all.
 */
describe('Dashboard — ปฏิทินงานใช้สีสถานะของร้าน', () => {
  const shopStatuses = [
    { key: 'จองแล้ว', short: 'จองแล้ว', bg: '#EEE', text: '#555', dot: '#B5AAA1' },
    // Recoloured by the shop — the built-in palette has it grey.
    { key: 'ส่งมอบแล้ว', short: 'ส่งมอบแล้ว', bg: '#E4ECFC', text: '#1E3A8A', dot: '#1D4ED8' },
    // Added by the shop — the built-in palette has never heard of it.
    { key: 'ยกเลิกนัด', short: 'ยกเลิกนัด', bg: '#EEE', text: '#555', dot: '#7F1D1D' },
  ];
  const today = new Date();
  const onToday = (id: string, status: string) => ({
    id,
    shop: 'cm',
    status,
    dropOff: today,
    statusHistory: [],
  });

  function renderWith() {
    render(
      <Dashboard
        {...base}
        statuses={shopStatuses}
        calendarTickets={[onToday('JT-1', 'ส่งมอบแล้ว'), onToday('JT-2', 'ยกเลิกนัด')]}
      />,
    );
    return screen.getByText(/ปฏิทินงาน/).closest('.card') as HTMLElement;
  }

  const dotBeside = (calendar: HTMLElement, label: string) =>
    within(calendar).getByText(label).previousElementSibling as HTMLElement;

  it('draws a status in the colour the shop set for it', () => {
    const calendar = renderWith();
    expect(dotBeside(calendar, 'ส่งมอบแล้ว')).toHaveStyle({ background: '#1D4ED8' });
  });

  it('shows a status the shop added itself', () => {
    const calendar = renderWith();
    expect(dotBeside(calendar, 'ยกเลิกนัด')).toHaveStyle({ background: '#7F1D1D' });
  });
});

/**
 * งานล่าสุด บอกวันรับและวันส่งเหมือนหน้า Book งาน (ร้านขอ 8 ต.ค. 2569).
 *
 * สองหน้านี้เป็นลิสต์ใบงานเหมือนกัน และคนเปิดสลับกันทั้งวัน ถ้าหน้าหนึ่งบอกวัน
 * อีกหน้าไม่บอก คนก็ต้องเปิดใบงานเพื่อถามคำถามเดิมซ้ำ
 */
describe('Dashboard — วันที่รับงาน/ส่งงาน ใน งานล่าสุด', () => {
  const dropOff = new Date('2026-09-14T03:00:00Z');
  const pickup = new Date('2026-09-16T09:00:00Z');

  it('แสดงทั้งสองวันในแถว', () => {
    render(<Dashboard {...base} recentJobs={[job({ dropOff, pickup })]} />);
    const line = screen.getByText(
      (_, el) =>
        el?.textContent === `รับงาน ${fmtThaiDate(dropOff)} · ส่งงาน ${fmtThaiDate(pickup)}`,
    );
    expect(line).toBeInTheDocument();
  });

  it('ใบที่ยังไม่มีวัน ขึ้นขีด ไม่ใช่ว่างเปล่า', () => {
    render(<Dashboard {...base} recentJobs={[job()]} />);
    expect(
      screen.getByText((_, el) => el?.textContent === 'รับงาน - · ส่งงาน -'),
    ).toBeInTheDocument();
  });
});

describe('Dashboard — จองผ่าน ใน งานล่าสุด', () => {
  it('ขึ้นต่อท้ายชนิดสินค้า', () => {
    render(<Dashboard {...base} recentJobs={[job({ bookingChannel: 'เพจร้าน' })]} />);
    expect(screen.getByText(/จองผ่าน เพจร้าน/)).toBeInTheDocument();
  });

  it('ไม่มีก็ไม่ขึ้น', () => {
    render(<Dashboard {...base} recentJobs={[job()]} />);
    expect(screen.queryByText(/จองผ่าน/)).toBeNull();
  });
});

/**
 * จองผ่าน ในการ์ดนัดหมาย (ร้านขอ 9 ต.ค. 2569).
 *
 * การ์ดใบนี้คือใบที่ร้านถ่ายรูปส่งต่อ คนที่รับรูปไปจึงควรรู้ด้วยว่าคันไหนมาจาก
 * ทางไหน โดยไม่ต้องเปิดระบบ
 */
describe('Dashboard — จองผ่าน ในการ์ดนัดหมาย', () => {
  const appt = (over: Record<string, unknown> = {}) => ({
    id: 'JT-1',
    customer: 'คุณ เอ',
    brand: 'Toyota',
    model: 'Vios',
    plate: '1กก',
    serviceType: 'เข้าทำ/ติดตั้ง',
    categories: ['ฟิล์มกันรอย'],
    products: ['เต็มคัน: TPU'],
    status: 'จองแล้ว',
    dropOff: new Date(),
    pickup: null,
    ...over,
  });

  it('ขึ้นเป็นบรรทัดของตัวเอง', () => {
    render(<Dashboard {...base} upcoming={[appt({ bookingChannel: 'Dex' })]} />);
    expect(screen.getByText('จองผ่าน Dex')).toBeInTheDocument();
  });

  it('ไม่มีก็ไม่ขึ้นบรรทัดเปล่า', () => {
    render(<Dashboard {...base} upcoming={[appt()]} />);
    expect(screen.queryByText(/จองผ่าน/)).toBeNull();
  });
});
