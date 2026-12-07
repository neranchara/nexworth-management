/**
 * NEX-95 (NEX-FEAT-08): Balance Reconciliation & Data Sanitizer Service
 *
 * Single source of truth for reconciling stored Account balances (BOTH Asset.amount and
 * Liability.amount) against the Transaction ledger using the canonical `getAssetMultiplier()`
 * convention, plus detecting & sanitizing anomaly transaction dates outside Safe Zone (1900–2100).
 */

import { prisma } from '../lib/prisma';
import { getAssetMultiplier } from '../constants/transactionConfig.js';
import { maskSensitiveData } from '../utils/maskSensitiveData';

export const SAFE_YEAR_MIN = 1900;
export const SAFE_YEAR_MAX = 2100;
const THAI_BE_OFFSET = 543;
const BALANCE_TOLERANCE = 0.01;

export interface LedgerTransactionLike {
  amount: number;
  direction?: string | null;
  type: {
    behavior: string;
    assetMultiplier?: number | null;
    liabMultiplier?: number | null;
  };
}

export interface DuplicateWarning {
  key: string;
  count: number;
  transactionIds: string[];
}

export interface AccountReconciliationItem {
  accountId: string;
  accountName: string;
  accountType: string;
  bankName: string | null;
  isLiability: boolean;
  isActive: boolean;
  storedBalance: number;
  calculatedBalance: number;
  diff: number;
  isMatch: boolean;
  transactionCount: number;
  duplicateWarnings: DuplicateWarning[];
}

export interface AnomalyDateItem {
  transactionId: string;
  accountId: string;
  accountName: string;
  description: string | null;
  amount: number;
  currentDate: string;
  currentYear: number;
  suggestedDate: string;
  reason: 'BUDDHIST_ERA_OFFSET' | 'OUT_OF_SAFE_RANGE';
}

export interface IntegrityScanReport {
  summary: {
    totalAccounts: number;
    matchedAccounts: number;
    mismatchedAccounts: number;
    anomalyDateCount: number;
    duplicateWarningCount: number;
    totalDriftAmount: number;
  };
  accounts: AccountReconciliationItem[];
  anomalyDates: AnomalyDateItem[];
}

export interface RepairIntegrityInput {
  reason: string;
  repairBalances?: boolean;
  sanitizeDates?: boolean;
  accountIds?: string[];
  transactionIds?: string[];
}

