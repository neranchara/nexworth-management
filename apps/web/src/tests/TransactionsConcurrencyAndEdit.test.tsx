import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TransactionsPage from '@/app/dashboard/transactions/page';
import api from '@/lib/api';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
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

const accounts = [
  { id: 'acc-from', name: 'ออมสิน สำรองครอบครัว', type: 'SAVING', isActive: true, isPersonal: true },
  { id: 'acc-to', name: 'กรุงไทย รายเดือนแม่', type: 'FAMILY', isActive: true, isPersonal: false },
];

const types = [
  { id: 'type-exp', name: 'รายจ่าย', behavior: 'EXPENSE', isActive: true, isExpenseLike: true },
  { id: 'type-inv', name: 'ลงทุน', behavior: 'INVESTMENT', isActive: true, isExpenseLike: false },
];

const categories = [
  { id: 'cat-family', name: 'ครอบครัว', typeId: 'type-exp', isActive: true, type: types[0] },
  { id: 'cat-gold', name: 'ลงทุนทอง', typeId: 'type-inv', isActive: true, type: types[1] },
  { id: 'cat-out', name: 'โอนออกภายใน', typeId: 'type-exp', systemKey: 'TRANSFER_OUT', isActive: true, type: types[0] },
];

describe('Transactions Page - NEX-98 concurrency guards & edit modal integrity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  function setupApiGet(txList: any[]) {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/transactions') return Promise.resolve({ data: { transactions: txList } });
      if (url === '/accounts') return Promise.resolve({ data: { accounts } });
      if (url === '/categories') return Promise.resolve({ data: { categories } });
      if (url === '/types') return Promise.resolve({ data: { types } });
      if (url === '/configs') return Promise.resolve({ data: { data: [] } });
      return Promise.resolve({ data: {} });
    });
  }

  it('openEditModal trusts tx.direction (FROM/TO) even when both legs are EXPENSE and partner is cross-month (attached via linkedTransaction)', async () => {
    // Reproduces both Bug #2 (EXPENSE on TO leg previously swapped FROM/TO)
    // and Bug #6 (linked leg not in current month array -> previously dropped toAccountId).
    const txList = [
      {
        id: 'tx-from-1',
        amount: 5000,
        direction: 'FROM',
        date: '2026-10-28T00:00:00.000Z',
        description: 'เงินเดือนแม่',
        typeId: 'type-exp',
        categoryId: 'cat-family',
        accountId: 'acc-from',
        linkedTransactionId: 'tx-to-other-month',
        type: types[0],
        category: categories[0],
        account: accounts[0],
        linkedTransaction: {
          id: 'tx-to-other-month',
          accountId: 'acc-to',
          categoryId: 'cat-family',
          typeId: 'type-exp',
          direction: 'TO',
          category: { id: 'cat-family', name: 'ครอบครัว', systemKey: null, typeId: 'type-exp' },
          type: { id: 'type-exp', behavior: 'EXPENSE', isExpenseLike: true },
        },
      },
    ];
    setupApiGet(txList);

    render(<TransactionsPage />);

    const editBtn = await screen.findByTestId('transactions-row-btn-edit-tx-from-1');
    fireEvent.click(editBtn);

    const fromSelect = screen.getByTestId('transactions-form-sel-from-account') as HTMLSelectElement;
    const toSelect = screen.getByTestId('transactions-form-sel-to-account') as HTMLSelectElement;

    expect(fromSelect.value).toBe('acc-from');
    expect(toSelect.value).toBe('acc-to');
  });

  it('prevents duplicate PUT submissions when Update button is double-clicked while request is in flight', async () => {
    const txList = [
      {
        id: 'tx-edit-1',
        amount: 35000,
        direction: 'FROM',
        date: '2026-11-19T00:00:00.000Z',
        description: 'ออมทอง',
        typeId: 'type-exp',
        categoryId: 'cat-out',
        accountId: 'acc-from',
        linkedTransactionId: 'tx-edit-2',
        type: types[0],
        category: categories[2],
        account: accounts[0],
        linkedTransaction: {
          id: 'tx-edit-2',
          accountId: 'acc-to',
          categoryId: 'cat-gold',
          typeId: 'type-inv',
          direction: 'TO',
          category: { id: 'cat-gold', name: 'ลงทุนทอง', systemKey: null, typeId: 'type-inv' },
          type: { id: 'type-inv', behavior: 'INVESTMENT', isExpenseLike: false },
        },
      },
    ];
    setupApiGet(txList);

    let resolvePut!: (v: any) => void;
    (api.put as any).mockImplementation(() => new Promise(res => { resolvePut = res; }));

    render(<TransactionsPage />);

    const editBtn = await screen.findByTestId('transactions-row-btn-edit-tx-edit-1');
    fireEvent.click(editBtn);

    const submitBtn = screen.getByTestId('transactions-form-btn-submit') as HTMLButtonElement;
    const form = submitBtn.closest('form')!;

    // Fire two rapid submits before the first PUT resolves
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(api.put).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(submitBtn.disabled).toBe(true);
    });

    resolvePut({ data: { message: 'Transaction updated (v2)' } });
    await waitFor(() => {
      expect(screen.getByText('alert.updated')).toBeInTheDocument();
      expect(submitBtn.disabled).toBe(false);
    });
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate DELETE calls when Delete button is clicked repeatedly while request is in flight', async () => {
    const txList = [
      {
        id: 'tx-del-1',
        amount: 1000,
        direction: 'FROM',
        date: '2026-11-19T00:00:00.000Z',
        description: 'Test',
        typeId: 'type-exp',
        categoryId: 'cat-family',
        accountId: 'acc-from',
        type: types[0],
        category: categories[0],
        account: accounts[0],
      },
    ];
    setupApiGet(txList);

    let resolveDel!: (v: any) => void;
    (api.delete as any).mockImplementation(() => new Promise(res => { resolveDel = res; }));

    render(<TransactionsPage />);

    const deleteBtn = (await screen.findByTestId('transactions-row-btn-delete-tx-del-1')) as HTMLButtonElement;
    fireEvent.click(deleteBtn);
    fireEvent.click(deleteBtn);

    expect(api.delete).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(deleteBtn.disabled).toBe(true);
    });

    resolveDel({ data: { message: 'Transaction deleted' } });
    await waitFor(() => {
      expect(deleteBtn.disabled).toBe(false);
    });
  });
});
