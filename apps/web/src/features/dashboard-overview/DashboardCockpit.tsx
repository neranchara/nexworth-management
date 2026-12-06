'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useDashboardStore } from '@/store/dashboardStore';
import GlassCard from '@/components/ui/GlassCard';
import { clsx } from 'clsx';

// Optimized: Dynamic imports for heavy charts
const HealthRadar = dynamic(() => import('../financial-health/HealthRadar'), {
  ssr: false,
  loading: () => <div className="w-full h-full flex items-center justify-center"><div className="w-6 h-6 border-2 border-emerald/20 border-t-emerald rounded-full animate-spin" /></div>
});

const VelocityChart = dynamic(() => import('../financial-velocity/VelocityChart'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-white/5 rounded-lg animate-pulse" />
});

const PortfolioDoughnut = dynamic(() => import('../asset-allocation/PortfolioDoughnut'), {
  ssr: false,
  loading: () => <div className="w-full h-full flex items-center justify-center"><div className="w-4 h-4 border-2 border-slate/20 border-t-slate rounded-full animate-spin" /></div>
});

import {
  TrendingUp,
  Activity,
  Target,
  Wallet,
  CreditCard,
  PiggyBank,
  BarChart3,
  ShieldAlert,
  Ambulance,
  Settings2,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
} from 'lucide-react';

import CashflowHealthWidget from './components/CashflowHealthWidget';
import LiquiditySettingsModal from './components/LiquiditySettingsModal';
import WidgetConfigDropdown from './components/WidgetConfigDropdown';
import KpiCard from './components/KpiCard';
import BenchmarkSettingsModal from './components/BenchmarkSettingsModal';