export function round2(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Pure ledger balance recomputation — matches `adjustAccountBalance()` 100% identically
 * for both Asset and Liability accounts.
 */
export function computeLedgerBalance(
  transactions: LedgerTransactionLike[],
  isLiability: boolean
): number {
  let balance = 0;
  for (const tx of transactions) {
    const multiplier = getAssetMultiplier(
      tx.type.behavior,
      isLiability,
      tx.direction,
      tx.type.assetMultiplier,
      tx.type.liabMultiplier
    );
    balance += tx.amount * multiplier;
  }
  return round2(balance);
}

export function isAnomalyDate(date: Date): boolean {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return true;
  const year = date.getUTCFullYear();
  return year < SAFE_YEAR_MIN || year > SAFE_YEAR_MAX;
}

/**
 * Suggests a safe CE date (1900–2100) for an anomaly transaction date:
 * - Thai Buddhist Era range (2443–2643): subtracts 543 years preserving month/day/time
 * - Other garbage years (e.g. Excel serial year 46143 or year 0001): falls back to safe `createdAt`
 */
export function suggestSanitizedDate(
  anomalyDate: Date,
  createdAt: Date
): { suggestedDate: Date; reason: 'BUDDHIST_ERA_OFFSET' | 'OUT_OF_SAFE_RANGE' } {
  const year = anomalyDate.getUTCFullYear();
  if (
    !Number.isNaN(year) &&
    year >= SAFE_YEAR_MIN + THAI_BE_OFFSET &&
    year <= SAFE_YEAR_MAX + THAI_BE_OFFSET
  ) {
    const ceYear = year - THAI_BE_OFFSET;
    const month = anomalyDate.getUTCMonth();
    const maxDay = new Date(Date.UTC(ceYear, month + 1, 0)).getUTCDate();
    const day = Math.min(anomalyDate.getUTCDate(), maxDay);
    return {
      suggestedDate: new Date(
        Date.UTC(
          ceYear,
          month,
          day,
          anomalyDate.getUTCHours(),
          anomalyDate.getUTCMinutes(),
          anomalyDate.getUTCSeconds()
        )
      ),
      reason: 'BUDDHIST_ERA_OFFSET',
    };
  }

  const safeFallback = !isAnomalyDate(createdAt) ? new Date(createdAt.getTime()) : new Date();
  return {
    suggestedDate: safeFallback,
    reason: 'OUT_OF_SAFE_RANGE',
  };
}

/**
 * Read-only dry-run scan of an organization's accounts (Assets + Liabilities) and anomaly dates.
 */
export async function scanOrganizationIntegrity(
  organizationId: string,
  options: { accountId?: string; accountType?: string } = {},
  db: any = prisma
): Promise<IntegrityScanReport> {
  const accounts = await db.account.findMany({
    where: {
      organizationId,
      ...(options.accountId ? { id: options.accountId } : {}),
      ...(options.accountType ? { type: options.accountType } : {}),
    },
    include: {
      asset: true,
      liability: true,
      bank: { select: { name: true } },
    },
    orderBy: { name: 'asc' },
  });

  const accountIds = accounts.map((a: any) => a.id);
  const transactions = accountIds.length
    ? await db.transaction.findMany({
        where: {
          organizationId,
          accountId: { in: accountIds },
        },
        include: {
          type: {
            select: {
              behavior: true,
              assetMultiplier: true,
              liabMultiplier: true,
            },
          },
          linkedTransaction: {
            select: { accountId: true },
          },
        },
        orderBy: { date: 'asc' },
      })
    : [];

  const txByAccount = new Map<string, any[]>();
  for (const tx of transactions) {
    const list = txByAccount.get(tx.accountId) || [];
    list.push(tx);
    txByAccount.set(tx.accountId, list);
  }

  const accountResults: AccountReconciliationItem[] = [];
  const anomalyDates: AnomalyDateItem[] = [];
  let matchedAccounts = 0;
  let mismatchedAccounts = 0;
  let duplicateWarningCount = 0;
  let totalDriftAmount = 0;

  for (const acc of accounts) {
    const isLiability = acc.type === 'LIABILITY';
    const accTxs = txByAccount.get(acc.id) || [];

    const calculatedBalance = computeLedgerBalance(accTxs, isLiability);
    const storedBalance = round2(
      isLiability ? (acc.liability?.amount ?? 0) : (acc.asset?.amount ?? 0)
    );
    const diff = round2(storedBalance - calculatedBalance);
    const isMatch = Math.abs(diff) <= BALANCE_TOLERANCE;

    if (isMatch) {
      matchedAccounts++;
    } else {
      mismatchedAccounts++;
      totalDriftAmount = round2(totalDriftAmount + Math.abs(diff));
    }

    // Duplicate warning detection (distinguishes fanned-out transfers by destination accountId)
    const dupGroups = new Map<string, string[]>();
    for (const tx of accTxs) {
      const txDate = new Date(tx.date);
      if (isAnomalyDate(txDate)) {
        const { suggestedDate, reason } = suggestSanitizedDate(txDate, new Date(tx.createdAt));
        anomalyDates.push({
          transactionId: tx.id,
          accountId: acc.id,
          accountName: acc.name,
          description: tx.description ?? null,
          amount: tx.amount,
          currentDate: txDate.toISOString(),
          currentYear: txDate.getUTCFullYear(),
          suggestedDate: suggestedDate.toISOString(),
          reason,
        });
      }

      const dateKey = Number.isNaN(txDate.getTime()) ? 'invalid' : txDate.toISOString().slice(0, 10);
      const destKey = tx.linkedTransaction?.accountId || 'direct';
      const key = `${dateKey}|${tx.amount}|${tx.direction || ''}|${tx.description || ''}|${destKey}`;
      const ids = dupGroups.get(key) || [];
      ids.push(tx.id);
      dupGroups.set(key, ids);
    }

    const duplicateWarnings: DuplicateWarning[] = [];
    for (const [key, ids] of dupGroups.entries()) {
      if (ids.length > 1) {
        duplicateWarnings.push({ key, count: ids.length, transactionIds: ids });
        duplicateWarningCount++;
      }
    }

    accountResults.push({
      accountId: acc.id,
      accountName: acc.name,
      accountType: acc.type,
      bankName: acc.bank?.name ?? null,
      isLiability,
      isActive: acc.isActive,
      storedBalance,
      calculatedBalance,
      diff,
      isMatch,
      transactionCount: accTxs.length,
      duplicateWarnings,
    });
  }

  return {
    summary: {
      totalAccounts: accountResults.length,
      matchedAccounts,
      mismatchedAccounts,
      anomalyDateCount: anomalyDates.length,
      duplicateWarningCount,
      totalDriftAmount,
    },
    accounts: accountResults,
    anomalyDates,
  };
}

/**
 * Atomic balance reconciliation & anomaly-date sanitizer repair for an organization.
 * Strictly isolated by `organizationId` and writes a traceable masked `AuditLog` entry.
 */
export async function repairOrganizationIntegrity(
  organizationId: string,
  performedBy: string,
  input: RepairIntegrityInput
) {
  const shouldRepairBalances = input.repairBalances !== false;
  const shouldSanitizeDates = input.sanitizeDates !== false;
  const accountIdFilter = input.accountIds?.length ? new Set(input.accountIds) : null;
  const txIdFilter = input.transactionIds?.length ? new Set(input.transactionIds) : null;

  return prisma.$transaction(async (tx) => {
    const beforeReport = await scanOrganizationIntegrity(organizationId, {}, tx);

    const repairedAccounts: Array<{
      accountId: string;
      accountName: string;
      isLiability: boolean;
      previousBalance: number;
      newBalance: number;
    }> = [];

    const sanitizedTransactions: Array<{
      transactionId: string;
      previousDate: string;
      newDate: string;
    }> = [];

    if (shouldRepairBalances) {
      const targets = beforeReport.accounts.filter(
        (acc) => !acc.isMatch && (!accountIdFilter || accountIdFilter.has(acc.accountId))
      );

      for (const item of targets) {
        const dbAcc = await tx.account.findFirst({
          where: { id: item.accountId, organizationId },
          select: { id: true, userId: true },
        });
        if (!dbAcc) continue;

        if (item.isLiability) {
          await tx.liability.upsert({
            where: { accountId: item.accountId },
            update: { amount: item.calculatedBalance },
            create: {
              accountId: item.accountId,
              amount: item.calculatedBalance,
              userId: dbAcc.userId,
              organizationId,
            },
          });
        } else {
          const asset = await tx.asset.upsert({
            where: { accountId: item.accountId },
            update: { amount: item.calculatedBalance },
            create: {
              accountId: item.accountId,
              amount: item.calculatedBalance,
              userId: dbAcc.userId,
              organizationId,
            },
          });
          // Keep GoalAllocations synchronized with reconciled Asset balance
          await tx.goalAllocation.updateMany({
            where: { assetId: asset.id },
            data: { allocatedAmount: item.calculatedBalance },
          });
        }

        repairedAccounts.push({
          accountId: item.accountId,
          accountName: item.accountName,
          isLiability: item.isLiability,
          previousBalance: item.storedBalance,
          newBalance: item.calculatedBalance,
        });
      }
    }

    if (shouldSanitizeDates) {
      const dateTargets = beforeReport.anomalyDates.filter(
        (a) => !txIdFilter || txIdFilter.has(a.transactionId)
      );

      for (const item of dateTargets) {
        const updated = await tx.transaction.updateMany({
          where: { id: item.transactionId, organizationId },
          data: { date: new Date(item.suggestedDate) },
        });
        if (updated.count > 0) {
          sanitizedTransactions.push({
            transactionId: item.transactionId,
            previousDate: item.currentDate,
            newDate: item.suggestedDate,
          });
        }
      }
    }

    if (repairedAccounts.length > 0 || sanitizedTransactions.length > 0) {
      await tx.auditLog.create({
        data: {
          action: 'RECONCILE_BALANCES',
          entity: 'Organization',
          entityId: organizationId,
          organizationId,
          performedBy,
          riskTag: 'ADMIN_REPAIR',
          reason: input.reason,
          oldValue: maskSensitiveData({
            mismatchedAccounts: beforeReport.summary.mismatchedAccounts,
            anomalyDateCount: beforeReport.summary.anomalyDateCount,
            repairedAccounts: repairedAccounts.map((r) => ({
              accountId: r.accountId,
              balance: r.previousBalance,
            })),
            sanitizedTransactions: sanitizedTransactions.map((s) => ({
              transactionId: s.transactionId,
              date: s.previousDate,
            })),
          }),
          newValue: maskSensitiveData({
            repairedAccounts: repairedAccounts.map((r) => ({
              accountId: r.accountId,
              balance: r.newBalance,
            })),
            sanitizedTransactions: sanitizedTransactions.map((s) => ({
              transactionId: s.transactionId,
              date: s.newDate,
            })),
          }),
        },
      });
    }

    const afterReport = await scanOrganizationIntegrity(organizationId, {}, tx);

    return {
      repairedBalancesCount: repairedAccounts.length,
      sanitizedDatesCount: sanitizedTransactions.length,
      repairedAccounts,
      sanitizedTransactions,
      report: afterReport,
    };
  });
}
