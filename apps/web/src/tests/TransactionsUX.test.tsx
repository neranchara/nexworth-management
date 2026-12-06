import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { format } from 'date-fns';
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
  { id: 'acc-kbank', name: 'กสิกร', type: 'BANK', isActive: true, isPersonal: true },
  { id: 'acc-scb', name: 'ไทยพาณิชย์', type: 'BANK', isActive: true, isPersonal: true },
  { id: 'acc-gsb', name: 'ออมสิน', type: 'SAVING', isActive: true, isPersonal: true },
];

const types = [
  { id: 'type-exp', name: 'รายจ่าย', behavior: 'EXPENSE', isActive: true, isExpenseLike: true },
  { id: 'type-inc', name: 'รายรับ', behavior: 'INCOME', isActive: true, isExpenseLike: false },
];

const categories = [
  { id: 'cat-food', name: 'อาหาร', typeId: 'type-exp', isActive: true, type: types[0] },
  { id: 'cat-travel', name: 'เดินทาง', typeId: 'type-exp', isActive: true, type: types[0] },
  { id: 'cat-salary', name: 'เงินเดือน', typeId: 'type-inc', isActive: true, type: types[1] },
];

const sampleTransactions = [
  {
    id: 'tx-a',
    amount: 500,
    direction: 'FROM',
    date: '2026-12-01T00:00:00.000Z',
    createdAt: '2026-12-01T08:30:00.000Z',
    description: 'มื้อกลางวัน',
    typeId: 'type-exp',
    categoryId: 'cat-food',
    accountId: 'acc-scb',
    type: types[0],
    category: categories[0],
    account: accounts[1], // ไทยพาณิชย์
  },
  {
    id: 'tx-b',
    amount: 2000,
    direction: 'TO',
    date: '2026-12-03T00:00:00.000Z',
    createdAt: '2026-12-03T15:45:00.000Z',
    description: 'โบนัสพิเศษ',
    typeId: 'type-inc',
    categoryId: 'cat-salary',
    accountId: 'acc-kbank',
    type: types[1],
    category: categories[2],
    account: accounts[0], // กสิกร
  },
  {
    id: 'tx-c',
    amount: 100,
    direction: 'FROM',
    date: '2026-12-02T00:00:00.000Z',
    createdAt: undefined, // tests safe fallback '-'
    description: 'ค่ารถไฟฟ้า',
    typeId: 'type-exp',
    categoryId: 'cat-travel',
    accountId: 'acc-gsb',
    type: types[0],
    category: categories[1],
    account: accounts[2], // ออมสิน
  },
];

function setupApiMocks(txList: any[] = sampleTransactions) {
  (api.get as any).mockImplementation((url: string) => {
    if (url === '/transactions') return Promise.resolve({ data: { transactions: txList } });
    if (url === '/accounts') return Promise.resolve({ data: { accounts } });
    if (url === '/categories') return Promise.resolve({ data: { categories } });
    if (url === '/types') return Promise.resolve({ data: { types } });
    if (url === '/configs') return Promise.resolve({ data: { data: [] } });
    return Promise.resolve({ data: {} });
  });
}

function getRowIds() {
  const table = screen.getByTestId('transactions-table');
  const rows = within(table).getAllByTestId(/^transactions-table-row-/);
  return rows.map(r => r.getAttribute('data-testid')!.replace('transactions-table-row-', ''));
}

