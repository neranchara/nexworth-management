import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { LoginPage } from '../../pages/login.page';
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

test.describe('Transactions AI Slip Scanner Headless E2E — Full Stack (NEX-92)', () => {
  const prisma = new PrismaClient();
  let orgId: string;
  let roleId: string;
  let userId: string;
  let email: string;
  let password: string;
  let accKbankId: string;
  let catFoodId: string;

  test.beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    email = `slip-e2e-${suffix}@nexworth.cc`;
    password = `SlipE2E!${suffix}`;
    const passwordHash = await bcrypt.hash(password, 10);

    const org = await prisma.organization.create({
      data: { name: `SlipScanner E2E Org ${suffix}`, isActive: true },
    });
    orgId = org.id;

    const role = await prisma.role.create({
      data: {
        name: 'Admin',
        description: 'E2E Slip Scanner Admin',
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
        firstName: 'Slip',
        lastName: 'Tester',
        roleId,
        organizationId: orgId,
        isActive: true,
      },
    });
    userId = user.id;

    const bank = await prisma.bank.create({
      data: {
        code: 'KBK',
        name: 'KBank',
        color: '#00A950',
        isActive: true,
        organizationId: orgId,
      },
    });

    const acc = await prisma.account.create({
      data: {
        name: 'กสิกร Cashflow อีทูอี',
        type: 'CASHFLOW',
        bankId: bank.id,
        isPersonal: true,
        isActive: true,
        userId,
        organizationId: orgId,
      },
    });
    accKbankId = acc.id;

    await prisma.asset.create({
      data: { accountId: accKbankId, amount: 50000, userId, organizationId: orgId },
    });

    const txType = await prisma.transactionType.create({
      data: {
        name: 'รายจ่าย',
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

    const cat = await prisma.transactionCategory.create({
      data: {
        name: 'อาหารและเครื่องดื่ม',
        typeId: txType.id,
        organizationId: orgId,
        isActive: true,
      },
    });
    catFoodId = cat.id;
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

  test('scans slip via OCR+QR -> real /ai/verify-slip -> autofills form cleanly without false failure toast -> persists to Postgres', async ({ page }) => {
    const loginPage = new LoginPage(page);
    const txPage = new TransactionsPage(page);

    await loginPage.goto();
    await loginPage.login(email, password);
    await txPage.goto();

    // Provide deterministic local OCR+QR output while hitting the REAL /api/v1/ai/verify-slip endpoint
    await page.evaluate(() => {
      (window as any).__playwrightMockOCR = async () => ({
        amount: '8500',
        text: 'KBank อาหารและเครื่องดื่ม 8500',
        qrPayload: '00410006000001010300402200461',
      });
    });

    await page.getByTestId('transactions-header-btn-scan-slip').click();
    await txPage.expectModalOpen();

    const verifyRespPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/ai/verify-slip') && r.request().method() === 'POST'
    );

    await page.getByTestId('ai-scanner-input').setInputFiles({
      name: 'kbank-slip.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake-slip-image-bytes'),
    });

    const verifyResp = await verifyRespPromise;
    expect(verifyResp.status()).toBe(200);

    // Autofill verification (amount, Thai description from real verify-slip, matched account & category)
    await expect(txPage.amountInput).toHaveValue('8500');
    await expect(txPage.descriptionInput).toHaveValue('โอนให้ เนรัญชรา (KBank)');
    await expect(txPage.fromAccountSelect).toHaveValue(accKbankId);
    await expect(txPage.categorySelect).toHaveValue(catFoodId);
    await expect(page.getByText('สแกนสลิปสำเร็จ!')).toBeVisible();
    await expect(page.getByText('สแกนไม่สำเร็จ กรุณาลองใหม่')).toHaveCount(0);

    // Submit scanned transaction and verify real DB persistence + balance deduction
    const createTxPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/transactions') && r.request().method() === 'POST'
    );
    await txPage.clickSave();
    expect((await createTxPromise).status()).toBe(201);

    await expect(txPage.rowByDescription('โอนให้ เนรัญชรา (KBank)')).toBeVisible();

    const updatedAsset = await prisma.asset.findUnique({ where: { accountId: accKbankId } });
    expect(updatedAsset?.amount).toBe(41500);
  });
});
