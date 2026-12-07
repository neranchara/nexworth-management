/** Detect mojibake / missing-glyph placeholders from bad DB encoding or latin-only fonts */
export function hasCorruptedText(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (value.includes('\uFFFD')) return true;
  if (/\?{2,}/.test(value)) return true;
  return false;
}

export function pickLabel(apiLabel: unknown, fallback: string): string {
  if (typeof apiLabel !== 'string' || !apiLabel.trim() || hasCorruptedText(apiLabel)) return fallback;
  return apiLabel;
}

/** Merge API sidebar rows with built-in defaults (keeps icons + Thai fallbacks) */
export function mergeSidebarLinks<T extends { href: string; label: string; title?: string }>(
  defaults: T[],
  fromApi: unknown
): T[] {
  if (!Array.isArray(fromApi) || fromApi.length === 0) return defaults;

  return defaults.map((def) => {
    const row = fromApi.find((c: { href?: string }) => c?.href === def.href);
    if (!row) return def;
    return {
      ...def,
      ...row,
      label: pickLabel(row.label, def.label),
      title: pickLabel(row.title, def.title ?? def.label),
    };
  });
}

/** Shallow/recursive merge for page label objects; skips corrupted string fields */
export function mergePageLabels<T extends Record<string, unknown>>(defaults: T, fromApi: unknown): T {
  if (!fromApi || typeof fromApi !== 'object' || Array.isArray(fromApi)) return defaults;

  const merged = { ...defaults } as Record<string, unknown>;
  for (const [key, val] of Object.entries(fromApi as Record<string, unknown>)) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'string') {
      if (val.trim() && !hasCorruptedText(val)) merged[key] = val;
    } else if (typeof val === 'object' && !Array.isArray(val) && typeof defaults[key] === 'object') {
      merged[key] = mergePageLabels(
        defaults[key] as Record<string, unknown>,
        val
      );
    } else if (typeof val !== 'object') {
      merged[key] = val;
    }
  }
  return merged as T;
}

export interface LabeledOption {
  value: string;
  label: string;
  [key: string]: unknown;
}

export interface AccountTypeOption extends LabeledOption {
  category: 'ASSET' | 'LIABILITY';
  subCategory: 'NONE' | 'LIQUID' | 'INVESTMENT';
}

export interface BehaviorOption extends LabeledOption {
  color: string;
}

/** Canonical Thai fallback for ACCOUNT_TYPES (mirrors server.ts seedAccountTypes) */
export const DEFAULT_ACCOUNT_TYPES: AccountTypeOption[] = [
  { value: 'BANK',        label: 'ธนาคาร',         category: 'ASSET',     subCategory: 'NONE' },
  { value: 'CASHFLOW',    label: 'กระแสเงินสด',    category: 'ASSET',     subCategory: 'NONE' },
  { value: 'INTERNAL',    label: 'ภายใน',           category: 'ASSET',     subCategory: 'NONE' },
  { value: 'SAVING',      label: 'เงินออม',         category: 'ASSET',     subCategory: 'LIQUID' },
  { value: 'EMERGENCY',   label: 'เงินฉุกเฉิน',     category: 'ASSET',     subCategory: 'LIQUID' },
  { value: 'GOAL',        label: 'เป้าหมาย',        category: 'ASSET',     subCategory: 'LIQUID' },
  { value: 'GOAL_SAVING', label: 'เงินมีเป้าหมาย', category: 'ASSET',     subCategory: 'LIQUID' },
  { value: 'FAMILY',      label: 'ครอบครัว',        category: 'ASSET',     subCategory: 'LIQUID' },
  { value: 'STOCK',       label: 'หุ้น',             category: 'ASSET',     subCategory: 'INVESTMENT' },
  { value: 'GOLD',        label: 'ทอง',             category: 'ASSET',     subCategory: 'INVESTMENT' },
  { value: 'INVESTMENT',  label: 'การลงทุน',        category: 'ASSET',     subCategory: 'INVESTMENT' },
  { value: 'LIABILITY',   label: 'หนี้สิน',         category: 'LIABILITY', subCategory: 'NONE' },
];

