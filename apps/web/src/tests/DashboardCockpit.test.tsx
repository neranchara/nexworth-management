import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import thMessages from '../../messages/th.json';
import DashboardCockpit from '@/features/dashboard-overview/DashboardCockpit';

const renderCockpit = () =>
  render(
    <NextIntlClientProvider locale="th" messages={thMessages}>
      <DashboardCockpit />
    </NextIntlClientProvider>
  );

const mockFetchDashboardData = vi.fn();
const mockSetFilters = vi.fn();
const mockSetViewMode = vi.fn();
const mockSetWidgetConfig = vi.fn();

let mockStoreState: any;

vi.mock('@/store/dashboardStore', () => ({
  WIDGET_LIST: [
    { key: 'radar', label: 'Health Radar' },
    { key: 'velocity', label: 'Performance Velocity' },
    { key: 'allocation', label: 'Asset Allocation' },
    { key: 'goals', label: 'Financial Goals' },
  ],
  useDashboardStore: () => mockStoreState,
}));

vi.mock('@/store/authStore', () => ({
  useAuthStore: () => ({
    user: { id: 'usr-1', email: 'test@example.com' },
  }),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return ({ children, isOpen, title }: any) => {
      if (isOpen !== undefined) {
        return isOpen ? (
          <div data-testid="mock-modal">
            <h1>{title}</h1>
            {children}
          </div>
        ) : null;
      }
      return <div data-testid="mock-dynamic">Mock Chart</div>;
    };
  },
}));

