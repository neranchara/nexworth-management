import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { LoginPage } from '../../pages/login.page';
import { MasterDataPage } from '../../pages/master-data.page';

const RESOURCES = [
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

test.describe('Balance Reconciliation & Data Sanitizer Headless E2E (NEX-95)', () => {
  const prisma = new PrismaClient();
  let orgId: string;
  let roleId: string;
  let userId: string;
  let email: string;
  let password: string;
  let accAssetId: string;
  let accLiabId: string;
  let txGarbageId: string;
  let txBeId: string;

  test.beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    email = `recon-e2e-${suffix}@nexworth.cc`;
    password = `ReconE2E!${suffix}`;
    const passwordHash = await bcrypt.hash(password, 10);

    const org = await prisma.organization.create({
      data: { name: `ReconcileE2E Org ${suffix}`, isActive: true },
    });
    orgId = org.id;

    const role = await prisma.role.create({
      data: {
        name: 'Admin',
        description: 'E2E Reconcile Admin',
        organizationId: orgId,
        isActive: true,
        permissions: {
          create: RESOURCES.map((resource) => ({
            resource,
            canView: true,
            canCreate: true,
            canUpdate: true,
            canDelete: true,
          })),
        },
      },
    });
    roleId = role.id;

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName: 'Reconcile',
        lastName: 'Admin',
        roleId,
        organizationId: orgId,
        isActive: true,
      },
    });
    userId = user.id;

    const [accAsset, accLiab] = await Promise.all([
      prisma.account.create({
        data: {
          name: 'ออมทรัพย์ Drift E2E',
          type: 'SAVING',
          isPersonal: true,
          isActive: true,
          userId,
          organizationId: orgId,
        },
      }),
      prisma.account.create({
        data: {
          name: 'บัตรเครดิต Drift E2E',
          type: 'LIABILITY',
          isPersonal: true,
          isActive: true,
          userId,
          organizationId: orgId,
        },
      }),
    ]);
    accAssetId = accAsset.id;
    accLiabId = accLiab.id;

    // Intentionally drifted stored balances:
    // Asset stored=99999 vs ledger=50000 (60000 - 10000)
    // Liability stored=12000 vs ledger=5000 (8000 - 3000)
    await Promise.all([
      prisma.asset.create({ data: { accountId: accAssetId, amount: 99999, userId, organizationId: orgId } }),
      prisma.liability.create({ data: { accountId: accLiabId, amount: 12000, userId, organizationId: orgId } }),
    ]);

    const [tInc, tExp, tDebt] = await Promise.all([
      prisma.transactionType.create({
        data: {
          name: 'รายรับ',
          behavior: 'INCOME',
          organizationId: orgId,
          defaultDirection: 'INBOUND',
          assetMultiplier: 1,
          liabMultiplier: -1,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'รายจ่าย',
          behavior: 'EXPENSE',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          assetMultiplier: -1,
          liabMultiplier: 1,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'ชำระหนี้',
          behavior: 'DEBT',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          assetMultiplier: -1,
          liabMultiplier: -1,
        },
      }),
    ]);

    const [cInc, cExp, cDebt] = await Promise.all([
      prisma.transactionCategory.create({ data: { name: 'เงินเดือน', typeId: tInc.id, organizationId: orgId } }),
      prisma.transactionCategory.create({ data: { name: 'ค่าใช้จ่าย', typeId: tExp.id, organizationId: orgId } }),
      prisma.transactionCategory.create({ data: { name: 'จ่ายบัตร', typeId: tDebt.id, organizationId: orgId } }),
    ]);

    const txGarbage = await prisma.transaction.create({
      data: {
        accountId: accAssetId,
        typeId: tInc.id,
        categoryId: cInc.id,
        amount: 60000,
        direction: 'TO',
        description: 'เงินเดือน (ปี 46143)',
        date: new Date(Date.UTC(46143, 0, 10, 10, 0, 0)),
        userId,
        organizationId: orgId,
      },
    });
    txGarbageId = txGarbage.id;

    const txBe = await prisma.transaction.create({
      data: {
        accountId: accAssetId,
        typeId: tExp.id,
        categoryId: cExp.id,
        amount: 10000,
        direction: 'FROM',
        description: 'ค่าใช้จ่าย (พ.ศ. 2569)',
        date: new Date(Date.UTC(2569, 4, 20, 10, 0, 0)),
        userId,
        organizationId: orgId,
      },
    });
    txBeId = txBe.id;

    await prisma.transaction.createMany({
      data: [
        {
          accountId: accLiabId,
          typeId: tExp.id,
          categoryId: cExp.id,
          amount: 8000,
          direction: 'FROM',
          description: 'รูดบัตร E2E',
          date: new Date('2026-06-05T10:00:00.000Z'),
          userId,
          organizationId: orgId,
        },
        {
          accountId: accLiabId,
          typeId: tDebt.id,
          categoryId: cDebt.id,
          amount: 3000,
          direction: 'FROM',
          description: 'ชำระบัตร E2E',
          date: new Date('2026-06-15T10:00:00.000Z'),
          userId,
          organizationId: orgId,
        },
      ],
    });
  });

  test.afterAll(async () => {
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
    await prisma.asset.deleteMany({ where: { organizationId: orgId } });
    await prisma.liability.deleteMany({ where: { organizationId: orgId } });
    await prisma.account.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.role.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.$disconnect();
  });

  test('Admin detects Asset & Liability drifts + anomaly dates on Accounts page and repairs them atomically', async ({ page }) => {
    const loginPage = new LoginPage(page);
    const masterData = new MasterDataPage(page);

    await loginPage.goto();
    await loginPage.login(email, password);
    await masterData.gotoAccounts();

    // Open Reconcile modal -> dry-run scan runs automatically
    const scanRespPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/accounts/reconcile') && r.request().method() === 'GET'
    );
    await page.getByTestId('accounts-list-btn-reconcile').click();
    expect((await scanRespPromise).status()).toBe(200);

    await expect(page.getByTestId('reconcile-modal')).toBeVisible();
    await expect(page.getByTestId('reconcile-stat-mismatched')).toHaveText('2');
    await expect(page.getByTestId('reconcile-stat-anomalies')).toHaveText('2');
    await expect(page.getByTestId(`reconcile-row-${accAssetId}`)).toBeVisible();
    await expect(page.getByTestId(`reconcile-row-${accLiabId}`)).toBeVisible();

    // Repair button disabled until mandatory reason entered
    const repairBtn = page.getByTestId('reconcile-btn-repair');
    await expect(repairBtn).toBeDisabled();

    await page.getByTestId('reconcile-input-reason').fill('E2E atomic balance & date reconciliation');
    await expect(repairBtn).toBeEnabled();

    const repairRespPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/accounts/reconcile') && r.request().method() === 'POST'
    );
    await repairBtn.click();
    expect((await repairRespPromise).status()).toBe(200);

    // Modal immediately refreshes to 0 mismatches / 0 anomalies healthy state
    await expect(page.getByTestId('reconcile-all-healthy')).toBeVisible();
    await expect(page.getByTestId('reconcile-stat-mismatched')).toHaveText('0');
    await expect(page.getByTestId('reconcile-stat-anomalies')).toHaveText('0');

    // Direct PostgreSQL verification
    const [fixedAsset, fixedLiab, fixedBe, fixedGarbage, audit] = await Promise.all([
      prisma.asset.findUnique({ where: { accountId: accAssetId } }),
      prisma.liability.findUnique({ where: { accountId: accLiabId } }),
      prisma.transaction.findUnique({ where: { id: txBeId } }),
      prisma.transaction.findUnique({ where: { id: txGarbageId } }),
      prisma.auditLog.findFirst({
        where: { organizationId: orgId, action: 'RECONCILE_BALANCES' },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    expect(fixedAsset?.amount).toBe(50000);
    expect(fixedLiab?.amount).toBe(5000);
    expect(fixedBe?.date.getUTCFullYear()).toBe(2026);
    expect(fixedGarbage!.date.getUTCFullYear()).toBeGreaterThanOrEqual(1900);
    expect(fixedGarbage!.date.getUTCFullYear()).toBeLessThanOrEqual(2100);
    expect(audit?.reason).toContain('E2E atomic balance');
  });
});