export const DEFAULT_TRANSACTION_BEHAVIORS: BehaviorOption[] = [
  { value: 'INCOME',            label: 'รายรับ (Income)',                       color: 'text-emerald' },
  { value: 'EXPENSE',           label: 'รายจ่าย (Expense)',                     color: 'text-rose' },
  { value: 'SAVING',            label: 'การออม (Saving)',                       color: 'text-blue-400' },
  { value: 'INVESTMENT',        label: 'การลงทุน (Investment)',                 color: 'text-cyan-400' },
  { value: 'GOAL_SAVING',       label: 'ออมมีเป้าหมาย (Goal Saving)',           color: 'text-indigo-400' },
  { value: 'INTERNAL_TRANSFER', label: 'โอนเงินภายใน (Internal Transfer)',      color: 'text-slate' },
  { value: 'DEBT',              label: 'หนี้สิน (Debt)',                        color: 'text-purple-400' },
  { value: 'LIABILITY_PAYMENT', label: 'ชำระหนี้/บัตรเครดิต (Liability Payment)', color: 'text-amber-400' },
  { value: 'LOAN_BORROW',       label: 'ยืมเงิน (Loan Borrow)',                 color: 'text-orange-400' },
  { value: 'LOAN_REPAY',        label: 'คืนเงิน (Loan Repay)',                  color: 'text-emerald' },
  { value: 'LEND_OUT',          label: 'ให้ยืมเงิน (Lend Out)',                 color: 'text-blue-400' },
  { value: 'LEND_REPAY',        label: 'รับเงินคืน (Lend Repay)',               color: 'text-blue-300' },
  { value: 'BALANCE_ADJUSTMENT', label: 'ปรับยอดบัญชี (Balance Adjustment)',    color: 'text-slate-300' },
];

export const DEFAULT_GOAL_PRIORITIES: LabeledOption[] = [
  { value: 'SECURITY',   label: 'Security (ความปลอดภัย)' },
  { value: 'SHORT_TERM', label: 'Short-Term (ระยะสั้น)' },
  { value: 'LONG_TERM',  label: 'Long-Term (ระยะยาว)' },
  { value: 'NORMAL',     label: 'Normal (ทั่วไป)' },
];

export const DEFAULT_GOAL_COLORS: LabeledOption[] = [
  { value: 'Emerald', label: 'Emerald (เขียวมรกต)' },
  { value: 'Blue',    label: 'Blue (น้ำเงิน)' },
  { value: 'Orange',  label: 'Orange (ส้ม)' },
  { value: 'Rose',    label: 'Rose (แดงกุหลาบ)' },
];

export const DEFAULT_GOAL_STATUSES: LabeledOption[] = [
  { value: 'ACTIVE',    label: 'Active (กำลังดำเนินการ)' },
  { value: 'COMPLETED', label: 'Completed (สำเร็จแล้ว)' },
  { value: 'ARCHIVED',  label: 'Archived (เก็บเข้ากรุ)' },
];

/**
 * Safely merge API dropdown/config option arrays with built-in Thai defaults.
 * - Replaces corrupted (`????` / `\uFFFD`) or empty labels with clean default labels
 * - Preserves extra metadata (category, subCategory, color) from defaults when omitted by API
 * - Appends any newer default options missing from stale DB configs
 * - Never mutates `defaults` or `fromApi`
 */
export function mergeLabeledOptions<T extends LabeledOption>(
  defaults: readonly T[],
  fromApi: unknown
): T[] {
  if (!Array.isArray(fromApi) || fromApi.length === 0) {
    return defaults.map((item) => ({ ...item }));
  }

  const defaultByValue = new Map<string, T>();
  for (const def of defaults) {
    defaultByValue.set(def.value, def);
  }

  const result: T[] = [];
  const seen = new Set<string>();

  for (const raw of fromApi) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const row = raw as Record<string, unknown>;
    if (typeof row.value !== 'string' || !row.value.trim()) continue;
    if (seen.has(row.value)) continue;
    seen.add(row.value);

    const def = defaultByValue.get(row.value);
    if (def) {
      const merged: Record<string, unknown> = { ...def };
      for (const [k, v] of Object.entries(row)) {
        if (v !== null && v !== undefined && k !== 'label') {
          merged[k] = v;
        }
      }
      merged.label = pickLabel(row.label, def.label);
      result.push(merged as T);
    } else {
      result.push({
        ...row,
        value: row.value,
        label: pickLabel(row.label, row.value),
      } as T);
    }
  }

  for (const def of defaults) {
    if (!seen.has(def.value)) {
      result.push({ ...def });
    }
  }

  return result;
}