describe('DashboardCockpit - Header Cleanup, Widgets Gear, Cashflow Strip & Period Filters (NEX-103)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStoreState = {
      stats: {
        summary: {
          viewMode: 'annual',
          year: 2026,
          month: 11,
          netWorth: 235171.77,
          totalAssets: 290785.17,
          totalLiabilities: 55613.4,
          monthlyIncome: 50000,
          monthlyExpense: 20000,
          periodIncome: 500000,
          periodExpense: 200000,
          periodNet: 300000,
          periodSaving: 92500,
          periodInvest: 50000,
          savingRate: 18.5,
          investmentRatio: 10.0,
          debtRatio: 19.1,
          emergencyMonths: 9.9,
          cashflowStatus: 'DANGER',
          liquidityDangerZone: 30000,
          liquiditySafeZone: 70000,
        },
        health: { score: 85, scores: { saving: 20, emergency: 25, debt: 20, investment: 20 } },
        monthlyCashflow: [],
        assetsByAccount: [{ id: 'a1', name: 'ออมทอง', balance: 119500 }],
        cashflowAccounts: [
          { id: 'cf-1', name: 'กสิกร Cashflow', balance: 484.7, status: 'DANGER' },
          { id: 'cf-2', name: 'ไทยพาณิชย์ Cashflow', balance: 1426.2, status: 'DANGER' },
          { id: 'cf-3', name: 'กรุงเทพ Cashflow', balance: 2295, status: 'DANGER' },
        ],
        goalTracking: [],
      },
      isLoading: false,
      fetchDashboardData: mockFetchDashboardData,
      selectedYear: 2026,
      selectedMonth: 11,
      viewMode: 'annual' as const,
      setFilters: mockSetFilters,
      setViewMode: mockSetViewMode,
      widgetConfig: { velocity: true, allocation: true, goals: true, radar: true },
      setWidgetConfig: mockSetWidgetConfig,
    };
  });

  it('does NOT render the removed Add Transaction button', () => {
    renderCockpit();
    expect(screen.queryByTestId('add-transaction-btn')).toBeNull();
  });

  it('renders compact Gear icon for widget configuration without text label and toggles dropdown', () => {
    renderCockpit();

    const gearBtn = screen.getByTestId('dashboard-widgets-btn-toggle');
    expect(gearBtn.textContent?.trim()).toBe('');
    expect(screen.queryByTestId('dashboard-widgets-menu-dropdown')).toBeNull();

    fireEvent.click(gearBtn);
    expect(screen.getByTestId('dashboard-widgets-menu-dropdown')).toBeDefined();

    fireEvent.click(screen.getByTestId('dashboard-widgets-btn-radar'));
    expect(mockSetWidgetConfig).toHaveBeenCalledWith('radar', false);
  });

  it('renders full non-scrolling Cashflow accounts strip with complete names and balances', () => {
    renderCockpit();

    const strip = screen.getByTestId('dashboard-cashflow-strip-container');
    expect(strip).toBeDefined();
    expect(screen.getByText('กสิกร Cashflow')).toBeDefined();
    expect(screen.getByText('ไทยพาณิชย์ Cashflow')).toBeDefined();
    expect(screen.getByText('กรุงเทพ Cashflow')).toBeDefined();
    expect(screen.getByTestId('dashboard-cashflow-list-accounts').className).toContain('flex-wrap');
  });

  it('fetches dashboard data with year, month, and viewMode and updates filters interactively', () => {
    renderCockpit();

    expect(mockFetchDashboardData).toHaveBeenCalledWith(2026, 11, 'annual');

    // Month dropdown hidden in annual mode
    expect(screen.queryByTestId('dashboard-filter-select-month')).toBeNull();

    // Switch year to 2025
    fireEvent.change(screen.getByTestId('dashboard-filter-select-year'), { target: { value: '2025' } });
    expect(mockSetFilters).toHaveBeenCalledWith(2025, 11);

    // Switch viewMode to monthly (must NOT reset month via setFilters)
    fireEvent.click(screen.getByTestId('dashboard-filter-btn-monthly'));
    expect(mockSetViewMode).toHaveBeenCalledWith('monthly');
  });

  it('renders month selector in monthly mode and updates month filter', () => {
    mockStoreState.viewMode = 'monthly';
    mockStoreState.selectedMonth = 4; // May
    renderCockpit();

    expect(mockFetchDashboardData).toHaveBeenCalledWith(2026, 4, 'monthly');

    const monthSelect = screen.getByTestId('dashboard-filter-select-month');
    expect(monthSelect).toBeDefined();

    fireEvent.change(monthSelect, { target: { value: '0' } });
    expect(mockSetFilters).toHaveBeenCalledWith(2026, 0);
  });

  it('displays 2-zone architecture: live balance sheet + period cashflow summary & KPIs with data-testids', () => {
    renderCockpit();

    // Zone 1: Live Balance Sheet
    expect(screen.getByTestId('dashboard-zone-portfolio')).toBeDefined();
    expect(screen.getByTestId('dashboard-live-badge').textContent).toContain('ณ ปัจจุบัน');
    expect(screen.getByTestId('dashboard-metric-value-networth').textContent).toContain('235,171.77');
    expect(screen.getByTestId('dashboard-metric-value-assets').textContent).toContain('290,785.17');
    expect(screen.getByTestId('dashboard-metric-value-liabilities').textContent).toContain('55,613.4');

    // Zone 2: Period Performance (Filter Bar + Cashflow Summary + KPIs)
    expect(screen.getByTestId('dashboard-zone-period')).toBeDefined();
    expect(screen.getByTestId('dashboard-period-value-income').textContent).toContain('500,000');
    expect(screen.getByTestId('dashboard-period-value-expense').textContent).toContain('200,000');
    expect(screen.getByTestId('dashboard-period-value-net').textContent).toContain('+฿300,000');
    expect(screen.getByTestId('dashboard-kpi-card-saving-value').textContent).toBe('18.5%');
    expect(screen.getByTestId('dashboard-kpi-card-investment-value').textContent).toBe('10.0%');
    expect(screen.getByTestId('dashboard-kpi-card-debt-value').textContent).toBe('19.1%');
    expect(screen.getByTestId('dashboard-kpi-card-emergency-value').textContent).toContain('9.9');

    // NEX-105: No nested vertical scrollbar container inside DashboardCockpit
    const root = screen.getByTestId('dashboard-cockpit-root');
    expect(root.className).not.toContain('overflow-y-auto');
    expect(root.className).not.toContain('custom-scrollbar');
  });
});