const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const formatBaht = (value: number) =>
  `฿${value.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;

export default function DashboardCockpit() {
  const t = useTranslations('dashboard');
  const {
    stats,
    isLoading,
    fetchDashboardData,
    selectedYear,
    selectedMonth,
    viewMode,
    setFilters,
    setViewMode,
    widgetConfig,
  } = useDashboardStore();

  const [isLiquidityModalOpen, setIsLiquidityModalOpen] = useState(false);
  const [isBenchmarkModalOpen, setIsBenchmarkModalOpen] = useState(false);

  const handleViewModeChange = (mode: 'annual' | 'monthly') => {
    setViewMode(mode);
  };

  useEffect(() => {
    fetchDashboardData(selectedYear, selectedMonth, viewMode);
  }, [fetchDashboardData, selectedYear, selectedMonth, viewMode]);

  if (isLoading && !stats) {
    return (
      <div className="flex-1 flex flex-col gap-6 animate-pulse">
        <div className="h-10 w-48 bg-white/5 rounded-lg" />
        <div className="grid grid-cols-12 gap-5 flex-1">
          <div className="col-span-12 lg:col-span-4 flex flex-col gap-5">
            <div className="h-40 bg-white/5 rounded-[1.25rem]" />
            <div className="h-24 bg-white/5 rounded-[1.25rem]" />
            <div className="flex-1 bg-white/5 rounded-[1.25rem]" />
          </div>
          <div className="col-span-12 lg:col-span-8 flex flex-col gap-5">
            <div className="flex-1 bg-white/5 rounded-[1.25rem]" />
            <div className="h-28 bg-white/5 rounded-[1.25rem]" />
          </div>
        </div>
      </div>
    );
  }

  // Zone 1: Live Portfolio Snapshot (Balance Sheet)
  const netWorth = stats?.summary?.netWorth || 0;
  const assets = stats?.summary?.totalAssets || 0;
  const liabilities = stats?.summary?.totalLiabilities || 0;

  // Zone 2: Period Performance (Cashflow & KPIs)
  const periodIncome     = stats?.summary?.periodIncome  ?? stats?.summary?.monthlyIncome  ?? 0;
  const periodExpense    = stats?.summary?.periodExpense ?? stats?.summary?.monthlyExpense ?? 0;
  const periodNet        = stats?.summary?.periodNet     ?? (periodIncome - periodExpense);
  const periodSavedAlloc = (stats?.summary?.periodSaving || 0)
    + (stats?.summary?.periodGoalSaving || 0)
    + (stats?.summary?.periodInvest || 0);

  const savingRate   = stats?.summary?.savingRate      || 0;
  const investRatio  = stats?.summary?.investmentRatio || 0;
  const debtRatio    = stats?.summary?.debtRatio       || 0;
  const emergencyMos = stats?.summary?.emergencyMonths || 0;

  const bm = stats?.summary?.benchmarks;
  const savingTarget    = bm?.savingRateTarget      ?? 0.20;
  const investTarget    = bm?.investmentRateTarget  ?? 0.15;
  const debtTarget      = bm?.debtRatioTarget       ?? 0.30;
  const emergencyTarget = bm?.emergencyMonthsTarget ?? 6.0;

  const defaultBenchmarks = {
    savingRateTarget:      savingTarget,
    investmentRateTarget:  investTarget,
    debtRatioTarget:       debtTarget,
    emergencyMonthsTarget: emergencyTarget,
  };

  const allocationData = (stats?.assetsByAccount || [])
    .map((acc) => ({ name: acc.name as string, value: acc.balance as number }))
    .filter((acc) => acc.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const periodLabel = viewMode === 'monthly'
    ? `${MONTHS_TH[selectedMonth] ?? ''} ${selectedYear + 543} (${selectedYear})`
    : `${selectedYear + 543} (${selectedYear})`;

  const showPortfolioWidgets = widgetConfig.allocation || widgetConfig.goals;
  const bothPortfolioWidgets = widgetConfig.allocation && widgetConfig.goals;
  const showPeriodCharts = widgetConfig.velocity || widgetConfig.radar;
  const bothPeriodCharts = widgetConfig.velocity && widgetConfig.radar;

  return (
    <div data-testid="dashboard-cockpit-root" className="flex flex-col gap-4 pb-6">

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ZONE 1 · LIVE PORTFOLIO SNAPSHOT (Balance Sheet · As of Now)   */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <section data-testid="dashboard-zone-portfolio" className="flex flex-col gap-4 shrink-0">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="shrink-0">
            <h2 className="text-2xl font-bold text-white tracking-tight">{t('title')}</h2>
            <p className="text-[10px] text-slate tracking-[0.3em] uppercase font-bold">{t('subtitle')}</p>
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <WidgetConfigDropdown />
          </div>
        </div>

        {/* Full-Width Non-Scrolling Live Cashflow Strip */}
        <CashflowHealthWidget
          remaining={periodNet}
          status={stats?.summary?.cashflowStatus || 'WATCH'}
          onOpenSettings={() => setIsLiquidityModalOpen(true)}
          accounts={stats?.cashflowAccounts}
        />

        {/* Core Balance Sheet Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <GlassCard interactive borderAccent="emerald" className="p-4 flex flex-col justify-between gap-2 group cursor-pointer" data-testid="dashboard-metric-card-networth">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-black text-slate uppercase tracking-[0.2em]">{t('metrics.netWorth')}</span>
              <span data-testid="dashboard-live-badge" className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald bg-emerald/10 border border-emerald/20 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald" />
                {t('liveBadge')}
              </span>
            </div>
            <h3 data-testid="dashboard-metric-value-networth" className="text-2xl sm:text-3xl font-black text-white tracking-tighter">
              {formatBaht(netWorth)}
            </h3>
            <div className="text-[10px] text-emerald font-bold flex items-center gap-1.5">
              <TrendingUp size={12} /><span>{t('metrics.netWorthLabel')}</span>
            </div>
          </GlassCard>

          <GlassCard interactive className="p-4 flex flex-col justify-between gap-2" data-testid="dashboard-metric-card-assets">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black text-slate uppercase tracking-widest">{t('metrics.totalAssets')}</span>
              <Wallet size={14} className="text-emerald/50" />
            </div>
            <p data-testid="dashboard-metric-value-assets" className="text-2xl sm:text-3xl font-black text-white tracking-tighter">
              {formatBaht(assets)}
            </p>
            <p className="text-[9px] text-slate font-bold">{t('metrics.totalAssetsLabel')}</p>
          </GlassCard>

          <GlassCard interactive className="p-4 flex flex-col justify-between gap-2" data-testid="dashboard-metric-card-liabilities">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black text-slate uppercase tracking-widest">{t('metrics.totalLiabilities')}</span>
              <CreditCard size={14} className="text-rose/50" />
            </div>
            <p data-testid="dashboard-metric-value-liabilities" className="text-2xl sm:text-3xl font-black text-rose tracking-tighter">
              {formatBaht(liabilities)}
            </p>
            <p className="text-[9px] text-slate font-bold">{t('metrics.totalLiabilitiesLabel')}</p>
          </GlassCard>
        </div>

        {/* Live Portfolio Breakdown: Asset Allocation + Financial Goals */}
        {showPortfolioWidgets && (
          <div className="grid grid-cols-12 gap-4">
            {widgetConfig.allocation && (
              <GlassCard
                className={clsx('p-4 flex flex-col relative overflow-hidden group h-60', bothPortfolioWidgets ? 'col-span-12 lg:col-span-5' : 'col-span-12')}
                data-testid="cockpit-allocation-card"
              >
                <div className="absolute -right-10 -top-10 w-32 h-32 bg-emerald/5 rounded-full blur-2xl group-hover:bg-emerald/10 transition-colors duration-500 pointer-events-none" />
                <div className="flex justify-between items-center mb-2 z-10 shrink-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[10px] font-black text-slate uppercase tracking-widest">{t('widgets.allocation')}</h3>
                    <span className="text-[8px] font-bold text-slate bg-white/5 border border-white/10 px-1.5 py-0.5 rounded-full">
                      {t('liveBadge')}
                    </span>
                  </div>
                  <span className="text-[9px] text-emerald bg-emerald/10 px-2 py-0.5 rounded-full">Top 5</span>
                </div>
                <div className="flex-1 min-h-0 w-full relative z-10">
                  {allocationData.length > 0
                    ? <PortfolioDoughnut data={allocationData} />
                    : <div className="w-full h-full flex items-center justify-center text-[10px] text-slate font-medium">{t('widgets.noAssetData')}</div>
                  }
                </div>
              </GlassCard>
            )}

            {widgetConfig.goals && (
              <GlassCard
                className={clsx('p-4 flex flex-col relative overflow-hidden group h-60', bothPortfolioWidgets ? 'col-span-12 lg:col-span-7' : 'col-span-12')}
                data-testid="cockpit-goals-card"
              >
                <div className="absolute -right-10 -top-10 w-32 h-32 bg-blue-400/5 rounded-full blur-2xl group-hover:bg-blue-400/10 transition-colors duration-500 pointer-events-none" />
                <div className="flex justify-between items-center mb-3 z-10 shrink-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[10px] font-black text-slate uppercase tracking-widest">{t('widgets.goals')}</h3>
                    <span className="text-[8px] font-bold text-slate bg-white/5 border border-white/10 px-1.5 py-0.5 rounded-full">
                      {t('liveBadge')}
                    </span>
                  </div>
                  <Target size={14} className="text-blue-400" />
                </div>
                <div className="flex-1 flex flex-col gap-3 overflow-y-auto no-scrollbar">
                  {(stats?.goalTracking || []).map((goal) => (
                    <div key={goal.id} className="flex flex-col gap-1.5">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-bold text-white truncate max-w-[200px]">{goal.name}</span>
                        <span className="text-[10px] font-black text-blue-400">{Math.round(goal.percentage)}%</span>
                      </div>
                      <div className="w-full bg-navy/50 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.4)] transition-all duration-1000"
                          style={{ width: `${Math.min(goal.percentage, 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {(stats?.goalTracking || []).length === 0 && (
                    <div className="flex-1 flex flex-col items-center justify-center text-center opacity-50">
                      <p className="text-[9px] text-slate font-bold uppercase">{t('widgets.noGoals')}</p>
                    </div>
                  )}
                </div>
              </GlassCard>
            )}
          </div>
        )}
      </section>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ZONE 2 · PERIOD PERFORMANCE (Cashflow & KPIs · Period Filtered) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <section data-testid="dashboard-zone-period" className="flex flex-col gap-4 pt-3 border-t border-white/10 shrink-0">
        {/* Period Section Header + Filter Controls */}
        <div
          data-testid="dashboard-period-filter-bar"
          className="flex items-center justify-between gap-4 flex-wrap"
        >
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-base font-black text-white tracking-tight">{t('zones.periodTitle')}</h3>
              <span
                data-testid="dashboard-period-badge"
                className="text-[10px] font-black text-emerald bg-emerald/10 border border-emerald/20 px-2.5 py-0.5 rounded-full"
              >
                {periodLabel}
              </span>
            </div>
            <p className="text-[10px] text-slate font-medium">{t('zones.periodSubtitle')}</p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap justify-end">
            <select
              data-testid="dashboard-filter-select-year"
              aria-label="Filter year"
              value={selectedYear}
              onChange={(e) => setFilters(Number(e.target.value), selectedMonth)}
              className="px-3 py-1.5 bg-white/5 rounded-lg border border-white/10 text-[10px] font-black text-emerald uppercase tracking-widest outline-none focus:border-emerald/50 cursor-pointer transition-all hover:bg-white/10"
            >
              {Array.from({ length: 11 }, (_, i) => i).map(offset => {
                const year = new Date().getFullYear() - offset;
                return <option key={year} value={year} className="bg-navy text-white">{year + 543} ({year})</option>;
              })}
            </select>

            <div
              data-testid="dashboard-filter-toggle-viewmode"
              className="flex bg-white/5 border border-white/10 rounded-lg p-0.5"
            >
              {(['annual', 'monthly'] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  data-testid={`dashboard-filter-btn-${mode}`}
                  onClick={() => handleViewModeChange(mode)}
                  className={clsx(
                    'px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-md transition-all',
                    viewMode === mode ? 'bg-emerald/20 text-emerald' : 'text-slate hover:text-white'
                  )}
                >
                  {mode === 'annual' ? t('viewAnnual') : t('viewMonthly')}
                </button>
              ))}
            </div>

            {viewMode === 'monthly' && (
              <select
                data-testid="dashboard-filter-select-month"
                aria-label="Filter month"
                value={selectedMonth}
                onChange={(e) => setFilters(selectedYear, Number(e.target.value))}
                className="px-3 py-1.5 bg-white/5 rounded-lg border border-white/10 text-[10px] font-black text-blue-400 uppercase tracking-widest outline-none focus:border-blue-400/50 cursor-pointer transition-all hover:bg-white/10"
              >
                {MONTHS_TH.map((m, i) => (
                  <option key={i} value={i} className="bg-navy text-white">{m}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Period Cashflow Summary Cards (Income / Expense / Net Cashflow) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <GlassCard className="p-3.5 flex flex-col justify-between gap-1.5" data-testid="dashboard-period-card-income">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black text-slate uppercase tracking-widest">{t('period.income')}</span>
              <ArrowDownLeft size={14} className="text-emerald" />
            </div>
            <p data-testid="dashboard-period-value-income" className="text-2xl font-black text-emerald tracking-tighter">
              {formatBaht(periodIncome)}
            </p>
          </GlassCard>

          <GlassCard className="p-3.5 flex flex-col justify-between gap-1.5" data-testid="dashboard-period-card-expense">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black text-slate uppercase tracking-widest">{t('period.expense')}</span>
              <ArrowUpRight size={14} className="text-rose" />
            </div>
            <p data-testid="dashboard-period-value-expense" className="text-2xl font-black text-rose tracking-tighter">
              {formatBaht(periodExpense)}
            </p>
          </GlassCard>

          <GlassCard className="p-3.5 flex flex-col justify-between gap-1.5" data-testid="dashboard-period-card-net">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black text-slate uppercase tracking-widest">{t('period.net')}</span>
              <Scale size={14} className={periodNet >= 0 ? 'text-emerald/80' : 'text-rose/80'} />
            </div>
            <p
              data-testid="dashboard-period-value-net"
              className={clsx('text-2xl font-black tracking-tighter', periodNet >= 0 ? 'text-white' : 'text-rose')}
            >
              {periodNet > 0 ? `+${formatBaht(periodNet)}` : formatBaht(periodNet)}
            </p>
            <p className="text-[9px] text-slate font-bold">
              {periodSavedAlloc > 0
                ? `${t('period.savedInvested')}: ${formatBaht(periodSavedAlloc)}`
                : t('period.netHint')}
            </p>
          </GlassCard>
        </div>

        {/* Financial Health KPIs */}
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-black text-slate uppercase tracking-[0.2em]">{t('kpi.header')}</span>
          <button
            type="button"
            data-testid="dashboard-kpi-btn-benchmark"
            onClick={() => setIsBenchmarkModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[8px] font-black text-slate uppercase tracking-widest bg-white/5 border border-white/5 rounded-lg hover:text-white hover:bg-white/10 transition-all"
          >
            <Settings2 size={10} />
            {t('setBenchmark')}
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 -mt-2">
          <KpiCard
            testId="dashboard-kpi-card-saving"
            label={t('kpi.savingRate')}
            value={`${savingRate.toFixed(1)}%`}
            target={`${t('kpi.targetPrefix')} ≥ ${(savingTarget * 100).toFixed(0)}%`}
            status={savingRate >= savingTarget * 100 ? 'good' : savingRate >= savingTarget * 50 ? 'warning' : 'danger'}
            icon={<PiggyBank size={16} />}
          />
          <KpiCard
            testId="dashboard-kpi-card-investment"
            label={t('kpi.investmentRate')}
            value={`${investRatio.toFixed(1)}%`}
            target={`${t('kpi.targetPrefix')} ≥ ${(investTarget * 100).toFixed(0)}%`}
            status={investRatio >= investTarget * 100 ? 'good' : investRatio >= investTarget * 50 ? 'warning' : 'danger'}
            icon={<BarChart3 size={16} />}
          />
          <KpiCard
            testId="dashboard-kpi-card-debt"
            label={t('kpi.debtRatio')}
            badge={t('liveBadge')}
            value={`${debtRatio.toFixed(1)}%`}
            target={`${t('kpi.targetPrefix')} ≤ ${(debtTarget * 100).toFixed(0)}%`}
            status={debtRatio <= debtTarget * 100 ? 'good' : debtRatio <= debtTarget * 150 ? 'warning' : 'danger'}
            icon={<ShieldAlert size={16} />}
            higherIsBetter={false}
          />
          <KpiCard
            testId="dashboard-kpi-card-emergency"
            label={t('kpi.emergencyFund')}
            value={`${emergencyMos.toFixed(1)} ${t('kpi.months')}`}
            target={`${t('kpi.targetPrefix')} ≥ ${emergencyTarget.toFixed(0)} ${t('kpi.months')}`}
            status={emergencyMos >= emergencyTarget ? 'good' : emergencyMos >= emergencyTarget / 2 ? 'warning' : 'danger'}
            icon={<Ambulance size={16} />}
          />
        </div>

        {/* Period Charts: Performance Velocity + Capital Health Radar */}
        {showPeriodCharts && (
          <div className="grid grid-cols-12 gap-4">
            {widgetConfig.velocity && (
              <GlassCard
                interactive
                className={clsx('p-5 flex flex-col h-64', bothPeriodCharts ? 'col-span-12 lg:col-span-8' : 'col-span-12')}
                data-testid="cockpit-velocity-card"
              >
                <div className="flex justify-between items-center mb-3 shrink-0">
                  <div>
                    <h3 className="text-sm font-black text-white uppercase tracking-widest">{t('widgets.velocity')}</h3>
                    <p className="text-[9px] text-slate mt-0.5 uppercase tracking-tighter">{t('widgets.velocitySubtitle')}</p>
                  </div>
                  <div className="flex flex-wrap gap-3 justify-end">
                    <span className="text-[9px] font-bold flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald" /> {t('widgets.income')}</span>
                    <span className="text-[9px] font-bold flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-white/10" /> {t('widgets.expense')}</span>
                    <span className="text-[9px] font-bold flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-400" /> {t('widgets.saving')}</span>
                    <span className="text-[9px] font-bold flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-purple-400" /> {t('widgets.invest')}</span>
                  </div>
                </div>
                <div className="flex-1 min-h-0">
                  <VelocityChart
                    data={stats?.monthlyCashflow || []}
                    highlightedMonth={viewMode === 'monthly' ? selectedMonth : null}
                  />
                </div>
              </GlassCard>
            )}

            {widgetConfig.radar && (
              <GlassCard
                interactive
                className={clsx('p-4 flex flex-col items-center h-64', bothPeriodCharts ? 'col-span-12 lg:col-span-4' : 'col-span-12')}
                data-testid="cockpit-radar-card"
              >
                <div className="w-full flex items-center justify-between mb-2 shrink-0">
                  <h3 className="text-[10px] font-black text-slate uppercase tracking-widest">{t('widgets.radar')}</h3>
                  <Activity size={14} className="text-emerald animate-pulse" />
                </div>
                <div className="relative w-full flex-1 min-h-0">
                  <HealthRadar scores={stats?.health?.scores || { saving: 0, emergency: 0, debt: 0, investment: 0 }} />
                </div>
                <div className="w-full pt-3 border-t border-white/5 flex justify-between items-center shrink-0">
                  <span className="text-[9px] font-bold text-slate uppercase">{t('widgets.systemScore')}</span>
                  <span data-testid="dashboard-radar-value-score" className="text-xl font-black text-emerald">
                    {stats?.health?.score || 0}<span className="text-[10px] text-slate-500 ml-1">pts</span>
                  </span>
                </div>
              </GlassCard>
            )}
          </div>
        )}
      </section>

      {/* Liquidity Settings Modal */}
      <LiquiditySettingsModal
        isOpen={isLiquidityModalOpen}
        onClose={() => setIsLiquidityModalOpen(false)}
        initialDanger={stats?.summary?.liquidityDangerZone || 30000}
        initialSafe={stats?.summary?.liquiditySafeZone || 70000}
        onSaveSuccess={() => fetchDashboardData()}
      />
      {/* Benchmark Settings Modal */}
      <BenchmarkSettingsModal
        isOpen={isBenchmarkModalOpen}
        onClose={() => setIsBenchmarkModalOpen(false)}
        initialBenchmarks={defaultBenchmarks}
        onSaveSuccess={() => fetchDashboardData()}
      />
    </div>
  );
}
