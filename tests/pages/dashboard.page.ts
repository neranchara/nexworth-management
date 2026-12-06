import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from './base.page';

export class DashboardPage extends BasePage {
  readonly cockpitRoot: Locator;
  readonly addTransactionBtn: Locator;
  readonly widgetsToggleBtn: Locator;
  readonly widgetsDropdown: Locator;
  readonly zonePortfolio: Locator;
  readonly zonePeriod: Locator;
  readonly liveBadge: Locator;
  readonly cashflowStrip: Locator;
  readonly cashflowList: Locator;
  readonly yearSelect: Locator;
  readonly annualBtn: Locator;
  readonly monthlyBtn: Locator;
  readonly monthSelect: Locator;
  readonly netWorthValue: Locator;
  readonly assetsValue: Locator;
  readonly liabilitiesValue: Locator;
  readonly periodIncomeValue: Locator;
  readonly periodExpenseValue: Locator;
  readonly periodNetValue: Locator;
  readonly savingRateValue: Locator;
  readonly investmentRateValue: Locator;
  readonly emergencyFundValue: Locator;
  readonly velocityCard: Locator;
  readonly radarCard: Locator;

  constructor(page: Page) {
    super(page);
    this.cockpitRoot = page.getByTestId('dashboard-cockpit-root');
    this.addTransactionBtn = page.getByTestId('add-transaction-btn');
    this.widgetsToggleBtn = page.getByTestId('dashboard-widgets-btn-toggle');
    this.widgetsDropdown = page.getByTestId('dashboard-widgets-menu-dropdown');
    this.zonePortfolio = page.getByTestId('dashboard-zone-portfolio');
    this.zonePeriod = page.getByTestId('dashboard-zone-period');
    this.liveBadge = page.getByTestId('dashboard-live-badge');
    this.cashflowStrip = page.getByTestId('dashboard-cashflow-strip-container');
    this.cashflowList = page.getByTestId('dashboard-cashflow-list-accounts');
    this.yearSelect = page.getByTestId('dashboard-filter-select-year');
    this.annualBtn = page.getByTestId('dashboard-filter-btn-annual');
    this.monthlyBtn = page.getByTestId('dashboard-filter-btn-monthly');
    this.monthSelect = page.getByTestId('dashboard-filter-select-month');
    this.netWorthValue = page.getByTestId('dashboard-metric-value-networth');
    this.assetsValue = page.getByTestId('dashboard-metric-value-assets');
    this.liabilitiesValue = page.getByTestId('dashboard-metric-value-liabilities');
    this.periodIncomeValue = page.getByTestId('dashboard-period-value-income');
    this.periodExpenseValue = page.getByTestId('dashboard-period-value-expense');
    this.periodNetValue = page.getByTestId('dashboard-period-value-net');
    this.savingRateValue = page.getByTestId('dashboard-kpi-card-saving-value');
    this.investmentRateValue = page.getByTestId('dashboard-kpi-card-investment-value');
    this.emergencyFundValue = page.getByTestId('dashboard-kpi-card-emergency-value');
    this.velocityCard = page.getByTestId('cockpit-velocity-card');
    this.radarCard = page.getByTestId('cockpit-radar-card');
  }

  async goto() {
    await this.navigateTo('/dashboard');
    await expect(this.netWorthValue).toBeVisible({ timeout: 20000 });
  }

  widgetOptionBtn(key: 'radar' | 'velocity' | 'allocation' | 'goals'): Locator {
    return this.page.getByTestId(`dashboard-widgets-btn-${key}`);
  }

  async selectYear(year: number) {
    const responsePromise = this.page.waitForResponse(
      res => res.url().includes('/api/v1/dashboard/cockpit') && res.url().includes(`year=${year}`) && res.status() === 200
    );
    await this.yearSelect.selectOption(String(year));
    await responsePromise;
  }

  async selectViewMode(mode: 'annual' | 'monthly') {
    const responsePromise = this.page.waitForResponse(
      res => res.url().includes('/api/v1/dashboard/cockpit') && res.url().includes(`viewMode=${mode}`) && res.status() === 200
    );
    if (mode === 'annual') {
      await this.annualBtn.click();
    } else {
      await this.monthlyBtn.click();
    }
    await responsePromise;
  }

  async selectMonth(monthIndex: number) {
    const target = String(monthIndex);
    if ((await this.monthSelect.inputValue()) === target) return;
    const responsePromise = this.page.waitForResponse(
      res => res.url().includes('/api/v1/dashboard/cockpit') && res.url().includes(`month=${monthIndex}`) && res.status() === 200
    );
    await this.monthSelect.selectOption(target);
    await responsePromise;
  }
}
