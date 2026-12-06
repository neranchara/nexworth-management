export interface MonthlyCashflow {
  month: string;
  income: number;
  expense: number;
  saving: number;
  goalSaving: number;
  invest: number;
  debt: number;
  net: number;
  records: number;
}

export interface GoalTracking {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  percentage: number;
}

export interface Stats {
  summary: {
    viewMode?: 'annual' | 'monthly';
    year?: number;
    month?: number;
    isHistorical?: boolean;
    totalAssets: number;
    totalGoalAssets: number;
    totalLiabilities: number;
    netWorth: number;
    monthlyIncome: number;
    monthlyExpense: number;
    periodIncome?: number;
    periodExpense?: number;
    periodSaving?: number;
    periodGoalSaving?: number;
    periodInvest?: number;
    periodDebt?: number;
    liquidityDangerZone: number;
    liquiditySafeZone: number;
    benchmarks?: {
      savingRateTarget: number;
      investmentRateTarget: number;
      debtRatioTarget: number;
      emergencyMonthsTarget: number;
    };
    cashflowStatus: 'DANGER' | 'WATCH' | 'SAFE';
    savingRate?: number;
    investmentRatio?: number;
    debtRatio?: number;
    emergencyMonths?: number;
    totalOrganizations?: number;
    totalUsers?: number;
    totalTransactions?: number;
    annualIncome?: number;
    annualExpense?: number;
    annualSaving?: number;
    annualGoalSaving?: number;
    annualInvest?: number;
    annualDebt?: number;
    annualNet?: number;
  };
  currency: string;
  monthlyCashflow: MonthlyCashflow[];
  health: {
    score: number;
    status: string;
    metrics: {
      savingRate: number;
      goalRate: number;
      emergencyMonths: number;
      debtRatio: number;
      investmentRatio: number;
    };
    scores: {
      saving: number;
      emergency: number;
      debt: number;
      investment: number;
    };
  };
  goalTracking: GoalTracking[];
  assetsByAccount?: any[];
  liabilitiesByAccount?: any[];
  cashflowAccounts?: { id: string; name: string; balance: number; status: 'DANGER' | 'WATCH' | 'SAFE' }[];
  isSystemAdmin?: boolean;
  recentOrganizations?: any[];
}
