import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AccountingModule } from '@/components/accounting/AccountingModule';

type Save = (category: string, group: string) => Promise<{ ok: boolean; error?: string }>;

const open = async (save: Save) => {
  render(
    <AccountingModule
      expenses={[]}
      pettyCash={[]}
      expenseCategories={['ค่าเช่า', 'รับรอง']}
      expenseCategoryGroups={{ ค่าเช่า: 'ค่าใช้จ่ายในการบริหาร' }}
      canManageOptions
      setExpenseCategoryGroupAction={save}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'ตั้งหมวดใหญ่' }));
};

describe('ตั้งหมวดใหญ่ของกลุ่มค่าใช้จ่าย', () => {
  it('shows the current groups and saves a choice at once', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true });
    await open(save);
    expect(screen.getByLabelText('ค่าเช่า')).toHaveValue('ค่าใช้จ่ายในการบริหาร');
    expect(screen.getByText(/ยังไม่ได้ตั้ง 1 กลุ่ม/)).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('รับรอง'), 'ค่าใช้จ่ายในการขาย');
    expect(save).toHaveBeenCalledWith('รับรอง', 'ค่าใช้จ่ายในการขาย');
    expect(screen.queryByText(/ยังไม่ได้ตั้ง/)).not.toBeInTheDocument();
  });

  it('puts the old group back when the save is refused', async () => {
    await open(vi.fn().mockResolvedValue({ ok: false, error: 'ไม่มีสิทธิ์' }));
    await userEvent.selectOptions(screen.getByLabelText('ค่าเช่า'), '');
    expect(await screen.findByRole('alert')).toHaveTextContent('ค่าเช่า: ไม่มีสิทธิ์');
    expect(screen.getByLabelText('ค่าเช่า')).toHaveValue('ค่าใช้จ่ายในการบริหาร');
  });

  it('is hidden from people who cannot manage options', () => {
    render(
      <AccountingModule expenses={[]} pettyCash={[]} setExpenseCategoryGroupAction={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: 'ตั้งหมวดใหญ่' })).not.toBeInTheDocument();
  });
});
