import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './base.page';

export type TransactionSortColumn = 'date' | 'createdAt' | 'category' | 'account' | 'amount';

export interface TransactionFormInput {
  amount: string;
  categoryId?: string;
  fromAccountId?: string;
  toAccountId?: string;
  description?: string;
  date?: string;
}

export class TransactionsPage extends BasePage {
  readonly table: Locator;
  readonly addTransactionButton: Locator;
  readonly summaryBar: Locator;
  readonly summaryCount: Locator;

  readonly amountInput: Locator;
  readonly categorySelect: Locator;
  readonly fromAccountSelect: Locator;
  readonly toAccountSelect: Locator;
  readonly descriptionInput: Locator;
  readonly dateInput: Locator;
  readonly saveButton: Locator;
  readonly saveAndContinueButton: Locator;

  constructor(page: Page) {
    super(page);
    this.table = page.getByTestId('transactions-table');
    this.addTransactionButton = page.getByTestId('transactions-list-btn-add-tx');
    this.summaryBar = page.getByTestId('transactions-summary-bar');
    this.summaryCount = page.getByTestId('transactions-summary-text-count');

    this.amountInput = page.getByTestId('transactions-form-input-amount');
    this.categorySelect = page.getByTestId('transactions-form-sel-category');
    this.fromAccountSelect = page.getByTestId('transactions-form-sel-from-account');
    this.toAccountSelect = page.getByTestId('transactions-form-sel-to-account');
    this.descriptionInput = page.getByTestId('transactions-form-input-description');
    this.dateInput = page.getByTestId('transactions-form-input-date');
    this.saveButton = page.getByTestId('transactions-form-btn-submit');
    this.saveAndContinueButton = page.getByTestId('transactions-form-btn-save-and-continue');
  }

  async goto() {
    await this.navigateTo('/dashboard/transactions');
    await expect(this.table).toBeVisible();
  }

  sortButton(column: TransactionSortColumn): Locator {
    return this.page.getByTestId(`transactions-table-btn-sort-${column}`);
  }

  rowById(txId: string): Locator {
    return this.page.getByTestId(`transactions-table-row-${txId}`);
  }

  rowByDescription(description: string): Locator {
    return this.table.locator('tbody tr').filter({ hasText: description });
  }

  async getHeaderTexts(): Promise<string[]> {
    const texts = await this.table.locator('thead th').allInnerTexts();
    return texts.map(t => t.trim());
  }

  async getOrderedRowIds(): Promise<string[]> {
    const rows = this.table.locator('tbody tr[data-testid^="transactions-table-row-"]');
    const count = await rows.count();
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const testId = await rows.nth(i).getAttribute('data-testid');
      if (testId) ids.push(testId.replace('transactions-table-row-', ''));
    }
    return ids;
  }

  get modalOverlay(): Locator {
    return this.page.locator('div.fixed.inset-0').filter({ has: this.amountInput }).first();
  }

  async expectModalOpen() {
    await expect(this.modalOverlay).toHaveClass(/pointer-events-auto/);
  }

  async expectModalClosed() {
    await expect(this.modalOverlay).toHaveClass(/pointer-events-none/);
  }

  async openAddModal() {
    await this.addTransactionButton.click();
    await this.expectModalOpen();
  }

  async fillForm(input: TransactionFormInput) {
    await this.amountInput.fill(input.amount);
    if (input.categoryId !== undefined) {
      await this.categorySelect.selectOption(input.categoryId);
    }
    if (input.fromAccountId !== undefined) {
      await this.fromAccountSelect.selectOption(input.fromAccountId);
    }
    if (input.toAccountId !== undefined) {
      await this.toAccountSelect.selectOption(input.toAccountId);
    }
    if (input.description !== undefined) {
      await this.descriptionInput.fill(input.description);
    }
    if (input.date !== undefined) {
      await this.dateInput.fill(input.date);
    }
  }

  async clickSaveAndContinue() {
    await this.saveAndContinueButton.click();
  }

  async clickSave() {
    await this.saveButton.click();
  }

  async editRowById(txId: string) {
    const row = this.rowById(txId);
    await row.hover();
    await this.page.getByTestId(`transactions-row-btn-edit-${txId}`).click({ force: true });
    await this.expectModalOpen();
  }

  async deleteRowById(txId: string) {
    const row = this.rowById(txId);
    await row.hover();
    this.page.once('dialog', dialog => dialog.accept());
    await this.page.getByTestId(`transactions-row-btn-delete-${txId}`).click({ force: true });
  }
}
