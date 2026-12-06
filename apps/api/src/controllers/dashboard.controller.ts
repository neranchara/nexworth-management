import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../lib/prisma';
import { REAL_ASSET_TYPES, LIQUID_TYPES, INVESTMENT_TYPES } from '../constants/accountTypes.js';
import { SYSTEM_ADMIN_EMAIL, SYSTEM_ORG_NAME } from '../constants/systemConfig.js';
import { SYSTEM_CATEGORY_KEYS, getCashflowBucket, getAssetMultiplier } from '../constants/transactionConfig.js';

export const getDashboardStatsHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string, email: string, isSystemAdmin?: boolean, orgName?: string };
    request.log.info({ user: user.email, orgId: user.organizationId }, '🚀 [DEBUG] Dashboard Stats Request Received!');
    const query = request.query as { year?: string, month?: string, viewMode?: string };
    
    const isSystemAdmin = user.isSystemAdmin || user.email === SYSTEM_ADMIN_EMAIL || user.orgName === SYSTEM_ORG_NAME;

    if (isSystemAdmin) {
      // ---------------------------------------------------------
      // System Admin Dashboard Data
      // ---------------------------------------------------------
      const [orgCount, userCount, transactionCount, recentOrgs] = await Promise.all([
        prisma.organization.count(),
        prisma.user.count(),
        prisma.transaction.count(),
        prisma.organization.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: { id: true, name: true, createdAt: true, _count: { select: { users: true } } }
        })
      ]);

      return reply.send({
        isSystemAdmin: true,
        summary: {
          totalOrganizations: orgCount,
          totalUsers: userCount,
          totalTransactions: transactionCount
        },
        recentOrganizations: recentOrgs
      });
    }

    const userSettings = await prisma.user.findUnique({
      where: { id: user.sub },
      select: {
        liquidityDangerZone: true,
        liquiditySafeZone: true,
        savingRateTarget: true,
        investmentRateTarget: true,
        debtRatioTarget: true,
        emergencyMonthsTarget: true,
      }
    });

    const stats = await calculateFinancialStats(
      user.organizationId,
      query.year,
      query.month,
      userSettings as UserSettings | null,
      query.viewMode
    );
    return reply.send(stats);
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

interface UserSettings {
  liquidityDangerZone: number;
  liquiditySafeZone: number;
  savingRateTarget: number;
  investmentRateTarget: number;
  debtRatioTarget: number;
  emergencyMonthsTarget: number;
}

export type DashboardViewMode = 'annual' | 'monthly';

