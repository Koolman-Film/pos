'use client';

import { useState, useTransition } from 'react';

import { EXPENSE_GROUPS, isExpenseGroup } from '@/lib/domain/monthlyFinance';

/**
 * ตั้งว่ากลุ่มค่าใช้จ่ายแต่ละอันไปนับที่หมวดใหญ่ไหนของรายงานรายเดือน.
 *
 * บันทึกทันทีที่เลือก ทีละกลุ่ม. กลุ่มที่ยังไม่ได้ตั้งขึ้นก่อน เพราะเงินในนั้น
 * ยังไม่ถูกหักออกจากกำไร — ลำดับมาจากค่าที่โหลดมา แถวจึงไม่กระโดดหนีตอนกำลังเลือก
 */
export function ExpenseGroupPanel({
  categories,
  groups,
  onSave,
}: {
  categories: string[];
  groups: Record<string, string>;
  onSave: (category: string, group: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [savingCategory, setSavingCategory] = useState('');
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();
  const [initialGroups] = useState(groups);

  const known = (name = '') => (isExpenseGroup(name) ? name : '');
  const groupOf = (c: string) => picked[c] ?? known(groups[c]);
  const rows = [
    ...categories.filter((c) => !known(initialGroups[c])),
    ...categories.filter((c) => known(initialGroups[c])),
  ];
  const missing = categories.filter((c) => !groupOf(c)).length;

  function choose(category: string, group: string) {
    const before = groupOf(category);
    setError('');
    setSavingCategory(category);
    setPicked((p) => ({ ...p, [category]: group }));
    startTransition(async () => {
      const result = await onSave(category, group).catch(() => ({
        ok: false,
        error: 'บันทึกไม่สำเร็จ ลองรีเฟรชหน้า',
      }));
      if (!result.ok) {
        setPicked((p) => ({ ...p, [category]: before }));
        setError(`${category}: ${result.error ?? 'บันทึกไม่สำเร็จ'}`);
      }
    });
  }

  return (
    <div className="card p-5 mb-4">
      <h2 className="font-semibold text-sm">หมวดใหญ่ในรายงานรายเดือน</h2>
      <p className="text-xs mt-1 mb-3" style={{ color: 'var(--ink-soft)' }}>
        เลือกแล้วบันทึกทันที และมีผลกับรายงานย้อนหลังทุกเดือน
        {missing > 0 && ` · ยังไม่ได้ตั้ง ${missing} กลุ่ม ซึ่งจะไม่ถูกนับในกำไร`}
      </p>
      {error && (
        <p role="alert" className="text-xs mb-3 font-medium" style={{ color: '#B23A48' }}>
          {error}
        </p>
      )}
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
        {rows.map((c) => (
          <label key={c} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">{c}</span>
            <select
              value={groupOf(c)}
              disabled={isPending && savingCategory === c}
              onChange={(e) => choose(c, e.target.value)}
              className="field text-xs px-2 py-1.5 w-64 max-w-[60%] shrink-0"
              style={groupOf(c) ? undefined : { borderColor: '#B23A48' }}
            >
              <option value="">ไม่นับในกำไร</option>
              {EXPENSE_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}
