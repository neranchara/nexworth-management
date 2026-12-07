import { describe, it, expect } from 'vitest';
import {
  hasCorruptedText,
  pickLabel,
  mergeSidebarLinks,
  mergePageLabels,
  mergeLabeledOptions,
  DEFAULT_ACCOUNT_TYPES,
  DEFAULT_TRANSACTION_BEHAVIORS,
  DEFAULT_GOAL_PRIORITIES,
  DEFAULT_GOAL_COLORS,
  DEFAULT_GOAL_STATUSES,
} from '../utils/uiLabels';

describe('NEX-91 — uiLabels Thai Encoding & Corruption Guards', () => {
  it('detects mojibake / missing-glyph placeholders while allowing valid Thai and single question marks', () => {
    expect(hasCorruptedText('????')).toBe(true);
    expect(hasCorruptedText('บัญชี ?? กสิกร')).toBe(true);
    expect(hasCorruptedText('ค่าอาหาร\uFFFDเครื่องดื่ม')).toBe(true);

    expect(hasCorruptedText('กสิกรไทย · กระแสเงินสด ฿1,500')).toBe(false);
    expect(hasCorruptedText('ต้องการลบรายการนี้หรือไม่?')).toBe(false);
    expect(hasCorruptedText('')).toBe(false);
    expect(hasCorruptedText(null)).toBe(false);
    expect(hasCorruptedText(undefined)).toBe(false);
  });

  it('pickLabel falls back when API label is corrupted, empty, whitespace, or non-string', () => {
    expect(pickLabel('เงินออมพิเศษ', 'เงินออม')).toBe('เงินออมพิเศษ');
    expect(pickLabel('????', 'เงินออม')).toBe('เงินออม');
    expect(pickLabel('เงิน\uFFFDออม', 'เงินออม')).toBe('เงินออม');
    expect(pickLabel('   ', 'เงินออม')).toBe('เงินออม');
    expect(pickLabel(null, 'เงินออม')).toBe('เงินออม');
    expect(pickLabel(123, 'เงินออม')).toBe('เงินออม');
  });

  it('mergeSidebarLinks preserves Thai defaults when DB UI_LABELS_SIDEBAR rows are corrupted', () => {
    const defaults = [
      { href: '/dashboard', label: 'ภาพรวม', title: 'ภาพรวม' },
      { href: '/dashboard/transactions', label: 'รายการธุรกรรม', title: 'รายการธุรกรรม' },
    ];
    const fromApi = [
      { href: '/dashboard', label: '????', title: 'แดชบอร์ด\uFFFD' },
      { href: '/dashboard/transactions', label: 'ธุรกรรมทั้งหมด', title: 'ธุรกรรมทั้งหมด' },
    ];

    const merged = mergeSidebarLinks(defaults, fromApi);
    expect(merged[0]).toEqual({ href: '/dashboard', label: 'ภาพรวม', title: 'ภาพรวม' });
    expect(merged[1]).toEqual({ href: '/dashboard/transactions', label: 'ธุรกรรมทั้งหมด', title: 'ธุรกรรมทั้งหมด' });
  });

  it('mergePageLabels recursively skips corrupted strings and preserves clean nested values', () => {
    const defaults = {
      title: 'จัดการบัญชี',
      modal: { create: 'เพิ่มบัญชีใหม่', cancel: 'ยกเลิก' },
    };
    const fromApi = {
      title: '????',
      modal: { create: 'สร้างบัญชี', cancel: '???\uFFFD' },
    };

    expect(mergePageLabels(defaults, fromApi)).toEqual({
      title: 'จัดการบัญชี',
      modal: { create: 'สร้างบัญชี', cancel: 'ยกเลิก' },
    });
  });

  it('mergeLabeledOptions replaces corrupted labels, preserves category/subCategory metadata, appends newer defaults, and never mutates inputs', () => {
    const apiAccountTypes = [
      { value: 'SAVING', label: '????' }, // corrupted label & missing category/subCategory
      { value: 'CASHFLOW', label: 'บัญชีหมุนเวียน (Cashflow)', category: 'ASSET', subCategory: 'NONE' },
      { value: 'CUSTOM_CRYPTO', label: 'คริปโตเคอร์เรนซี', category: 'ASSET', subCategory: 'INVESTMENT' },
      { value: 'BROKEN_CUSTOM', label: '???\uFFFD' },
    ];

    const merged = mergeLabeledOptions(DEFAULT_ACCOUNT_TYPES, apiAccountTypes);

    // Corrupted SAVING falls back to canonical Thai label AND keeps ASSET / LIQUID metadata
    const saving = merged.find((t) => t.value === 'SAVING');
    expect(saving).toEqual({
      value: 'SAVING',
      label: 'เงินออม',
      category: 'ASSET',
      subCategory: 'LIQUID',
    });

    // Clean API label is honored
    const cashflow = merged.find((t) => t.value === 'CASHFLOW');
    expect(cashflow?.label).toBe('บัญชีหมุนเวียน (Cashflow)');

    // Custom clean DB entry preserved; corrupted custom entry falls back to its value code
    expect(merged.find((t) => t.value === 'CUSTOM_CRYPTO')?.label).toBe('คริปโตเคอร์เรนซี');
    expect(merged.find((t) => t.value === 'BROKEN_CUSTOM')?.label).toBe('BROKEN_CUSTOM');

    // Missing newer canonical types (e.g. GOAL_SAVING, LIABILITY) are appended automatically
    expect(merged.some((t) => t.value === 'GOAL_SAVING' && t.label === 'เงินมีเป้าหมาย')).toBe(true);
    expect(merged.some((t) => t.value === 'LIABILITY' && t.category === 'LIABILITY')).toBe(true);

    // Input arrays must not be mutated
    expect(apiAccountTypes[0].label).toBe('????');
  });

  it('mergeLabeledOptions falls back to full canonical Thai defaults when API config is empty or missing', () => {
    expect(mergeLabeledOptions(DEFAULT_TRANSACTION_BEHAVIORS, [])).toEqual(DEFAULT_TRANSACTION_BEHAVIORS);
    expect(mergeLabeledOptions(DEFAULT_GOAL_PRIORITIES, null)).toEqual(DEFAULT_GOAL_PRIORITIES);
    expect(mergeLabeledOptions(DEFAULT_GOAL_COLORS, undefined)).toEqual(DEFAULT_GOAL_COLORS);
    expect(mergeLabeledOptions(DEFAULT_GOAL_STATUSES, 'invalid')).toEqual(DEFAULT_GOAL_STATUSES);

    // Stale DB TRANSACTION_BEHAVIORS missing newer enum values still includes LEND_OUT, LIABILITY_PAYMENT, BALANCE_ADJUSTMENT
    const staleDbBehaviors = [
      { value: 'INCOME', label: '????' },
      { value: 'EXPENSE', label: 'รายจ่ายประจำ', color: 'text-rose' },
    ];
    const mergedBehaviors = mergeLabeledOptions(DEFAULT_TRANSACTION_BEHAVIORS, staleDbBehaviors);
    expect(mergedBehaviors.find((b) => b.value === 'INCOME')?.label).toBe('รายรับ (Income)');
    expect(mergedBehaviors.find((b) => b.value === 'EXPENSE')?.label).toBe('รายจ่ายประจำ');
    expect(mergedBehaviors.some((b) => b.value === 'LIABILITY_PAYMENT')).toBe(true);
    expect(mergedBehaviors.some((b) => b.value === 'BALANCE_ADJUSTMENT')).toBe(true);
    expect(mergedBehaviors.some((b) => b.value === 'LEND_OUT')).toBe(true);
  });
});
