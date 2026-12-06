// System keys for auto-created internal categories
export const SYSTEM_CATEGORY_KEYS = {
  TRANSFER_IN: 'TRANSFER_IN',
  TRANSFER_OUT: 'TRANSFER_OUT',
  LOAN_BORROW_SYS: 'LOAN_BORROW_SYS',
  LOAN_REPAY_SYS: 'LOAN_REPAY_SYS',
  LEND_OUT_SYS: 'LEND_OUT_SYS',
  LEND_REPAY_SYS: 'LEND_REPAY_SYS',
  LIABILITY_PAYMENT_SYS: 'LIABILITY_PAYMENT_SYS',
  BALANCE_ADJUSTMENT_SYS: 'BALANCE_ADJUSTMENT_SYS',
} as const;

export type SystemCategoryKey = typeof SYSTEM_CATEGORY_KEYS[keyof typeof SYSTEM_CATEGORY_KEYS];

// Fallback metadata for existing orgs without DB metadata (dual-path safety net)
// Keyed by TransactionBehavior enum value
export const BEHAVIOR_METADATA: Record<string, {
  defaultDirection: 'INBOUND' | 'OUTBOUND' | 'NEUTRAL';
  isExpenseLike: boolean;
  cashflowBucket: string | null;
  assetMultiplier: 1 | -1 | 0;
  liabMultiplier: 1 | -1 | 0;
}> = {
  INCOME:            { defaultDirection: 'INBOUND',  isExpenseLike: false, cashflowBucket: 'income',  assetMultiplier:  1, liabMultiplier: -1 },
  EXPENSE:           { defaultDirection: 'OUTBOUND', isExpenseLike: true,  cashflowBucket: 'expense', assetMultiplier: -1, liabMultiplier:  1 },
  SAVING:            { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'saving',  assetMultiplier:  1, liabMultiplier: -1 },
  INVESTMENT:        { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'invest',  assetMultiplier:  1, liabMultiplier: -1 },
  GOAL_SAVING:       { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'saving',  assetMultiplier:  1, liabMultiplier:  0 },
  INTERNAL_TRANSFER: { defaultDirection: 'NEUTRAL',  isExpenseLike: false, cashflowBucket: null,      assetMultiplier:  1, liabMultiplier: -1 },
  DEBT:              { defaultDirection: 'OUTBOUND', isExpenseLike: true,  cashflowBucket: 'debt',    assetMultiplier: -1, liabMultiplier: -1 },
  LOAN_BORROW:       { defaultDirection: 'INBOUND',  isExpenseLike: false, cashflowBucket: 'loan',    assetMultiplier:  1, liabMultiplier:  1 },
  LOAN_REPAY:        { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'loan',    assetMultiplier: -1, liabMultiplier: -1 },
  LEND_OUT:          { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'loan',    assetMultiplier: -1, liabMultiplier: -1 },
  LEND_REPAY:        { defaultDirection: 'INBOUND',  isExpenseLike: false, cashflowBucket: 'loan',    assetMultiplier:  1, liabMultiplier:  1 },
  GOAL:              { defaultDirection: 'NEUTRAL',  isExpenseLike: false, cashflowBucket: null,      assetMultiplier:  1, liabMultiplier:  0 },
  EMERGENCY:         { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'saving',  assetMultiplier:  1, liabMultiplier:  0 },
  LIABILITY_PAYMENT: { defaultDirection: 'OUTBOUND', isExpenseLike: false, cashflowBucket: 'debt',    assetMultiplier: -1, liabMultiplier: -1 },
  // NEX-FEAT-12: the delta itself is already signed (target - current), computed by the caller —
  // both multipliers are +1 so the signed delta applies as-is, on either an asset or a liability account.
  BALANCE_ADJUSTMENT: { defaultDirection: 'NEUTRAL', isExpenseLike: false, cashflowBucket: null, assetMultiplier: 1, liabMultiplier: 1 },
};

// Helper: get direction from type DB field with fallback to BEHAVIOR_METADATA
export function getDirection(behavior: string, dbDirection?: string | null): 'INBOUND' | 'OUTBOUND' | 'NEUTRAL' {
  if (dbDirection) return dbDirection as 'INBOUND' | 'OUTBOUND' | 'NEUTRAL';
  return BEHAVIOR_METADATA[behavior]?.defaultDirection ?? 'NEUTRAL';
}

// Helper: get cashflow bucket from type DB field with fallback
export function getCashflowBucket(behavior: string, dbBucket?: string | null): string | null {
  if (dbBucket !== undefined && dbBucket !== null) return dbBucket;
  return BEHAVIOR_METADATA[behavior]?.cashflowBucket ?? null;
}

// Helper: get asset multiplier from direction or fallback arrays.
// NEX-FEAT-11: dbAssetMultiplier/dbLiabMultiplier come from TransactionType columns — same
// dual-path pattern as getDirection/getCashflowBucket (DB value wins, BEHAVIOR_METADATA is
// the fallback for rows not yet backfilled).
export function getAssetMultiplier(
  behavior: string,
  isLiability: boolean,
  direction?: string | null,
  dbAssetMultiplier?: number | null,
  dbLiabMultiplier?: number | null
): 1 | -1 | 0 {
  // NEX-BUG-11: DEBT (ชำระหนี้) is a repayment category — even in single-leg 'FROM' mode,
  // targeting a liability account means paying it down, not borrowing more. This must be
  // checked before the generic direction shortcut below, which otherwise treats every
  // 'FROM'-on-liability case as new borrowing (+1), which is correct for EXPENSE but wrong for DEBT.
  if (behavior === 'DEBT' && isLiability) return -1;
  if (direction === 'TO') return isLiability ? -1 : 1;
  if (direction === 'FROM') return isLiability ? 1 : -1;
  const dbValue = isLiability ? dbLiabMultiplier : dbAssetMultiplier;
  if (dbValue === 1 || dbValue === -1 || dbValue === 0) return dbValue;
  const meta = BEHAVIOR_METADATA[behavior];
  if (!meta) return 0;
  return isLiability ? meta.liabMultiplier : meta.assetMultiplier;
}

/**
 * NEX-100: Resolves the effective transaction direction when reassigning a transaction
 * to a different TransactionType (e.g. EXPENSE -> INCOME). Linked transfer legs always
 * keep their original FROM/TO direction so transfer pairs never invert.
 */
export function resolveReassignDirection(
  tx: { direction?: string | null; linkedTransactionId?: string | null },
  sourceType: { behavior: string; defaultDirection?: string | null },
  targetType: { behavior: string; defaultDirection?: string | null }
): string | null {
  if (tx.linkedTransactionId) return tx.direction ?? null;
  const srcDir = getDirection(sourceType.behavior, sourceType.defaultDirection);
  const dstDir = getDirection(targetType.behavior, targetType.defaultDirection);
  if (srcDir !== dstDir) {
    if (dstDir === 'INBOUND') return 'TO';
    if (dstDir === 'OUTBOUND') return 'FROM';
  }
  return tx.direction ?? null;
}