describe('Transactions Page - NEX-99 UX improvements (columns, recordedAt, sorting, save & add another)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupApiMocks();
  });

  it('renders columns in exact order: Date | Recorded At | Category | Description | Account | Amount | Action with formatted createdAt and safe fallback', async () => {
    render(<TransactionsPage />);

    await screen.findByTestId('transactions-table-row-tx-a');

    const table = screen.getByTestId('transactions-table');
    const headers = within(table).getAllByRole('columnheader').map(th => th.textContent?.trim());
    expect(headers).toEqual([
      'table.date',
      'table.recordedAt',
      'table.category',
      'table.description',
      'table.account',
      'table.amount',
      'table.action',
    ]);

    // Check cell order on tx-a: Date | Recorded At | Category (before Description!) | Description | Account | Amount
    const rowA = screen.getByTestId('transactions-table-row-tx-a');
    const cellsA = within(rowA).getAllByRole('cell');
    expect(cellsA[0]).toHaveTextContent(format(new Date('2026-12-01T00:00:00.000Z'), 'dd/MM/yyyy'));
    expect(cellsA[1]).toHaveTextContent(format(new Date('2026-12-01T08:30:00.000Z'), 'dd/MM/yyyy HH:mm'));
    expect(cellsA[2]).toHaveTextContent('อาหาร');
    expect(cellsA[3]).toHaveTextContent('มื้อกลางวัน');
    expect(cellsA[4]).toHaveTextContent('ไทยพาณิชย์');
    expect(cellsA[5]).toHaveTextContent('-500.00');

    // Missing createdAt renders '-' safely
    const rowC = screen.getByTestId('transactions-table-row-tx-c');
    const cellsC = within(rowC).getAllByRole('cell');
    expect(cellsC[1]).toHaveTextContent('-');
  });

  it('sorts by date, recordedAt, category (Thai locale), account (Thai locale), and signed amount', async () => {
    render(<TransactionsPage />);
    await screen.findByTestId('transactions-table-row-tx-a');

    // Default sort: date desc -> tx-b (Dec 3), tx-c (Dec 2), tx-a (Dec 1)
    expect(getRowIds()).toEqual(['tx-b', 'tx-c', 'tx-a']);

    // Toggle date -> asc
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-date'));
    expect(getRowIds()).toEqual(['tx-a', 'tx-c', 'tx-b']);

    // Sort by recordedAt -> default desc (tx-b Dec 3 15:45, tx-a Dec 1 08:30, tx-c missing=0)
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-createdAt'));
    expect(getRowIds()).toEqual(['tx-b', 'tx-a', 'tx-c']);

    // Toggle recordedAt -> asc
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-createdAt'));
    expect(getRowIds()).toEqual(['tx-c', 'tx-a', 'tx-b']);

    // Sort by category -> default asc Thai localeCompare: 'เงินเดือน' / 'เดินทาง' / 'อาหาร'
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-category'));
    const expectedCatsAsc = [...sampleTransactions]
      .sort((a, b) => a.category.name.localeCompare(b.category.name, 'th'))
      .map(t => t.id);
    expect(getRowIds()).toEqual(expectedCatsAsc);

    // Toggle category -> desc
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-category'));
    expect(getRowIds()).toEqual([...expectedCatsAsc].reverse());

    // Sort by account -> default asc Thai localeCompare: 'กสิกร', 'ไทยพาณิชย์', 'ออมสิน'
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-account'));
    const expectedAccsAsc = [...sampleTransactions]
      .sort((a, b) => a.account.name.localeCompare(b.account.name, 'th'))
      .map(t => t.id);
    expect(getRowIds()).toEqual(expectedAccsAsc);

    // Toggle account -> desc
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-account'));
    expect(getRowIds()).toEqual([...expectedAccsAsc].reverse());

    // Sort by amount -> default desc (signed: +2000 tx-b, -100 tx-c, -500 tx-a)
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-amount'));
    expect(getRowIds()).toEqual(['tx-b', 'tx-c', 'tx-a']);

    // Toggle amount -> asc (signed: -500 tx-a, -100 tx-c, +2000 tx-b)
    fireEvent.click(screen.getByTestId('transactions-table-btn-sort-amount'));
    expect(getRowIds()).toEqual(['tx-a', 'tx-c', 'tx-b']);
  });

  it('Save & Add Another keeps modal open, resets all fields cleanly, refreshes table, and blocks double-submit', async () => {
    let resolveFirstPost!: (v: any) => void;
    (api.post as any)
      .mockImplementationOnce(() => new Promise(res => { resolveFirstPost = res; }))
      .mockResolvedValueOnce({ data: { message: 'Transaction created' } });

    render(<TransactionsPage />);
    await screen.findByTestId('transactions-table-row-tx-a');

    // Open Add Modal
    fireEvent.click(screen.getByTestId('transactions-list-btn-add-tx'));

    const amountInput = screen.getByTestId('transactions-form-input-amount') as HTMLInputElement;
    const categorySelect = screen.getByTestId('transactions-form-sel-category') as HTMLSelectElement;
    const fromSelect = screen.getByTestId('transactions-form-sel-from-account') as HTMLSelectElement;
    const toSelect = screen.getByTestId('transactions-form-sel-to-account') as HTMLSelectElement;
    const descInput = screen.getByTestId('transactions-form-input-description') as HTMLTextAreaElement;
    const dateInput = screen.getByTestId('transactions-form-input-date') as HTMLInputElement;
    const saveAndContinueBtn = screen.getByTestId('transactions-form-btn-save-and-continue') as HTMLButtonElement;
    const saveBtn = screen.getByTestId('transactions-form-btn-submit') as HTMLButtonElement;
    const modalOverlay = saveAndContinueBtn.closest('.fixed') as HTMLElement;

    expect(modalOverlay.className).toContain('pointer-events-auto');

    // Fill all fields for transaction #1
    fireEvent.change(amountInput, { target: { value: '250' } });
    fireEvent.change(categorySelect, { target: { value: 'cat-travel' } });
    fireEvent.change(fromSelect, { target: { value: 'acc-kbank' } });
    fireEvent.change(descInput, { target: { value: 'รายการที่ 1' } });
    fireEvent.change(dateInput, { target: { value: '2026-12-05' } });

    // Double-click Save & Add Another rapidly while request #1 is in flight
    fireEvent.click(saveAndContinueBtn);
    fireEvent.click(saveAndContinueBtn);

    expect(api.post).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(saveAndContinueBtn.disabled).toBe(true);
      expect(saveBtn.disabled).toBe(true);
    });

    const getCallsBeforeResolve = (api.get as any).mock.calls.filter((c: any[]) => c[0] === '/transactions').length;

    // Resolve request #1
    resolveFirstPost({ data: { message: 'Transaction created' } });

    await waitFor(() => {
      expect(screen.getByText('alert.created')).toBeInTheDocument();
      expect(saveAndContinueBtn.disabled).toBe(false);
    });

    // Modal MUST stay open and ALL fields reset cleanly to defaults
    expect(modalOverlay.className).toContain('pointer-events-auto');
    expect(amountInput.value).toBe('');
    expect(descInput.value).toBe('');
    expect(fromSelect.value).toBe('');
    expect(toSelect.value).toBe('');
    expect(dateInput.value).toBe(format(new Date(), 'yyyy-MM-dd'));
    expect(categorySelect.value).toBe('cat-food'); // default first EXPENSE category from resetForm()

    // Table refreshed via GET /transactions
    await waitFor(() => {
      const getCallsAfter = (api.get as any).mock.calls.filter((c: any[]) => c[0] === '/transactions').length;
      expect(getCallsAfter).toBeGreaterThan(getCallsBeforeResolve);
    });

    // Now enter transaction #2 immediately and click normal Save -> closes modal
    fireEvent.change(amountInput, { target: { value: '450' } });
    fireEvent.change(fromSelect, { target: { value: 'acc-scb' } });
    fireEvent.change(descInput, { target: { value: 'รายการที่ 2' } });
    fireEvent.submit(saveBtn.closest('form')!);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledTimes(2);
      expect(modalOverlay.className).toContain('pointer-events-none');
    });
  });

  it('hides Save & Add Another button when editing an existing transaction', async () => {
    render(<TransactionsPage />);
    const editBtn = await screen.findByTestId('transactions-row-btn-edit-tx-a');
    fireEvent.click(editBtn);

    expect(screen.queryByTestId('transactions-form-btn-save-and-continue')).not.toBeInTheDocument();
    expect(screen.getByTestId('transactions-form-btn-submit')).toBeInTheDocument();
  });
});
