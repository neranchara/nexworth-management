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

  const [aCf1, aCf2, aCf3, aSav, aCard] = await Promise.all([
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
      data: { name: 'บัตรเครดิตหลัก', type: 'LIABILITY', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
  ]);

  // Final end-of-May (currentYear) balances matching the full ledger below:
  // cf1: 50,000 + 40,000 - 10,000 - 8,000 = 72,000
  // cf2: 0 + 60,000 + 20,000 = 80,000
  // cf3: 2,000 (unchanged since prevYear)
  // sav: 100,000 + 8,000 - 20,000 = 88,000
  // card: 20,000 + 15,000 = 35,000
  // Current totals: Assets = 242,000, Liab = 35,000, Net Worth = 207,000
  // Jan totals:     Assets = 182,000, Liab = 20,000, Net Worth = 162,000
  // prevYear total: Assets = 152,000, Liab = 20,000, Net Worth = 132,000
  await Promise.all([
    prisma.asset.create({ data: { accountId: aCf1.id, amount: 72000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aCf2.id, amount: 80000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aCf3.id, amount: 2000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aSav.id, amount: 88000, userId: user.id, organizationId: org.id } }),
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

  // Opening adjustments on Dec 31 of prevYear
  await prisma.transaction.createMany({
    data: [
      { accountId: aCf1.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 50000, direction: null, description: 'Opening CF1', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aCf3.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 2000, direction: null, description: 'Opening CF3', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aSav.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 100000, direction: null, description: 'Opening Sav', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aCard.id, typeId: tAdj.id, categoryId: cAdj.id, amount: 20000, direction: null, description: 'Opening Card', date: new Date(Date.UTC(prevYear, 11, 31, 12, 0, 0)), userId: user.id, organizationId: org.id },
    ],
  });

  // Jan of currentYear: Income 40k, Expense 10k, Linked Transfer CF1 -> Sav 8k
  await prisma.transaction.createMany({
    data: [
      { accountId: aCf1.id, typeId: tInc.id, categoryId: cInc.id, amount: 40000, direction: 'TO', description: 'Salary Jan', date: new Date(Date.UTC(currentYear, 0, 15, 12, 0, 0)), userId: user.id, organizationId: org.id },
      { accountId: aCf1.id, typeId: tExp.id, categoryId: cExp.id, amount: 10000, direction: 'FROM', description: 'Expense Jan', date: new Date(Date.UTC(currentYear, 0, 18, 12, 0, 0)), userId: user.id, organizationId: org.id },
    ],
  });
  const trJanFrom = await prisma.transaction.create({
    data: { accountId: aCf1.id, typeId: tTr.id, categoryId: cTrOut.id, amount: 8000, direction: 'FROM', description: 'Save Jan', date: new Date(Date.UTC(currentYear, 0, 20, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  const trJanTo = await prisma.transaction.create({
    data: { accountId: aSav.id, typeId: tTr.id, categoryId: cTrIn.id, amount: 8000, direction: 'TO', description: 'Save Jan', linkedTransactionId: trJanFrom.id, date: new Date(Date.UTC(currentYear, 0, 20, 12, 0, 0)), userId: user.id, organizationId: org.id },
  });
  await prisma.transaction.update({ where: { id: trJanFrom.id }, data: { linkedTransactionId: trJanTo.id } });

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

test.describe('Dashboard Overview Headless E2E — UX Cleanup & Period Filters (NEX-103)', () => {
  let ctx: DashboardE2EContext;

  test.beforeAll(async () => {
    ctx = await seedDashboardE2EOrg();
  });

  test.afterAll(async () => {
    if (ctx) {
      await cleanupDashboardE2EOrg(ctx);
    }
  });

  test('verifies removed Add button, Gear widgets toggle, non-scrolling full Cashflow strip, and working Year/Annual/Monthly filters', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(ctx.email, ctx.password);

    const dash = new DashboardPage(page);
    await dash.goto();

    // 1. Add Transaction button is removed from Dashboard header
    await expect(dash.addTransactionBtn).toHaveCount(0);

    // 2. Compact Gear icon replaces "WIDGETS 4" and toggles widgets
    await expect(dash.widgetsToggleBtn).toBeVisible();
    await expect(dash.widgetsToggleBtn).toHaveText('');
    await expect(dash.radarCard).toBeVisible();

    await dash.widgetsToggleBtn.click();
    await expect(dash.widgetsDropdown).toBeVisible();
    await dash.widgetOptionBtn('radar').click();
    await expect(dash.radarCard).toHaveCount(0);

    // Restore radar widget
    await dash.widgetOptionBtn('radar').click();
    await expect(dash.radarCard).toBeVisible();
    await dash.widgetsToggleBtn.click();

    // 3. Cashflow Health Strip displays all 3 accounts in full with ZERO horizontal scroll
    await expect(dash.cashflowStrip).toBeVisible();
    await expect(dash.cashflowList).toContainText('กสิกร Cashflow');
    await expect(dash.cashflowList).toContainText('ไทยพาณิชย์ Cashflow');
    await expect(dash.cashflowList).toContainText('กรุงเทพ Cashflow');

    const hasHorizontalOverflow = await dash.cashflowList.evaluate(
      el => el.scrollWidth > el.clientWidth + 1
    );
    expect(hasHorizontalOverflow).toBe(false);

    // 4. Default currentYear Annual numbers
    await expect(dash.netWorthValue).toContainText('207,000');
    await expect(dash.assetsValue).toContainText('242,000');
    await expect(dash.liabilitiesValue).toContainText('35,000');
    await expect(dash.savingRateValue).toHaveText('8.0%');

    // 5. Switch Year -> prevYear: balances & Net Worth update historically
    await dash.selectYear(ctx.prevYear);
    await expect(dash.netWorthValue).toContainText('132,000');
    await expect(dash.assetsValue).toContainText('152,000');
    await expect(dash.liabilitiesValue).toContainText('20,000');

    // 6. Switch back to currentYear, switch to Monthly mode, select Jan (0)
    await dash.selectYear(ctx.currentYear);
    await dash.selectViewMode('monthly');
    await expect(dash.monthSelect).toBeVisible();

    await dash.selectMonth(0);
    await expect(dash.netWorthValue).toContainText('162,000');
    await expect(dash.assetsValue).toContainText('182,000');
    await expect(dash.liabilitiesValue).toContainText('20,000');
    await expect(dash.savingRateValue).toHaveText('20.0%');

    // 7. Select May (4): numbers update to May closing balances & 0.0% monthly saving rate
    await dash.selectMonth(4);
    await expect(dash.netWorthValue).toContainText('207,000');
    await expect(dash.assetsValue).toContainText('242,000');
    await expect(dash.liabilitiesValue).toContainText('35,000');
    await expect(dash.savingRateValue).toHaveText('0.0%');

    // 8. Switch back to Annual: month dropdown hides and Saving Rate switches back to 8.0%
    await dash.selectViewMode('annual');
    await expect(dash.monthSelect).toHaveCount(0);
    await expect(dash.savingRateValue).toHaveText('8.0%');
  });
});
