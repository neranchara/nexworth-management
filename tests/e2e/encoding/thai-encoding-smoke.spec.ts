import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { LoginPage } from '../../pages/login.page';
import { MasterDataPage } from '../../pages/master-data.page';
import { TransactionsPage } from '../../pages/transactions.page';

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

test.describe('Thai UTF-8 Encoding & Label Integrity E2E Smoke (NEX-91)', () => {
  const prisma = new PrismaClient();
  let orgId: string;
  let roleId: string;
  let userId: string;
  let email: string;
  let password: string;

  const thaiBankName = 'ธนาคารกสิกรไทย อีทูอี';
  const thaiSavingAccName = 'เงินออมเพื่อเป้าหมาย อีทูอี';
  const thaiCashflowAccName = 'บัญชีหมุนเวียน อีทูอี';
  const thaiTypeName = 'รายจ่ายประจำ อีทูอี';
  const thaiCategoryName = 'ค่าอาหารและเครื่องดื่ม อีทูอี';
  const thaiTxDesc = 'ซื้อกาแฟเย็นและข้าวผัดกะเพรา อีทูอี';

  test.beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    email = `utf8-e2e-${suffix}@nexworth.cc`;
    password = `Utf8E2E!${suffix}`;
    const passwordHash = await bcrypt.hash(password, 10);

    const org = await prisma.organization.create({
      data: { name: `UTF8 E2E Org ${suffix}`, isActive: true },
    });
    orgId = org.id;

    const role = await prisma.role.create({
      data: {
        name: 'Admin',
        description: 'E2E UTF8 Admin',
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
        firstName: 'ทดสอบ',
        lastName: 'ภาษาไทย',
        roleId,
        organizationId: orgId,
        isActive: true,
      },
    });
    userId = user.id;

    const bank = await prisma.bank.create({
      data: {
        code: 'KBK',
        name: thaiBankName,
        color: '#00A950',
        isActive: true,
        organizationId: orgId,
      },
    });

    const [savingAcc, cashflowAcc] = await Promise.all([
      prisma.account.create({
        data: {
          name: thaiSavingAccName,
          type: 'SAVING',
          bankId: bank.id,
          isPersonal: true,
          isActive: true,
          userId,
          organizationId: orgId,
        },
      }),
      prisma.account.create({
        data: {
          name: thaiCashflowAccName,
          type: 'CASHFLOW',
          bankId: bank.id,
          isPersonal: true,
          isActive: true,
          userId,
          organizationId: orgId,
        },
      }),
    ]);

    await Promise.all([
      prisma.asset.create({
        data: { accountId: savingAcc.id, amount: 150000, userId, organizationId: orgId },
      }),
      prisma.financialRecord.create({
        data: {
          accountId: savingAcc.id,
          amount: 150000,
          type: 'ASSET',
          note: 'ยอดเงินออมตั้งต้น อีทูอี',
          userId,
          organizationId: orgId,
        },
      }),
      prisma.asset.create({
        data: { accountId: cashflowAcc.id, amount: 25000, userId, organizationId: orgId },
      }),
    ]);

    const txType = await prisma.transactionType.create({
      data: {
        name: thaiTypeName,
        behavior: 'EXPENSE',
        organizationId: orgId,
        defaultDirection: 'OUTBOUND',
        isExpenseLike: true,
        cashflowBucket: 'expense',
        assetMultiplier: -1,
        liabMultiplier: 1,
        isActive: true,
      },
    });

    const category = await prisma.transactionCategory.create({
      data: {
        name: thaiCategoryName,
        typeId: txType.id,
        organizationId: orgId,
        isActive: true,
      },
    });

    await prisma.transaction.create({
      data: {
        accountId: cashflowAcc.id,
        typeId: txType.id,
        categoryId: category.id,
        amount: 185.5,
        direction: 'OUTBOUND',
        description: thaiTxDesc,
        date: new Date(),
        userId,
        organizationId: orgId,
      },
    });
  });

  test.afterAll(async () => {
    await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.financialRecord.deleteMany({ where: { organizationId: orgId } });
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
    await prisma.asset.deleteMany({ where: { organizationId: orgId } });
    await prisma.liability.deleteMany({ where: { organizationId: orgId } });
    await prisma.account.deleteMany({ where: { organizationId: orgId } });
    await prisma.bank.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.role.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.$disconnect();
  });

  test('Categories, Assets, Accounts, Transaction modal, and corrupted /configs fallback render clean Thai without ??? or replacement chars', async ({ page }) => {
    const loginPage = new LoginPage(page);
    const masterData = new MasterDataPage(page);
    const transactionsPage = new TransactionsPage(page);

    await loginPage.goto();
    await loginPage.login(email, password);

    const assertNoMojibake = async (label: string) => {
      const text = await page.locator('body').innerText();
      expect(text, `${label} must not contain ???`).not.toContain('???');
      expect(text, `${label} must not contain replacement char`).not.toContain('\uFFFD');
    };

    // 1. Categories page renders Thai category & type cleanly
    await masterData.gotoCategories();
    await expect(page.getByText(thaiCategoryName, { exact: true }).first()).toBeVisible();
    await assertNoMojibake('Categories page');

    // 2. Assets page & Add Asset modal render Thai asset and ACCOUNT_TYPES dropdown cleanly
    await page.goto('/dashboard/assets');
    await expect(page.getByTestId('assets-list-btn-add-asset')).toBeVisible();
    await expect(page.getByText(thaiSavingAccName, { exact: true }).first()).toBeVisible();
    await assertNoMojibake('Assets page');

    await page.getByTestId('assets-list-btn-add-asset').click();
    await page.getByTestId('assets-form-sel-account').selectOption('new');
    const assetTypeOptions = await page.getByTestId('accounts-form-sel-type').locator('option').allInnerTexts();
    expect(assetTypeOptions.some((o) => o.includes('เงินออม'))).toBe(true);
    expect(assetTypeOptions.join(' ')).not.toContain('???');
    expect(assetTypeOptions.join(' ')).not.toContain('\uFFFD');

    // 3. Accounts page renders Thai accounts cleanly
    await masterData.gotoAccounts();
    await expect(page.getByText(thaiSavingAccName, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(thaiCashflowAccName, { exact: true }).first()).toBeVisible();
    await assertNoMojibake('Accounts page');

    // 4. Transactions page & Add Transaction modal render Thai transaction, category, and account options cleanly
    await transactionsPage.goto();
    await expect(transactionsPage.rowByDescription(thaiTxDesc)).toBeVisible();
    await assertNoMojibake('Transactions page');

    await transactionsPage.openAddModal();
    const categoryOptionTexts = await transactionsPage.categorySelect.locator('option').allInnerTexts();
    const accountOptionTexts = await transactionsPage.fromAccountSelect.locator('option').allInnerTexts();
    expect(categoryOptionTexts.some((o) => o.includes(thaiCategoryName))).toBe(true);
    expect(accountOptionTexts.some((o) => o.includes(thaiCashflowAccName))).toBe(true);
    expect(categoryOptionTexts.join(' ')).not.toContain('???');
    expect(accountOptionTexts.join(' ')).not.toContain('???');

    // 5. Resilience check: even if /configs returns corrupted ???? labels, Types page falls back cleanly to Thai defaults
    await page.route('**/api/v1/configs**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          data: [
            {
              key: 'TRANSACTION_BEHAVIORS',
              value: [
                { value: 'INCOME', label: '????', color: 'text-emerald' },
                { value: 'EXPENSE', label: '???\uFFFD', color: 'text-rose' },
              ],
            },
          ],
        }),
      });
    });

    await masterData.gotoTypes();
    await expect(page.getByText(thaiTypeName, { exact: true }).first()).toBeVisible();
    await assertNoMojibake('Types page with corrupted /configs');

    await page.getByTestId('types-list-btn-add-type').click();
    const behaviorOptions = await page.getByTestId('types-form-sel-behavior').locator('option').allInnerTexts();
    expect(behaviorOptions.some((o) => o.includes('รายรับ (Income)'))).toBe(true);
    expect(behaviorOptions.some((o) => o.includes('รายจ่าย (Expense)'))).toBe(true);
    expect(behaviorOptions.join(' ')).not.toContain('???');
    expect(behaviorOptions.join(' ')).not.toContain('\uFFFD');
  });
});
