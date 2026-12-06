import { test, expect } from '@playwright/test';
import { LoginPage } from '../../pages/login.page';
import { TransactionsPage } from '../../pages/transactions.page';
import {
  seedE2EOrganization,
  cleanupE2EOrganization,
  SeededE2EContext,
} from '../../fixtures/e2e-data.fixture';

test.describe('Transactions Headless E2E — Full Stack (Web -> API -> Postgres)', () => {
  let ctx: SeededE2EContext;

  test.beforeAll(async () => {
    ctx = await seedE2EOrganization();
  });

  test.afterAll(async () => {
    if (ctx) {
      await cleanupE2EOrganization(ctx);
    }
  });

  async function loginAndOpenTransactions(page: import('@playwright/test').Page) {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(ctx.email, ctx.password);

    const txPage = new TransactionsPage(page);
    await txPage.goto();
    await expect(txPage.rowById(ctx.seededTx.expenseId)).toBeVisible();
    return txPage;
  }

  test('verifies column order (Category before Description), Recorded At timestamp, and interactive sorting (NEX-99)', async ({ page }) => {
    const txPage = await loginAndOpenTransactions(page);

    // 1. Verify 7 columns in exact order: Date | Recorded At | Category | Description | Account | Amount | Action
    const headers = await txPage.getHeaderTexts();
    expect(headers).toHaveLength(7);
    expect(headers[0]).toMatch(/วันที่|Date/i);
    expect(headers[1]).toMatch(/เวลาบันทึก|Recorded At/i);
    expect(headers[2]).toMatch(/หมวดหมู่|Category/i);
    expect(headers[3]).toMatch(/รายละเอียด|Description/i);
    expect(headers[4]).toMatch(/บัญชี|Account/i);
    expect(headers[5]).toMatch(/จำนวนเงิน|Amount/i);
    expect(headers[6]).toMatch(/จัดการ|Action/i);

    // 2. Verify row cells show Recorded At (dd/MM/yyyy HH:mm) and Category before Description
    const expenseRow = txPage.rowById(ctx.seededTx.expenseId);
    const cells = expenseRow.locator('td');
    await expect(cells.nth(1)).toHaveText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
    await expect(cells.nth(2)).toContainText('อาหาร');
    await expect(cells.nth(3)).toContainText('มื้อกลางวัน E2E');
    await expect(cells.nth(4)).toContainText('ไทยพาณิชย์ E2E');

    // 3. Default sort: date desc -> incomeId (day 2) before expenseId (day 1)
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.incomeId, ctx.seededTx.expenseId]);

    // Toggle date -> asc
    await txPage.sortButton('date').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.expenseId, ctx.seededTx.incomeId]);

    // Sort by recordedAt -> default desc (day 2 15:45 before day 1 08:30)
    await txPage.sortButton('createdAt').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.incomeId, ctx.seededTx.expenseId]);

    // Toggle recordedAt -> asc
    await txPage.sortButton('createdAt').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.expenseId, ctx.seededTx.incomeId]);

    // Sort by account (Thai localeCompare: กสิกร E2E < ไทยพาณิชย์ E2E)
    await txPage.sortButton('account').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.incomeId, ctx.seededTx.expenseId]);

    // Toggle account -> desc
    await txPage.sortButton('account').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.expenseId, ctx.seededTx.incomeId]);

    // Sort by amount -> default desc (+2000 before -500)
    await txPage.sortButton('amount').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.incomeId, ctx.seededTx.expenseId]);

    // Toggle amount -> asc (-500 before +2000)
    await txPage.sortButton('amount').click();
    expect(await txPage.getOrderedRowIds()).toEqual([ctx.seededTx.expenseId, ctx.seededTx.incomeId]);
  });

  test('Save & Add Another resets form while staying open, persists across reload, and updates real DB balances (NEX-98 / NEX-99)', async ({ page }) => {
    const txPage = await loginAndOpenTransactions(page);

    await txPage.openAddModal();

    // 1. Fill first transaction and click "Save & Add Another"
    await txPage.fillForm({
      amount: '300',
      categoryId: ctx.categories.travelId,
      fromAccountId: ctx.accounts.gsbId,
      description: 'ค่ารถไฟฟ้า E2E',
    });

    const firstPost = page.waitForResponse(
      res => res.url().includes('/api/v1/transactions') && res.request().method() === 'POST'
    );
    await txPage.clickSaveAndContinue();
    expect((await firstPost).status()).toBe(201);

    // Modal MUST stay open and reset all fields cleanly
    await txPage.expectModalOpen();
    await expect(txPage.amountInput).toHaveValue('');
    await expect(txPage.descriptionInput).toHaveValue('');
    await expect(txPage.fromAccountSelect).toHaveValue('');
    await expect(txPage.toAccountSelect).toHaveValue('');
    await expect(txPage.rowByDescription('ค่ารถไฟฟ้า E2E')).toBeVisible();

    // 2. Immediately create second transaction and click normal Save -> closes modal
    await txPage.fillForm({
      amount: '700',
      categoryId: ctx.categories.foodId,
      fromAccountId: ctx.accounts.gsbId,
      description: 'ข้าวเย็น E2E',
    });

    const secondPost = page.waitForResponse(
      res => res.url().includes('/api/v1/transactions') && res.request().method() === 'POST'
    );
    await txPage.clickSave();
    expect((await secondPost).status()).toBe(201);

    await txPage.expectModalClosed();
    await expect(txPage.rowByDescription('ข้าวเย็น E2E')).toBeVisible();

    // 3. Reload page to prove real Postgres persistence
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(txPage.rowByDescription('ค่ารถไฟฟ้า E2E')).toBeVisible();
    await expect(txPage.rowByDescription('ข้าวเย็น E2E')).toBeVisible();

    // 4. Verify real Postgres Asset.amount for ออมสิน E2E (10,000 - 300 - 700 = 9,000)
    const gsbAssetAfterCreate = await ctx.prisma.asset.findUnique({ where: { accountId: ctx.accounts.gsbId } });
    expect(gsbAssetAfterCreate?.amount).toBe(9000);

    // 5. Edit "ข้าวเย็น E2E" (700 -> 1,200) and verify Save & Add Another is hidden in Edit mode
    const dinnerRow = txPage.rowByDescription('ข้าวเย็น E2E');
    const dinnerRowTestId = await dinnerRow.getAttribute('data-testid');
    const dinnerTxId = dinnerRowTestId!.replace('transactions-table-row-', '');

    await txPage.editRowById(dinnerTxId);
    await expect(txPage.saveAndContinueButton).toHaveCount(0);
    await txPage.amountInput.fill('1200');

    const putRes = page.waitForResponse(
      res => res.url().includes(`/api/v1/transactions/${dinnerTxId}`) && res.request().method() === 'PUT'
    );
    await txPage.clickSave();
    expect((await putRes).status()).toBe(200);
    await txPage.expectModalClosed();
    await expect(txPage.rowById(dinnerTxId)).toContainText('-1,200.00');

    // Real Postgres Asset.amount MUST be 10,000 - 300 - 1,200 = 8,500
    const gsbAssetAfterEdit = await ctx.prisma.asset.findUnique({ where: { accountId: ctx.accounts.gsbId } });
    expect(gsbAssetAfterEdit?.amount).toBe(8500);

    // 6. Delete "ข้าวเย็น E2E" via UI and verify real DB balance restores to 9,700
    const delRes = page.waitForResponse(
      res => res.url().includes(`/api/v1/transactions/${dinnerTxId}`) && res.request().method() === 'DELETE'
    );
    await txPage.deleteRowById(dinnerTxId);
    expect((await delRes).status()).toBe(200);
    await expect(txPage.rowById(dinnerTxId)).toHaveCount(0);

    const gsbAssetAfterDelete = await ctx.prisma.asset.findUnique({ where: { accountId: ctx.accounts.gsbId } });
    expect(gsbAssetAfterDelete?.amount).toBe(9700);
  });
});
