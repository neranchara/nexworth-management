import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import BanksManagementPage from '@/app/dashboard/banks/page';
import TransactionTypesPage from '@/app/dashboard/types/page';
import CategoriesManagementPage from '@/app/dashboard/categories/page';
import AccountsManagementPage from '@/app/dashboard/accounts/page';
import api from '@/lib/api';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, any>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true }),
}));

vi.mock('@/store/authStore', () => ({
  useAuthStore: () => ({
    user: { id: 'u1', email: 'admin@nexworth.cc', role: 'Admin', isActive: true },
  }),
}));

const storageMap = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => storageMap.get(k) ?? null,
  setItem: (k: string, v: string) => { storageMap.set(k, String(v)); },
  removeItem: (k: string) => { storageMap.delete(k); },
  clear: () => { storageMap.clear(); },
  key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
  get length() { return storageMap.size; },
};

Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, writable: true, configurable: true });
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'localStorage', { value: mockStorage, writable: true, configurable: true });
}

describe('Master Data UI - NEX-100 (Active/Inactive, Counts, Dropdown Filter, Reassign)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageMap.clear();
  });

  it('BanksManagementPage shows _count.accounts and toggles Bank Active/Inactive via PUT /banks/:id', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/banks') {
        return Promise.resolve({
          data: {
            banks: [
              { id: 'b-1', code: 'KBANK', name: 'กสิกรไทย', color: '#00A950', isActive: true, _count: { accounts: 4 } },
              { id: 'b-2', code: 'SCB', name: 'ไทยพาณิชย์', color: '#4E2E7F', isActive: false, _count: { accounts: 0 } },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
    (api.put as any).mockResolvedValue({ data: { message: 'Bank updated' } });

    render(<BanksManagementPage />);

    const countEl = await screen.findByTestId('banks-item-count-accounts-KBANK');
    expect(countEl).toHaveTextContent('4');

    const toggleBtn = screen.getByTestId('banks-list-btn-toggle-active-KBANK');
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith('/banks/b-1', {
        code: 'KBANK',
        name: 'กสิกรไทย',
        color: '#00A950',
        isActive: false,
      });
    });
  });

  it('TransactionTypesPage shows category/tx counts, toggles Active/Inactive, and submits POST /types/:id/reassign', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/types') {
        return Promise.resolve({
          data: {
            types: [
              { id: 't-1', name: 'รายจ่ายหลัก', behavior: 'EXPENSE', isActive: true, _count: { categories: 3, transactions: 12 } },
              { id: 't-2', name: 'รายจ่ายสำรอง', behavior: 'EXPENSE', isActive: true, _count: { categories: 1, transactions: 2 } },
            ],
          },
        });
      }
      if (url === '/configs') return Promise.resolve({ data: { data: [] } });
      return Promise.resolve({ data: {} });
    });
    (api.put as any).mockResolvedValue({ data: { message: 'Type updated' } });
    (api.post as any).mockResolvedValue({ data: { movedCategories: 3, mergedCategories: 0, movedTransactions: 12 } });

    render(<TransactionTypesPage />);

    expect(await screen.findByTestId('types-item-count-categories-t-1')).toHaveTextContent('3');
    expect(screen.getByTestId('types-item-count-transactions-t-1')).toHaveTextContent('12');

    // Toggle Active -> Inactive
    fireEvent.click(screen.getByTestId('types-list-btn-toggle-active-t-1'));
    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith('/types/t-1', {
        name: 'รายจ่ายหลัก',
        behavior: 'EXPENSE',
        isActive: false,
      });
    });

    // Open Reassign modal and move t-1 -> t-2
    fireEvent.click(screen.getByTestId('types-list-btn-reassign-t-1'));
    fireEvent.change(screen.getByTestId('types-reassign-sel-target'), { target: { value: 't-2' } });
    fireEvent.click(screen.getByTestId('types-reassign-btn-confirm'));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/types/t-1/reassign', { targetTypeId: 't-2' });
    });
  });

  it('CategoriesManagementPage shows tx count, filters inactive types in create modal, and reassigns via POST /categories/:id/reassign', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/categories') {
        return Promise.resolve({
          data: {
            categories: [
              { id: 'c-1', name: 'อาหาร', typeId: 't-active', isActive: true, type: { id: 't-active', name: 'รายจ่าย', behavior: 'EXPENSE', isActive: true }, _count: { transactions: 7 } },
              { id: 'c-2', name: 'เครื่องดื่ม', typeId: 't-active', isActive: true, type: { id: 't-active', name: 'รายจ่าย', behavior: 'EXPENSE', isActive: true }, _count: { transactions: 1 } },
            ],
          },
        });
      }
      if (url === '/types') {
        return Promise.resolve({
          data: {
            types: [
              { id: 't-active', name: 'รายจ่าย', behavior: 'EXPENSE', isActive: true },
              { id: 't-inactive', name: 'ประเภทเก่าปิดแล้ว', behavior: 'EXPENSE', isActive: false },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
    (api.post as any).mockResolvedValue({ data: { movedCount: 7 } });

    render(<CategoriesManagementPage />);

    expect(await screen.findByTestId('categories-item-count-tx-c-1')).toHaveTextContent('7');

    // Open Add Category modal -> inactive type MUST NOT appear in type dropdown
    fireEvent.click(screen.getByTestId('categories-list-btn-add-cat'));
    const typeSelect = screen.getByTestId('categories-form-sel-type') as HTMLSelectElement;
    const optionValues = Array.from(typeSelect.options).map(o => o.value);
    expect(optionValues).toContain('t-active');
    expect(optionValues).not.toContain('t-inactive');

    // Open Reassign modal and move c-1 -> c-2
    fireEvent.click(screen.getByTestId('categories-list-btn-reassign-c-1'));
    fireEvent.change(screen.getByTestId('categories-reassign-sel-target'), { target: { value: 'c-2' } });
    fireEvent.click(screen.getByTestId('categories-reassign-btn-confirm'));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/categories/c-1/reassign', { targetCategoryId: 'c-2' });
    });
  });

  it('AccountsManagementPage shows tx count, filters inactive banks in create modal, and reassigns via POST /accounts/:id/reassign', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/accounts') {
        return Promise.resolve({
          data: {
            accounts: [
              { id: 'a-1', name: 'กสิกร หลัก', type: 'BANK', accountNumber: '111', bankId: 'b-active', userId: 'u1', isActive: true, isPersonal: true, _count: { transactions: 5 } },
              { id: 'a-2', name: 'ออมสิน สำรอง', type: 'SAVING', accountNumber: '222', bankId: 'b-active', userId: 'u1', isActive: true, isPersonal: true, _count: { transactions: 0 } },
            ],
          },
        });
      }
      if (url === '/banks') {
        return Promise.resolve({
          data: {
            banks: [
              { id: 'b-active', code: 'KBANK', name: 'กสิกรไทย', isActive: true },
              { id: 'b-inactive', code: 'OLD', name: 'ธนาคารปิดแล้ว', isActive: false },
            ],
          },
        });
      }
      if (url === '/configs') return Promise.resolve({ data: { data: [] } });
      return Promise.resolve({ data: {} });
    });
    (api.post as any).mockResolvedValue({ data: { movedTransactions: 5 } });

    render(<AccountsManagementPage />);

    expect(await screen.findByTestId('accounts-item-count-tx-a-1')).toHaveTextContent('5');

    // Open Add Account modal -> inactive bank MUST NOT appear in bank dropdown
    fireEvent.click(screen.getByTestId('accounts-list-btn-add-account'));
    const bankSelect = screen.getByTestId('accounts-form-sel-bank') as HTMLSelectElement;
    const bankValues = Array.from(bankSelect.options).map(o => o.value);
    expect(bankValues).toContain('b-active');
    expect(bankValues).not.toContain('b-inactive');

    // Close Add modal, open Reassign modal and move a-1 -> a-2
    fireEvent.click(screen.getByTestId('accounts-list-btn-reassign-a-1'));
    fireEvent.change(screen.getByTestId('accounts-reassign-sel-target'), { target: { value: 'a-2' } });
    fireEvent.click(screen.getByTestId('accounts-reassign-btn-confirm'));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/accounts/a-1/reassign', { targetAccountId: 'a-2' });
    });
  });
});
