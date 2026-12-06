import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './base.page';

export class MasterDataPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  // --- Banks ---
  async gotoBanks() {
    await this.navigateTo('/dashboard/banks');
    await expect(this.page.getByTestId('banks-list-btn-add-bank')).toBeVisible();
  }

  bankAccountsCount(code: string): Locator {
    return this.page.getByTestId(`banks-item-count-accounts-${code}`);
  }

  bankToggleActiveButton(code: string): Locator {
    return this.page.getByTestId(`banks-list-btn-toggle-active-${code}`);
  }

  // --- Types ---
  async gotoTypes() {
    await this.navigateTo('/dashboard/types');
    await expect(this.page.getByTestId('types-list-btn-add-type')).toBeVisible();
  }

  typeCategoriesCount(id: string): Locator {
    return this.page.getByTestId(`types-item-count-categories-${id}`);
  }

  typeTransactionsCount(id: string): Locator {
    return this.page.getByTestId(`types-item-count-transactions-${id}`);
  }

  typeToggleActiveButton(id: string): Locator {
    return this.page.getByTestId(`types-list-btn-toggle-active-${id}`);
  }

  async reassignType(sourceId: string, targetId: string) {
    await this.page.getByTestId(`types-list-btn-reassign-${sourceId}`).click();
    await this.page.getByTestId('types-reassign-sel-target').selectOption(targetId);
    const resp = this.page.waitForResponse(
      r => r.url().includes(`/api/v1/types/${sourceId}/reassign`) && r.request().method() === 'POST'
    );
    await this.page.getByTestId('types-reassign-btn-confirm').click();
    expect((await resp).status()).toBe(200);
  }

  // --- Categories ---
  async gotoCategories() {
    await this.navigateTo('/dashboard/categories');
    await expect(this.page.getByTestId('categories-list-btn-add-cat')).toBeVisible();
  }

  categoryTxCount(id: string): Locator {
    return this.page.getByTestId(`categories-item-count-tx-${id}`);
  }

  async reassignCategory(sourceId: string, targetId: string) {
    await this.page.getByTestId(`categories-list-btn-reassign-${sourceId}`).click({ force: true });
    await this.page.getByTestId('categories-reassign-sel-target').selectOption(targetId);
    const resp = this.page.waitForResponse(
      r => r.url().includes(`/api/v1/categories/${sourceId}/reassign`) && r.request().method() === 'POST'
    );
    await this.page.getByTestId('categories-reassign-btn-confirm').click();
    expect((await resp).status()).toBe(200);
  }

  // --- Accounts ---
  async gotoAccounts() {
    await this.navigateTo('/dashboard/accounts');
    await expect(this.page.getByTestId('accounts-list-btn-add-account')).toBeVisible();
  }

  accountTxCount(id: string): Locator {
    return this.page.getByTestId(`accounts-item-count-tx-${id}`);
  }

  async reassignAccount(sourceId: string, targetId: string) {
    await this.page.getByTestId(`accounts-list-btn-reassign-${sourceId}`).click();
    await this.page.getByTestId('accounts-reassign-sel-target').selectOption(targetId);
    const resp = this.page.waitForResponse(
      r => r.url().includes(`/api/v1/accounts/${sourceId}/reassign`) && r.request().method() === 'POST'
    );
    await this.page.getByTestId('accounts-reassign-btn-confirm').click();
    expect((await resp).status()).toBe(200);
  }
}
