import { describe, it, expect } from 'vitest';

import {
  defaultPayMethod,
  hasFinnixAccount,
  namedFinnixButBranchOwned,
  nonPayableReason,
  payableAccounts,
  payAccountLine,
  type PayAccount,
} from '@/lib/domain/payAccount';

/**
 * บัญชีรับชำระ (ร้านขอ 21 ก.ย. 2569) — which แหล่งเงิน a ใบแจ้งหนี้ or a
 * ใบเสนอราคา may send a customer to, and how it reads on paper.
 */

const acc = (over: Partial<PayAccount>): PayAccount => ({
  id: 1,
  shop: 'north',
  name: 'กสิกร ออมทรัพย์',
  kind: 'bank',
  accountNo: '236-1-38053-6',
  ...over,
});

describe('payableAccounts', () => {
  const all = [
    acc({ id: 1 }),
    acc({ id: 2, name: 'เงินสดหน้าร้าน', kind: 'cash', accountNo: '' }),
    acc({ id: 3, name: 'เงินสดย่อย', kind: 'petty', accountNo: '' }),
    acc({ id: 4, name: 'บัตรเครดิตบริษัท', kind: 'credit', accountNo: '' }),
    acc({ id: 5, shop: 'cm' }),
    acc({ id: 6, name: 'K-bank เครื่องรูด', kind: 'edc', accountNo: '80740799' }),
  ];

  it('offers the branch’s bank accounts, its counter cash and its card machine', () => {
    // เครื่องรูดบัตร belongs here: the customer's money genuinely lands there
    // before it settles into the bank (ร้านแจ้ง 24 ก.ย. 2569).
    expect(payableAccounts(all, 'north').map((a) => a.id)).toEqual([1, 2, 6]);
  });

  it('keeps out the two nobody can pay into, and says why', () => {
    expect(nonPayableReason(acc({ kind: 'petty' }))).toContain('เงินทอน');
    expect(nonPayableReason(acc({ kind: 'credit' }))).toContain('จ่ายออก');
    // The ones a customer CAN be sent to have no reason to show.
    for (const kind of ['bank', 'cash', 'edc']) {
      expect(nonPayableReason(acc({ kind }))).toBeNull();
    }
  });

  it('never offers another branch’s account', () => {
    expect(payableAccounts(all, 'north').some((a) => a.shop !== 'north')).toBe(false);
  });
});

describe('payAccountLine', () => {
  it('prints the name and the number the customer transfers to', () => {
    expect(payAccountLine(acc({}))).toBe('กสิกร ออมทรัพย์ · เลขที่บัญชี 236-1-38053-6');
  });

  it('prints just the name when there is no number', () => {
    expect(payAccountLine(acc({ name: 'เงินสดหน้าร้าน', accountNo: '' }))).toBe('เงินสดหน้าร้าน');
  });
});

describe('defaultPayMethod', () => {
  const accounts = [
    acc({ id: 1, name: 'กสิกร ออมทรัพย์' }),
    acc({ id: 2, name: 'เงินสดหน้าร้าน', kind: 'cash', accountNo: '' }),
    acc({ id: 3, name: 'เงินสดย่อย', kind: 'petty', accountNo: '' }),
  ];

  it('starts a new payment on the branch’s counter cash', () => {
    expect(defaultPayMethod(accounts, 'north')).toBe('เงินสดหน้าร้าน');
  });

  it('falls back to its first account a customer can pay into', () => {
    expect(defaultPayMethod([accounts[0], accounts[2]], 'north')).toBe('กสิกร ออมทรัพย์');
  });

  it('leaves it empty for a branch with no accounts, rather than inventing a word', () => {
    expect(defaultPayMethod(accounts, 'cm')).toBe('');
  });
});

/**
 * "เข้าบัญชีของ Finnix แล้ว 0.00" ตอบได้สองเรื่องที่ต่างกันมาก (ร้านแจ้ง 17 ธ.ค. 2569).
 *
 * ร้านจ่ายเข้า "เงิน FINNIX - Kbank" แล้วใบงานยังขึ้นว่า 0.00 — ถูกตามกติกา
 * เพราะระบบอ่านจาก "เงินในบัญชีนี้เป็นของ" ไม่ได้อ่านจากชื่อบัญชี (0069 ตั้งใจ
 * ไม่เดาจากชื่อ) แต่ศูนย์ที่แปลว่า "ยังไม่มีใครตั้งค่า" หน้าตาเหมือนศูนย์ที่
 * แปลว่า "เงินยังไม่เข้า" ทุกประการ — สองฟังก์ชันนี้คือตัวแยกสองกรณีนั้น
 */
describe('hasFinnixAccount', () => {
  const accounts = [
    acc({ id: 1, shop: 'cm', name: 'เงินสดหน้าร้าน', kind: 'cash', accountNo: '' }),
    acc({ id: 2, shop: 'cm', name: 'เงิน FINNIX - Kbank' }),
    acc({ id: 3, shop: 'lp', name: 'บัญชี Finnix ลำพูน', owner: 'Finnix' }),
  ];

  it('บัญชีชื่อมีคำว่า FINNIX แต่ยังไม่ได้ตั้งเจ้าของ = สาขานี้ยังไม่มีบัญชี Finnix', () => {
    expect(hasFinnixAccount(accounts, 'cm')).toBe(false);
  });

  it('ตั้งเจ้าของเป็น Finnix แล้ว จึงนับว่ามี', () => {
    expect(hasFinnixAccount(accounts, 'lp')).toBe(true);
  });

  it('ดูเฉพาะสาขาที่ถาม — บัญชี Finnix ของอีกสาขาไม่นับให้สาขานี้', () => {
    expect(hasFinnixAccount(accounts, 'py')).toBe(false);
  });
});

describe('namedFinnixButBranchOwned', () => {
  it('ชื่อบอกว่า Finnix แต่เจ้าของยังเป็นสาขา — คือกรณีที่ร้านเจอ', () => {
    expect(namedFinnixButBranchOwned(acc({ name: 'เงิน FINNIX - Kbank' }))).toBe(true);
  });

  it('ไม่สนตัวพิมพ์เล็กใหญ่', () => {
    expect(namedFinnixButBranchOwned(acc({ name: 'บัญชี finnix' }))).toBe(true);
  });

  it('ตั้งเจ้าของถูกแล้ว ไม่ต้องเตือน', () => {
    expect(namedFinnixButBranchOwned(acc({ name: 'เงิน FINNIX - Kbank', owner: 'Finnix' }))).toBe(
      false,
    );
  });

  it('บัญชีสาขาธรรมดา ไม่ใช่เรื่องที่ต้องเตือน', () => {
    expect(namedFinnixButBranchOwned(acc({ name: 'บัญชีธนาคารสาขา' }))).toBe(false);
  });

  it('ไม่มีบัญชีที่ตรงกับแหล่งเงินที่กรอกไว้ — เงียบไว้ ไม่เดาแทน', () => {
    expect(namedFinnixButBranchOwned(null)).toBe(false);
  });
});