export async function calculateFinancialStats(
  organizationId: string,
  yearStr?: string,
  monthStr?: string,
  userSettings?: UserSettings | null,
  viewModeStr?: string
) {
  const now = new Date();
  const parsedYear = yearStr !== undefined ? parseInt(yearStr, 10) : NaN;
  const currentYear = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
    ? parsedYear
    : now.getFullYear();

  const parsedMonth = monthStr !== undefined ? parseInt(monthStr, 10) : NaN;
  const currentMonth = Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11
    ? parsedMonth
    : now.getMonth();

  const effectiveViewMode: DashboardViewMode =
    viewModeStr === 'annual' ? 'annual'
    : viewModeStr === 'monthly' ? 'monthly'
    : monthStr !== undefined ? 'monthly'
    : 'annual';

  // Period end boundary (year + month inclusive) used for historical point-in-time balances
  const cutoffYear = currentYear;
  const cutoffMonth = effectiveViewMode === 'annual' ? 11 : currentMonth;
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();
  const isHistorical = cutoffYear < nowYear || (cutoffYear === nowYear && cutoffMonth < nowMonth);
  
  const [accountsRaw, transactions, goalsRaw, configRecord] = await Promise.all([
    prisma.account.findMany({ 
      where: { organizationId, isActive: true },
      include: { asset: true, liability: true }
    }),
    prisma.transaction.findMany({ 
      where: { organizationId },
      include: { 
        type: true, 
        category: true,
        account: { select: { id: true, type: true } },
        asset: { include: { account: true } },
        liability: { include: { account: true } }
      }
    }),
    prisma.goal.findMany({
      where: { organizationId },
      include: { allocations: true }
    }),
    prisma.systemConfig.findUnique({
      where: { key: 'ACCOUNT_TYPES' }
    })
  ]);

  const accountTypesMetadata = (configRecord?.value as any) || [];

  let totalRealAssets = 0;
  let totalGoalTarget = 0;
  let totalGoalCollected = 0;
  let investmentAssets = 0;
  let totalLiabilities = 0;
  let liquidAssets = 0;

  const assetsByAccount: any[] = [];
  const liabilitiesByAccount: any[] = [];
  const goalTracking: any[] = [];

  const getTypeMeta = (type: string) => {
    return accountTypesMetadata.find((t: any) => t.value === type);
  };

  // Pre-build account liability classification map for accurate ledger rollback
  const accountIsLiabilityMap = new Map<string, boolean>();
  accountsRaw.forEach(acc => {
    const typeMeta = getTypeMeta(acc.type);
    const isLiab = typeMeta?.category === 'LIABILITY' || acc.type === 'LIABILITY';
    accountIsLiabilityMap.set(acc.id, isLiab);
  });

  // Compute net balance deltas from transactions strictly AFTER the selected period cutoff
  // so rolling back (currentBalance - postCutoffDelta) yields exact point-in-time historical balances.
  const postCutoffDeltaByAccount = new Map<string, number>();
  for (const tx of transactions) {
    if (!tx.type) continue;
    const txDate = new Date(tx.date);
    const txYear = txDate.getFullYear();
    const txMonth = txDate.getMonth();
    const isAfterCutoff = txYear > cutoffYear || (txYear === cutoffYear && txMonth > cutoffMonth);
    if (!isAfterCutoff) continue;

    const targetAccountId = tx.accountId || tx.account?.id || tx.asset?.accountId || tx.liability?.accountId;
    if (!targetAccountId) continue;

    const isLiab = accountIsLiabilityMap.has(targetAccountId)
      ? accountIsLiabilityMap.get(targetAccountId)!
      : (tx.account?.type === 'LIABILITY' || Boolean(tx.liability));

    const multiplier = getAssetMultiplier(
      tx.type.behavior,
      isLiab,
      tx.direction ?? null,
      tx.type.assetMultiplier,
      tx.type.liabMultiplier
    );
    const delta = tx.amount * multiplier;
    if (delta !== 0) {
      postCutoffDeltaByAccount.set(targetAccountId, (postCutoffDeltaByAccount.get(targetAccountId) ?? 0) + delta);
    }
  }

  const round2 = (v: number) => Math.round(v * 100) / 100;
  const historicalBalanceByAccountId = new Map<string, number>();
  const historicalBalanceByAssetId = new Map<string, number>();

  accountsRaw.forEach(acc => {
    const typeMeta = getTypeMeta(acc.type);
    const isLiability = typeMeta?.category === 'LIABILITY' || acc.type === 'LIABILITY';

    const rawCurrentBalance = isLiability ? (acc.liability?.amount ?? 0) : (acc.asset?.amount ?? 0);
    const postCutoffDelta = postCutoffDeltaByAccount.get(acc.id) ?? 0;
    let balance = round2(rawCurrentBalance - postCutoffDelta);
    
    // Absolute threshold validation to convert negative zero (-0) / float dust into exact positive 0
    if (Math.abs(balance) < 0.005) {
      balance = 0;
    }

    historicalBalanceByAccountId.set(acc.id, balance);
    if (acc.asset?.id) {
      historicalBalanceByAssetId.set(acc.asset.id, balance);
    }
    
    const isAsset = typeMeta ? typeMeta.category === 'ASSET' : REAL_ASSET_TYPES.includes(acc.type);
    const isLiquid = typeMeta ? (typeMeta.subCategory === 'LIQUID' || typeMeta.subCategory === 'EMERGENCY' || typeMeta.subCategory === 'GOAL') : LIQUID_TYPES.includes(acc.type);
    const isInvestment = typeMeta ? typeMeta.subCategory === 'INVESTMENT' : INVESTMENT_TYPES.includes(acc.type);

    const shouldIncludeInNetWorth = acc.isPersonal || isInvestment;

    if (isLiability) {
      const absBalance = Math.abs(balance);
      totalLiabilities = round2(totalLiabilities + absBalance);
      if (absBalance !== 0) {
        liabilitiesByAccount.push({ id: acc.id, name: acc.name, type: acc.type, balance: absBalance });
      }
    } else if (isAsset && shouldIncludeInNetWorth) {
      totalRealAssets = round2(totalRealAssets + balance);
      if (isLiquid) liquidAssets = round2(liquidAssets + balance);
      if (isInvestment) investmentAssets = round2(investmentAssets + balance);
      if (balance !== 0) {
        assetsByAccount.push({ id: acc.id, name: acc.name, type: acc.type, tag: acc.tag, balance });
      }
    }
  });

  // Calculate Goals Progress (using point-in-time historical asset balances when linked)
  goalsRaw.forEach(goal => {
    let collected = 0;
    goal.allocations.forEach((alloc: any) => {
      const linkedHistorical = alloc.assetId && historicalBalanceByAssetId.has(alloc.assetId)
        ? historicalBalanceByAssetId.get(alloc.assetId)!
        : alloc.allocatedAmount;
      collected = round2(collected + linkedHistorical);
    });

    totalGoalTarget = round2(totalGoalTarget + goal.targetAmount);
    totalGoalCollected = round2(totalGoalCollected + collected);

    if (goal.status === 'ACTIVE') {
      goalTracking.push({
        id: goal.id,
        name: goal.name,
        currentAmount: collected,
        targetAmount: goal.targetAmount,
        percentage: goal.targetAmount > 0 ? (collected / goal.targetAmount) * 100 : 0,
        color: goal.color
      });
    }
  });

  // Dynamic fallback for Goal type Accounts if no target-based Goals exist
  if (goalTracking.length === 0) {
    accountsRaw.forEach(acc => {
      if (acc.type === 'GOAL' || acc.type === 'GOAL_SAVING') {
        const balance = historicalBalanceByAccountId.get(acc.id) ?? (acc.asset?.amount ?? 0);
        const target = acc.targetAmount || balance || 1;
        goalTracking.push({
          id: acc.id,
          name: acc.name,
          currentAmount: balance,
          targetAmount: target,
          percentage: target > 0 ? (balance / target) * 100 : 0,
          color: 'Blue'
        });
      }
    });
  }

  const netWorth = round2(totalRealAssets - totalLiabilities);

  const monthlyCashflow = Array.from({ length: 12 }, (_, i) => ({
    month: new Date(currentYear, i).toLocaleString('en-US', { month: 'short' }),
    income: 0,
    expense: 0,
    saving: 0,
    goalSaving: 0,
    invest: 0,
    internalLoan: 0,
    debt: 0,
    net: 0,
    records: 0
  }));

  let recentExpenses = 0;

  for (const tx of transactions) {
    if (!tx.type) continue;
    const behavior = tx.type.behavior;
    const catSystemKey = tx.category?.systemKey;

    // NEX-103: Balance sheet opening / reconcile adjustments are never cashflow events
    if (behavior === 'BALANCE_ADJUSTMENT' || catSystemKey === SYSTEM_CATEGORY_KEYS.BALANCE_ADJUSTMENT_SYS) {
      continue;
    }

    const txDate = new Date(tx.date);
    const amount = tx.amount;

    if (txDate.getFullYear() === currentYear) {
      const mIdx = txDate.getMonth();
      const accType = tx.account?.type || tx.asset?.account?.type || tx.liability?.account?.type || 'UNKNOWN';
      const isInternalTransfer = behavior === 'INTERNAL_TRANSFER'
        || catSystemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_IN
        || catSystemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_OUT;
      const isLinkedPair = Boolean(tx.linkedTransactionId);
      const direction = tx.direction ?? null;

      // Use DB cashflowBucket if available, fallback to getCashflowBucket()
      const bucket = getCashflowBucket(behavior, tx.type.cashflowBucket);

      if (!isInternalTransfer) {
        if (bucket === 'income') monthlyCashflow[mIdx].income = round2(monthlyCashflow[mIdx].income + amount);
        else if (bucket === 'expense') monthlyCashflow[mIdx].expense = round2(monthlyCashflow[mIdx].expense + amount);
      }

      if (bucket === 'loan') {
        monthlyCashflow[mIdx].internalLoan = round2(monthlyCashflow[mIdx].internalLoan + amount);
      }

      // NEX-103: Prevent double-counting linked transfer pairs and prevent outbound withdrawals
      // from being miscounted as saving/invest/goal inflows (or credit-card expenses as debt repayments).
      const isPrimaryFlowLeg = isLinkedPair ? direction === 'TO' : direction !== 'FROM';
      const isPureIncomeOrExpense = !isInternalTransfer && (bucket === 'income' || bucket === 'expense');

      if (!isPureIncomeOrExpense) {
        if (isLinkedPair) {
          // For 2-leg transfers, classify ONLY the destination ('TO') leg by target account / bucket
          if (direction === 'TO') {
            if (accType === 'GOAL' || accType === 'GOAL_SAVING' || behavior === 'GOAL_SAVING') {
              monthlyCashflow[mIdx].goalSaving = round2(monthlyCashflow[mIdx].goalSaving + amount);
            } else if (INVESTMENT_TYPES.includes(accType) || bucket === 'invest') {
              monthlyCashflow[mIdx].invest = round2(monthlyCashflow[mIdx].invest + amount);
            } else if (accType === 'LIABILITY' || bucket === 'debt') {
              monthlyCashflow[mIdx].debt = round2(monthlyCashflow[mIdx].debt + amount);
            } else if (accType === 'SAVING' || accType === 'EMERGENCY' || bucket === 'saving') {
              monthlyCashflow[mIdx].saving = round2(monthlyCashflow[mIdx].saving + amount);
            }
          }
        } else {
          // Single-leg non-income/expense transactions
          if (behavior === 'GOAL_SAVING' || ((accType === 'GOAL' || accType === 'GOAL_SAVING') && isPrimaryFlowLeg)) {
            monthlyCashflow[mIdx].goalSaving = round2(monthlyCashflow[mIdx].goalSaving + amount);
          } else if (bucket === 'invest' || (INVESTMENT_TYPES.includes(accType) && isPrimaryFlowLeg && isInternalTransfer)) {
            monthlyCashflow[mIdx].invest = round2(monthlyCashflow[mIdx].invest + amount);
          } else if (bucket === 'debt' || (accType === 'LIABILITY' && isPrimaryFlowLeg && isInternalTransfer)) {
            monthlyCashflow[mIdx].debt = round2(monthlyCashflow[mIdx].debt + amount);
          } else if (bucket === 'saving' || ((accType === 'SAVING' || accType === 'EMERGENCY') && isPrimaryFlowLeg && isInternalTransfer)) {
            monthlyCashflow[mIdx].saving = round2(monthlyCashflow[mIdx].saving + amount);
          }
        }
      }

      monthlyCashflow[mIdx].records += 1;
    }

    if (txDate.getMonth() === currentMonth && txDate.getFullYear() === currentYear) {
      const isInternalTransfer = behavior === 'INTERNAL_TRANSFER'
        || catSystemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_IN
        || catSystemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_OUT;
      const bucket2 = getCashflowBucket(behavior, tx.type.cashflowBucket);
      if (!isInternalTransfer && (bucket2 === 'expense' || bucket2 === 'debt' || bucket2 === 'loan')) {
        recentExpenses = round2(recentExpenses + amount);
      }
    }
  }

  monthlyCashflow.forEach(m => {
    m.net = round2(m.income - (m.expense + m.debt + m.saving + m.goalSaving + m.invest));
  });

  const annualStats = monthlyCashflow.reduce((acc, m) => ({
    income: round2(acc.income + m.income),
    expense: round2(acc.expense + m.expense),
    saving: round2(acc.saving + m.saving),
    goalSaving: round2(acc.goalSaving + m.goalSaving),
    invest: round2(acc.invest + m.invest),
    debt: round2(acc.debt + m.debt),
    net: round2(acc.net + m.net)
  }), { income: 0, expense: 0, saving: 0, goalSaving: 0, invest: 0, debt: 0, net: 0 });

  const savingTarget     = userSettings?.savingRateTarget     ?? 0.20;
  const investTarget     = userSettings?.investmentRateTarget  ?? 0.15;
  const debtTarget       = userSettings?.debtRatioTarget       ?? 0.30;
  const emergencyTarget  = userSettings?.emergencyMonthsTarget ?? 6.0;

  const currentMonthData = monthlyCashflow[currentMonth];
  const periodIncome     = effectiveViewMode === 'annual' ? annualStats.income     : currentMonthData.income;
  const periodExpense    = effectiveViewMode === 'annual' ? annualStats.expense    : currentMonthData.expense;
  const periodSaving     = effectiveViewMode === 'annual' ? annualStats.saving     : currentMonthData.saving;
  const periodGoalSaving = effectiveViewMode === 'annual' ? annualStats.goalSaving : currentMonthData.goalSaving;
  const periodInvest     = effectiveViewMode === 'annual' ? annualStats.invest     : currentMonthData.invest;
  const periodDebt       = effectiveViewMode === 'annual' ? annualStats.debt       : currentMonthData.debt;

  const savingRate = periodIncome > 0 ? (periodSaving / periodIncome) : 0;
  const savingScore = savingTarget > 0 ? Math.min(25, (savingRate / savingTarget) * 25) : 0;
  const goalRate = periodIncome > 0 ? (periodGoalSaving / periodIncome) : 0;

  // NEX-103: Period-accurate monthly expense denominator for Emergency Fund
  let effectiveExpense = 0;
  if (effectiveViewMode === 'annual') {
    const activeExpenseMonths = monthlyCashflow.filter(m => m.expense > 0);
    if (activeExpenseMonths.length > 0) {
      effectiveExpense = annualStats.expense / activeExpenseMonths.length;
    }
  } else {
    if (currentMonthData.expense > 0) {
      effectiveExpense = currentMonthData.expense;
    } else if (recentExpenses > 0) {
      effectiveExpense = recentExpenses;
    } else {
      const ytdExpenseMonths = monthlyCashflow.slice(0, currentMonth + 1).filter(m => m.expense > 0);
      if (ytdExpenseMonths.length > 0) {
        effectiveExpense = ytdExpenseMonths.reduce((sum, m) => sum + m.expense, 0) / ytdExpenseMonths.length;
      }
    }
  }
  const emergencyMonths = effectiveExpense > 0 ? (liquidAssets / effectiveExpense) : 0;
  const emergencyScore = emergencyTarget > 0 ? Math.min(25, (emergencyMonths / emergencyTarget) * 25) : 0;

  const debtRatio = totalRealAssets > 0 ? (totalLiabilities / totalRealAssets) : (totalLiabilities > 0 ? 1 : 0);
  const debtScore = debtTarget > 0 ? Math.max(0, 25 * (1 - (debtRatio / debtTarget))) : 0;

  const globalInvestRatio = totalRealAssets > 0 ? (investmentAssets / totalRealAssets) : 0;
  const periodInvestRatio = periodIncome > 0 ? (periodInvest / periodIncome) : 0;
  const investmentRatio = (globalInvestRatio * 0.7) + (periodInvestRatio * 0.3);
  const investmentScore = investTarget > 0 ? Math.min(25, (investmentRatio / investTarget) * 25) : 0;

  const scores = {
    saving: Number.isFinite(savingScore) ? Math.round(savingScore * 10) / 10 : 0,
    emergency: Number.isFinite(emergencyScore) ? Math.round(emergencyScore * 10) / 10 : 0,
    debt: Number.isFinite(debtScore) ? Math.round(debtScore * 10) / 10 : 0,
    investment: Number.isFinite(investmentScore) ? Math.round(investmentScore * 10) / 10 : 0
  };

  const totalHealthScore = Math.round(scores.saving + scores.emergency + scores.debt + scores.investment) || 0;
  
  let healthStatus = 'Critical';
  if (totalHealthScore >= 90) healthStatus = 'Excellent';
  else if (totalHealthScore >= 75) healthStatus = 'Very Good';
  else if (totalHealthScore >= 60) healthStatus = 'Good';
  else if (totalHealthScore >= 40) healthStatus = 'Risk';

  const dangerZone = userSettings?.liquidityDangerZone ?? 30000;
  const safeZone = userSettings?.liquiditySafeZone ?? 70000;

  const cashflowAccounts = accountsRaw
    .filter(acc => acc.tag === 'Cashflow')
    .map(acc => {
      const balance = historicalBalanceByAccountId.get(acc.id) ?? 0;
      return {
        id: acc.id,
        name: acc.name,
        balance,
        status: balance <= dangerZone ? 'DANGER' as const
          : balance >= safeZone ? 'SAFE' as const
          : 'WATCH' as const
      };
    });

  const periodCashRemaining = round2(periodIncome - periodExpense);

  return {
    currency: '฿',
    summary: {
      viewMode: effectiveViewMode,
      year: currentYear,
      month: currentMonth,
      isHistorical,
      totalAssets: totalRealAssets,
      totalGoalAssets: totalGoalCollected,
      totalGoalTarget,
      totalLiabilities,
      netWorth,
      monthlySaving: currentMonthData.saving,
      monthlyIncome: currentMonthData.income,
      monthlyExpense: currentMonthData.expense,
      periodIncome,
      periodExpense,
      periodSaving,
      periodGoalSaving,
      periodInvest,
      periodDebt,
      liquidityDangerZone: dangerZone,
      liquiditySafeZone: safeZone,
      benchmarks: {
        savingRateTarget:     savingTarget,
        investmentRateTarget: investTarget,
        debtRatioTarget:      debtTarget,
        emergencyMonthsTarget: emergencyTarget,
      },
      cashflowStatus: periodCashRemaining <= dangerZone
        ? 'DANGER'
        : periodCashRemaining >= safeZone
          ? 'SAFE'
          : 'WATCH',
      savingRate: Number.isFinite(savingRate) ? Math.round(savingRate * 1000) / 10 : 0,
      goalRate: Number.isFinite(goalRate) ? Math.round(goalRate * 1000) / 10 : 0,
      debtRatio: Number.isFinite(debtRatio) ? Math.round(debtRatio * 1000) / 10 : 0,
      investmentRatio: Number.isFinite(investmentRatio) ? Math.round(investmentRatio * 1000) / 10 : 0,
      emergencyMonths: Number.isFinite(emergencyMonths) ? Math.round(emergencyMonths * 10) / 10 : 0,
      annualIncome: annualStats.income,
      annualExpense: annualStats.expense,
      annualSaving: annualStats.saving,
      annualGoalSaving: annualStats.goalSaving,
      annualInvest: annualStats.invest,
      annualDebt: annualStats.debt,
      annualNet: annualStats.net
    },
    health: {
      score: totalHealthScore,
      status: healthStatus,
      metrics: {
        savingRate,
        goalRate,
        emergencyMonths: Math.round(emergencyMonths * 100) / 100,
        debtRatio,
        investmentRatio
      },
      scores
    },
    monthlyCashflow,
    assetsByAccount,
    liabilitiesByAccount,
    cashflowAccounts,
    goalTracking
  };
}

/**
 * NEX-901: Summary Aggregator Pattern (Cockpit Handler)
 * Optimized for high-speed delivery of all 5 financial pillars in a single parallel query.
 */
export const getDashboardCockpitHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const query = request.query as { year?: string, month?: string, viewMode?: string };
    
    const userSettings = await prisma.user.findUnique({
      where: { id: user.sub },
      select: {
        liquidityDangerZone: true,
        liquiditySafeZone: true,
        savingRateTarget: true,
        investmentRateTarget: true,
        debtRatioTarget: true,
        emergencyMonthsTarget: true,
      }
    });

    const stats = await calculateFinancialStats(
      user.organizationId,
      query.year,
      query.month,
      userSettings as UserSettings | null,
      query.viewMode
    );
    
    return reply.send(stats);
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};
