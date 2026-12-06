import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { LoginPage } from '../../pages/login.page';
import { DashboardPage } from '../../pages/dashboard.page';

const E2E_RESOURCES = [
  'dashboard',
  'transactions',
  'accounts',
  'assets',
  'liabilities',
  'categories',
  'types',
  'banks',
  'goals',
  'loans',
];

interface DashboardE2EContext {
  prisma: PrismaClient;
  orgId: string;
  roleId: string;
  userId: string;
  email: string;
  password: string;
  currentYear: number;
  prevYear: number;
}

async function seedDashboardE2EOrg(): Promise<DashboardE2EContext> {
  const prisma = new PrismaClient();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `e2e-dash-${suffix}@nexworth.cc`;
  const password = `NexworthDash!${suffix}`;
  const passwordHash = await bcrypt.hash(password, 10);

  const currentYear = new Date().getFullYear();
  const prevYear = currentYear - 1;

  const org = await prisma.organization.create({
    data: { name: `E2E Dashboard Org ${suffix}`, isActive: true },
  });

  const role = await prisma.role.create({
    data: {
      name: 'E2E Dashboard Admin',
      description: 'Isolated E2E Dashboard Role',
      organizationId: org.id,
      isActive: true,
      permissions: {
        create: E2E_RESOURCES.map(resource => ({
          resource,
          canView: true,
          canCreate: true,
          canUpdate: true,
          canDelete: true,
        })),
      },
    },
  });

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: 'Dash',
      lastName: 'E2E',
      roleId: role.id,
      organizationId: org.id,
      isActive: true,
      liquidityDangerZone: 30000,
      liquiditySafeZone: 70000,
    },
  });

  const [aCf1, aCf2, aCf3, aSav, aInv, aCard] = await Promise.all([
    prisma.account.create({
      data: { name: 'กสิกร Cashflow', type: 'CASHFLOW', tag: 'Cashflow', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'ไทยพาณิชย์ Cashflow', type: 'CASHFLOW', tag: 'Cashflow', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'กรุงเทพ Cashflow', type: 'CASHFLOW', tag: 'Cashflow', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'ออมสิน สำรองครอบครัว', type: 'SAVING', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'Dime พอร์ตหุ้น', type: 'STOCK', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'บัตรเครดิตหลัก', type: 'LIABILITY', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
  ]);

  // Live current balances (Zone 1):
  // cf1=62k, cf2=80k, cf3=2k, sav=88k, inv=60k => Total Assets=292,000, Liab=35,000, Net Worth=257,000
  await Promise.all([
    prisma.asset.create({ data: { accountId: aCf1.id, amount: 62000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aCf2.id, amount: 80000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aCf3.id, amount: 2000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aSav.id, amount: 88000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aInv.id, amount: 60000, userId: user.id, organizationId: org.id } }),
    prisma.liability.create({ data: { accountId: aCard.id, amount: 35000, userId: user.id, organizationId: org.id } }),
  ]);

  const [tInc, tExp, tTr, tAdj] = await Promise.all([
    prisma.transactionType.create({
      data: {
        name: 'รายรับ', behavior: 'INCOME', organizationId: org.id,
        defaultDirection: 'INBOUND', isExpenseLike: false, cashflowBucket: 'income',
        assetMultiplier: 1, liabMultiplier: -1, isActive: true,
      },
    }),
    prisma.transactionType.create({
      data: {
        name: 'รายจ่าย', behavior: 'EXPENSE', organizationId: org.id,
        defaultDirection: 'OUTBOUND', isExpenseLike: true, cashflowBucket: 'expense',
        assetMultiplier: -1, liabMultiplier: 1, isActive: true,
      },
    }),
    prisma.transactionType.create({
      data: {
        name: 'โอนภายใน', behavior: 'INTERNAL_TRANSFER', organizationId: org.id,
        defaultDirection: 'NEUTRAL', isExpenseLike: false, cashflowBucket: null,
        assetMultiplier: 1, liabMultiplier: -1, isActive: true,
      },
    }),
    prisma.transactionType.create({
      data: {
        name: 'ปรับยอดเปิดบัญชี', behavior: 'BALANCE_ADJUSTMENT', organizationId: org.id,
        defaultDirection: 'NEUTRAL', isExpenseLike: false, cashflowBucket: null,
        assetMultiplier: 1, liabMultiplier: 1, isActive: true,
      },
    }),
  ]);

  const [cInc, cExp, cTrOut, cTrIn, cAdj] = await Promise.all([
    prisma.transactionCategory.create({ data: { name: 'เงินเดือน', typeId: tInc.id, organizationId: org.id } }),
    prisma.transactionCategory.create({ data: { name: 'อาหาร', typeId: tExp.id, organizationId: org.id } }),
    prisma.transactionCategory.create({ data: { name: 'โอนออกภายใน', typeId: tTr.id, organizationId: org.id, systemKey: 'TRANSFER_OUT' } }),
    prisma.transactionCategory.create({ data: { name: 'รับโอนภายใน', typeId: tTr.id, organizationId: org.id, systemKey: 'TRANSFER_IN' } }),
    prisma.transactionCategory.create({ data: { name: 'ปรับยอดเปิดบัญชี', typeId: tAdj.id, organizationId: org.id, systemKey: 'BALANCE_ADJUSTMENT_SYS' } }),
  ]);

  // Opening adjustments on Dec 31 of prevYear (must NOT pollute prevYear cashflow)
  await prisma.transaction.createMany({
    data: [
      { accountId: aCf1.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 50000, direction: null, description: 'Opening CF1', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aSav.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 100000, direction: null, description: 'Opening Sav', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aInv.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 50000, direction: null, description: 'Opening Inv', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aCard.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 20000, direction: null, description: 'Opening Card', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
    ],
  });

  // Jan of currentYear: Income 40k, Expense 10k, Save 8k (20%), Invest 10k (25%)
  await prisma.transaction.createMany({
    data: [
      { accountId: aCf1.id, typeId: tInc.id, categoryId: cInc.id, amount: 40000, direction: 'TO', description: 'Salary Jan', date: new Date(Date.UTC(currentYear, 0, 15, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aCf1.id, typeId: tExp.id, categoryId: cExp.id, amount: 10000, direction: 'FROM', description: 'Expense Jan', date: new Date(Date.UTC(currentYear, 0, 18, 12, 0, 0)), userId: user.id, organizationId: org.id },
    ],
  });
  const trJanSavFrom = await prisma.transaction.create({
    data: { accountId: aCf1.id, typeId: tTr.id, categoryId: cTrOut.id, amount: 8000, direction: 'FROM', description: 'Save Jan', date: new Date(Date.UTC(currentYear, 0, 20, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  const trJanSavTo = await prisma.transaction.create({
    data: { accountId: aSav.id, typeId: tTr.id, categoryId: cTrIn.id, amount: 8000, direction: 'TO', description: 'Save Jan', linkedTransactionId: trJanSavFrom.id, date: new Date(Date.UTC(currentYear, 0, 20, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  await prisma.transaction.update({ where: { id: trJanSavFrom.id }, data: { linkedTransactionId: trJanSavTo.id } });

  const trJanInvFrom = await prisma.transaction.create({
    data: { accountId: aCf1.id, typeId: tTr.id, categoryId: cTrOut.id, amount: 10000, direction: 'FROM', description: 'Invest Jan', date: new Date(Date.UTC(currentYear, 0, 22, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  const trJanInvTo = await prisma.transaction.create({
    data: { accountId: aInv.id, typeId: tTr.id, categoryId: cTrIn.id, amount: 10000, direction: 'TO', description: 'Invest Jan', linkedTransactionId: trJanInvFrom.id, date: new Date(Date.UTC(currentYear, 0, 22, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  await prisma.transaction.update({ where: { id: trJanInvFrom.id }, data: { linkedTransactionId: trJanInvTo.id } });

  // May of currentYear: Income 60k into CF2, Card Expense 15k, Linked Withdrawal Sav -> CF2 20k
  await prisma.transaction.createMany({
    data: [
      { accountId: aCf2.id, typeId: tInc.id, categoryId: cInc.id, amount: 60000, direction: 'TO', description: 'Salary May', date: new Date(Date.UTC(currentYear, 4, 5, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aCard.id, typeId: tExp.id, categoryId: cExp.id, amount: 15000, direction: 'FROM', description: 'Card May', date: new Date(Date.UTC(currentYear, 4, 8, 12, 0, 0)), userId: user.id, organizationId: org.id },
    ],
  });
  const trMayFrom = await prisma.transaction.create({
    data: { accountId: aSav.id, typeId: tTr.id, categoryId: cTrOut.id, amount: 20000, direction: 'FROM', description: 'Withdraw May', date: new Date(Date.UTC(currentYear, 4, 10, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  const trMayTo = await prisma.transaction.create({
    data: { accountId: aCf2.id, typeId: tTr.id, categoryId: cTrIn.id, amount: 20000, direction: 'TO', description: 'Withdraw May', linkedTransactionId: trMayFrom.id, date: new Date(Date.UTC(currentYear, 4, 10, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  await prisma.transaction.update({ where: { id: trMayFrom.id }, data: { linkedTransactionId: trMayTo.id } });

  return { prisma, orgId: org.id, roleId: role.id, userId: user.id, email, password, currentYear, prevYear };
}

async function cleanupDashboardE2EOrg(ctx: DashboardE2EContext) {
  const { prisma, orgId, userId, roleId } = ctx;
  await new Promise(res => setTimeout(res, 200));
  await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
  await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
  await prisma.monthlyFinancialSnapshot.deleteMany({ where: { organizationId: orgId } });
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
  await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
  await prisma.asset.deleteMany({ where: { organizationId: orgId } });
  await prisma.liability.deleteMany({ where: { organizationId: orgId } });
  await prisma.account.deleteMany({ where: { organizationId: orgId } });
  await prisma.session.deleteMany({ where: { userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.permission.deleteMany({ where: { roleId } });
  await prisma.role.deleteMany({ where: { id: roleId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.$disconnect();
}

test.describe('Dashboard Overview Headless E2E — 2-Zone Architecture & Period Filters (NEX-103 / NEX-104)', () => {
  let ctx: DashboardE2EContext;

  test.beforeAll(async () => {
    ctx = await seedDashboardE2EOrg();
  });

  test.afterAll(async () => {
    if (ctx) {
      await cleanupDashboardE2EOrg(ctx);
    }
  });

  test('verifies Zone 1 live portfolio (no Add btn, Gear toggle, non-scrolling Cashflow) and Zone 2 period cashflow & pure-flow KPIs', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(ctx.email, ctx.password);

    const dash = new DashboardPage(page);
    await dash.goto();

    // 1. Add Transaction button is removed & no nested vertical scroll container on cockpit root (NEX-105)
    await expect(dash.addTransactionBtn).toHaveCount(0);
    const rootOverflowY = await dash.cockpitRoot.evaluate(el => getComputedStyle(el).overflowY);
    expect(rootOverflowY).not.toBe('auto');
    expect(rootOverflowY).not.toBe('scroll');

    // 2. Compact Gear icon toggles widgets cleanly
    await expect(dash.widgetsToggleBtn).toBeVisible();
    await expect(dash.widgetsToggleBtn).toHaveText('');
    await expect(dash.radarCard).toBeVisible();

    await dash.widgetsToggleBtn.click();
    await expect(dash.widgetsDropdown).toBeVisible();
    await dash.widgetOptionBtn('radar').click();
    await expect(dash.radarCard).toHaveCount(0);

    await dash.widgetOptionBtn('radar').click();
    await expect(dash.radarCard).toBeVisible();
    await dash.widgetsToggleBtn.click();

    // 3. Zone 1: Cashflow Strip displays all 3 accounts in full with ZERO horizontal overflow
    await expect(dash.zonePortfolio).toBeVisible();
    await expect(dash.liveBadge).toBeVisible();
    await expect(dash.cashflowStrip).toBeVisible();
    await expect(dash.cashflowList).toContainText('กสิกร Cashflow');
    await expect(dash.cashflowList).toContainText('ไทยพาณิชย์ Cashflow');
    await expect(dash.cashflowList).toContainText('กรุงเทพ Cashflow');

    const hasHorizontalOverflow = await dash.cashflowList.evaluate(
      el => el.scrollWidth > el.clientWidth + 1
    );
    expect(hasHorizontalOverflow).toBe(false);

    // 4. Default currentYear Annual: Live Balance Sheet + Full-Year Cashflow & Pure-Flow KPIs
    await expect(dash.netWorthValue).toContainText('257,000');
    await expect(dash.assetsValue).toContainText('292,000');
    await expect(dash.liabilitiesValue).toContainText('35,000');
    await expect(dash.periodIncomeValue).toContainText('100,000');
    await expect(dash.periodExpenseValue).toContainText('25,000');
    await expect(dash.periodNetValue).toContainText('+฿75,000');
    await expect(dash.savingRateValue).toHaveText('8.0%');
    await expect(dash.investmentRateValue).toHaveText('10.0%');

    // 5. Switch Year -> prevYear: Zone 1 Live Balance Sheet stays consistent (257k!),
    // while Zone 2 Period Cashflow & pure-flow KPIs update to 0 (no phantom rollbacks / no stock-inflated Invest Rate)
    await dash.selectYear(ctx.prevYear);
    await expect(dash.netWorthValue).toContainText('257,000');
    await expect(dash.periodIncomeValue).toContainText('฿0');
    await expect(dash.periodExpenseValue).toContainText('฿0');
    await expect(dash.periodNetValue).toContainText('฿0');
    await expect(dash.savingRateValue).toHaveText('0.0%');
    await expect(dash.investmentRateValue).toHaveText('0.0%');

    // 6. Switch back to currentYear, Monthly mode, select Jan (0)
    await dash.selectYear(ctx.currentYear);
    await dash.selectViewMode('monthly');
    await expect(dash.monthSelect).toBeVisible();

    await dash.selectMonth(0);
    await expect(dash.netWorthValue).toContainText('257,000');
    await expect(dash.periodIncomeValue).toContainText('40,000');
    await expect(dash.periodExpenseValue).toContainText('10,000');
    await expect(dash.periodNetValue).toContainText('+฿30,000');
    await expect(dash.savingRateValue).toHaveText('20.0%');
    await expect(dash.investmentRateValue).toHaveText('25.0%');

    // 7. Select May (4): Period Cashflow & KPIs switch cleanly to May
    await dash.selectMonth(4);
    await expect(dash.periodIncomeValue).toContainText('60,000');
    await expect(dash.periodExpenseValue).toContainText('15,000');
    await expect(dash.periodNetValue).toContainText('+฿45,000');
    await expect(dash.savingRateValue).toHaveText('0.0%');
    await expect(dash.investmentRateValue).toHaveText('0.0%');

    // 8. Switch back to Annual: month select hides and Period Cashflow/KPIs return to full-year totals
    await dash.selectViewMode('annual');
    await expect(dash.monthSelect).toHaveCount(0);
    await expect(dash.periodIncomeValue).toContainText('100,000');
    await expect(dash.savingRateValue).toHaveText('8.0%');
    await expect(dash.investmentRateValue).toHaveText('10.0%');
  });
});
