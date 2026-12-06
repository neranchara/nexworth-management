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

test.describe('Master Data Headless E2E — Active/Inactive, Counts & Reassign (NEX-100)', () => {
  const prisma = new PrismaClient();
  let orgId: string;
  let roleId: string;
  let userId: string;
  let email: string;
  let password: string;

  let bankActiveId: string;
  let bankToggleId: string;
  let accPrimaryId: string;
  let accTargetId: string;
  let typeMainId: string;
  let typeAltId: string;
  let catFoodId: string;
  let catTravelId: string;
  let seededTxId: string;

  test.beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    email = `md-e2e-${suffix}@nexworth.cc`;
    password = `MasterE2E!${suffix}`;
    const passwordHash = await bcrypt.hash(password, 10);

    const org = await prisma.organization.create({
      data: { name: `MasterData E2E Org ${suffix}`, isActive: true },
    });
    orgId = org.id;

    // Role MUST be named 'Admin' so /dashboard/types Admin check & requireRole(['Admin']) pass
    const role = await prisma.role.create({
      data: {
        name: 'Admin',
        description: 'E2E Master Data Admin',
        organizationId: orgId,
        isActive: true,
        permissions: {
          create: RESOURCES.map(resource => ({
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
        firstName: 'Master',
        lastName: 'Admin',
        roleId,
        organizationId: orgId,
        isActive: true,
      },
    });
    userId = user.id;

    const [bKbk, bBbl] = await Promise.all([
      prisma.bank.create({ data: { code: 'KBK', name: 'กสิกร E2E', color: '#00A950', isActive: true, organizationId: orgId } }),
      prisma.bank.create({ data: { code: 'BBL', name: 'กรุงเทพ E2E', color: '#0047AB', isActive: true, organizationId: orgId } }),
    ]);
    bankActiveId = bKbk.id;
    bankToggleId = bBbl.id;

    const [aPrimary, aTarget] = await Promise.all([
      prisma.account.create({
        data: { name: 'บัญชีหลัก E2E', type: 'BANK', bankId: bankActiveId, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'บัญชีปลายทาง E2E', type: 'SAVING', bankId: bankActiveId, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
    ]);
    accPrimaryId = aPrimary.id;
    accTargetId = aTarget.id;

    const [assetPrimary] = await Promise.all([
      prisma.asset.create({ data: { accountId: accPrimaryId, amount: 9000, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accTargetId, amount: 5000, userId, organizationId: orgId } }),
    ]);

    const [tMain, tAlt] = await Promise.all([
      prisma.transactionType.create({
        data: {
          name: 'รายจ่ายหลัก E2E',
          behavior: 'EXPENSE',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          isExpenseLike: true,
          cashflowBucket: 'expense',
          assetMultiplier: -1,
          liabMultiplier: 1,
          isActive: true,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'รายจ่ายสำรอง E2E',
          behavior: 'EXPENSE',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          isExpenseLike: true,
          cashflowBucket: 'expense',
          assetMultiplier: -1,
          liabMultiplier: 1,
          isActive: true,
        },
      }),
    ]);
    typeMainId = tMain.id;
    typeAltId = tAlt.id;

    const [cFood, cTravel] = await Promise.all([
      prisma.transactionCategory.create({ data: { name: 'อาหาร E2E', typeId: typeMainId, organizationId: orgId, isActive: true } }),
      prisma.transactionCategory.create({ data: { name: 'เดินทาง E2E', typeId: typeMainId, organizationId: orgId, isActive: true } }),
    ]);
    catFoodId = cFood.id;
    catTravelId = cTravel.id;

    const tx = await prisma.transaction.create({
      data: {
        organizationId: orgId,
        userId,
        accountId: accPrimaryId,
        assetId: assetPrimary.id,
        categoryId: catFoodId,
        typeId: typeMainId,
        amount: 1000,
        direction: 'FROM',
        description: 'ค่าอาหารทดสอบย้าย E2E',
        date: new Date(),
        transactionType: 'EXPENSE',
      },
    });
    seededTxId = tx.id;
  });

  test.afterAll(async () => {
    await new Promise(res => setTimeout(res, 200));

    await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.loan.deleteMany({ where: { organizationId: orgId } });
    await prisma.financialRecord.deleteMany({ where: { organizationId: orgId } });
    await prisma.monthlyFinancialSnapshot.deleteMany({ where: { organizationId: orgId } });
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
    await prisma.asset.deleteMany({ where: { organizationId: orgId } });
    await prisma.liability.deleteMany({ where: { organizationId: orgId } });
    await prisma.account.deleteMany({ where: { organizationId: orgId } });
    await prisma.bank.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.permission.deleteMany({ where: { roleId } });
    await prisma.role.deleteMany({ where: { id: roleId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.$disconnect();
  });

  test('verifies Bank/Type Active-Inactive toggles, dropdown filtering, item counts, and safe Reassign across Categories, Types, and Accounts', async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(email, password);

    const mdPage = new MasterDataPage(page);

    // 1. Banks: verify account count (KBK=2, BBL=0) and toggle BBL to Inactive
    await mdPage.gotoBanks();
    await expect(mdPage.bankAccountsCount('KBK')).toContainText('2');
    await expect(mdPage.bankAccountsCount('BBL')).toContainText('0');

    const toggleBankResp = page.waitForResponse(
      r => r.url().includes(`/api/v1/banks/${bankToggleId}`) && r.request().method() === 'PUT'
    );
    await mdPage.bankToggleActiveButton('BBL').click();
    expect((await toggleBankResp).status()).toBe(200);
    await expect(mdPage.bankToggleActiveButton('BBL')).toContainText(/ปิดใช้งาน|Inactive/i);

    // Verify inactive bank (BBL) is filtered out when adding a new Account
    await mdPage.gotoAccounts();
    await page.getByTestId('accounts-list-btn-add-account').click();
    const bankOptions = await page.getByTestId('accounts-form-sel-bank').locator('option').evaluateAll(
      els => els.map(el => (el as HTMLOptionElement).value)
    );
    expect(bankOptions).toContain(bankActiveId);
    expect(bankOptions).not.toContain(bankToggleId);

    // 2. Accounts: reload cleanly, verify tx counts (1 and 0), reassign Primary -> Target, verify real DB balances!
    await mdPage.gotoAccounts();
    await expect(mdPage.accountTxCount(accPrimaryId)).toContainText('1');
    await expect(mdPage.accountTxCount(accTargetId)).toContainText('0');

    await mdPage.reassignAccount(accPrimaryId, accTargetId);
    await expect(mdPage.accountTxCount(accPrimaryId)).toContainText('0');
    await expect(mdPage.accountTxCount(accTargetId)).toContainText('1');

    const [primaryAsset, targetAsset] = await Promise.all([
      prisma.asset.findUnique({ where: { accountId: accPrimaryId } }),
      prisma.asset.findUnique({ where: { accountId: accTargetId } }),
    ]);
    // 1,000 expense reversed from Primary (9,000 -> 10,000) and applied to Target (5,000 -> 4,000)
    expect(primaryAsset?.amount).toBe(10000);
    expect(targetAsset?.amount).toBe(4000);

    // 3. Categories: verify counts (อาหาร=1, เดินทาง=0) and reassign อาหาร -> เดินทาง
    await mdPage.gotoCategories();
    await expect(mdPage.categoryTxCount(catFoodId)).toContainText('1');
    await expect(mdPage.categoryTxCount(catTravelId)).toContainText('0');

    await mdPage.reassignCategory(catFoodId, catTravelId);
    await expect(mdPage.categoryTxCount(catFoodId)).toContainText('0');
    await expect(mdPage.categoryTxCount(catTravelId)).toContainText('1');

    const movedCatTx = await prisma.transaction.findUnique({ where: { id: seededTxId } });
    expect(movedCatTx?.categoryId).toBe(catTravelId);

    // 4. Types: verify counts (2 cats, 1 tx), toggle Alt Inactive -> hidden in Add Category -> toggle Active -> reassign Main -> Alt
    await mdPage.gotoTypes();
    await expect(mdPage.typeCategoriesCount(typeMainId)).toContainText('2');
    await expect(mdPage.typeTransactionsCount(typeMainId)).toContainText('1');

    const toggleTypeOff = page.waitForResponse(
      r => r.url().includes(`/api/v1/types/${typeAltId}`) && r.request().method() === 'PUT'
    );
    await mdPage.typeToggleActiveButton(typeAltId).click();
    expect((await toggleTypeOff).status()).toBe(200);
    await expect(mdPage.typeToggleActiveButton(typeAltId)).toContainText(/ปิดใช้งาน|Inactive/i);

    await mdPage.gotoCategories();
    await page.getByTestId('categories-list-btn-add-cat').click();
    const typeOptions = await page.getByTestId('categories-form-sel-type').locator('option').evaluateAll(
      els => els.map(el => (el as HTMLOptionElement).value)
    );
    expect(typeOptions).toContain(typeMainId);
    expect(typeOptions).not.toContain(typeAltId);

    // Re-activate Alt type and reassign Main -> Alt
    await mdPage.gotoTypes();
    const toggleTypeOn = page.waitForResponse(
      r => r.url().includes(`/api/v1/types/${typeAltId}`) && r.request().method() === 'PUT'
    );
    await mdPage.typeToggleActiveButton(typeAltId).click();
    expect((await toggleTypeOn).status()).toBe(200);

    await mdPage.reassignType(typeMainId, typeAltId);
    await expect(mdPage.typeCategoriesCount(typeMainId)).toContainText('0');
    await expect(mdPage.typeTransactionsCount(typeMainId)).toContainText('0');
    await expect(mdPage.typeCategoriesCount(typeAltId)).toContainText('2');
    await expect(mdPage.typeTransactionsCount(typeAltId)).toContainText('1');

    const finalTx = await prisma.transaction.findUnique({ where: { id: seededTxId } });
    expect(finalTx?.typeId).toBe(typeAltId);
  });
});
