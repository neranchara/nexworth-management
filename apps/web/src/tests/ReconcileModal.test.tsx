import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import thMessages from '../../messages/th.json';
import ReconcileModal from '@/components/accounts/ReconcileModal';
import api from '@/lib/api';

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const renderModal = (props?: Partial<React.ComponentProps<typeof ReconcileModal>>) =>
  render(
    <NextIntlClientProvider locale="th" messages={thMessages}>
      <ReconcileModal isOpen={true} onClose={vi.fn()} {...props} />
    </NextIntlClientProvider>
  );

describe('NEX-95 — ReconcileModal (Balance Reconciliation & Data Sanitizer UI)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays dry-run mismatches and anomaly dates, enforces mandatory reason, and submits atomic repair', async () => {
    (api.get as any).mockResolvedValue({
      data: {
        summary: {
          totalAccounts: 2,
          matchedAccounts: 0,
          mismatchedAccounts: 2,
          anomalyDateCount: 1,
          duplicateWarningCount: 0,
          totalDriftAmount: 65000,
        },
        accounts: [
          {
            accountId: 'acc-1',
            accountName: 'กสิกร ออมทรัพย์',
            accountType: 'SAVING',
            bankName: 'KBank',
            isLiability: false,
            isActive: true,
            storedBalance: 99999,
            calculatedBalance: 50000,
            diff: 49999,
            isMatch: false,
            transactionCount: 3,
            duplicateWarnings: [],
          },
          {
            accountId: 'acc-2',
            accountName: 'บัตรเครดิตหลัก',
            accountType: 'LIABILITY',
            bankName: 'KBank',
            isLiability: true,
            isActive: true,
            storedBalance: 20000,
            calculatedBalance: 5000,
            diff: 15000,
            isMatch: false,
            transactionCount: 2,
            duplicateWarnings: [],
          },
        ],
        anomalyDates: [
          {
            transactionId: 'tx-bad-1',
            accountId: 'acc-1',
            accountName: 'กสิกร ออมทรัพย์',
            description: 'รายการปีพ.ศ.',
            amount: 50000,
            currentDate: '2569-05-10T00:00:00.000Z',
            currentYear: 2569,
            suggestedDate: '2026-05-10T00:00:00.000Z',
            reason: 'BUDDHIST_ERA_OFFSET',
          },
        ],
      },
    });

    (api.post as any).mockResolvedValue({
      data: {
        repairedBalancesCount: 2,
        sanitizedDatesCount: 1,
        report: {
          summary: {
            totalAccounts: 2,
            matchedAccounts: 2,
            mismatchedAccounts: 0,
            anomalyDateCount: 0,
            duplicateWarningCount: 0,
            totalDriftAmount: 0,
          },
          accounts: [],
          anomalyDates: [],
        },
      },
    });

    const onRepaired = vi.fn();
    renderModal({ onRepaired });

    expect(await screen.findByTestId('reconcile-stat-mismatched')).toHaveTextContent('2');
    expect(screen.getByTestId('reconcile-stat-anomalies')).toHaveTextContent('1');
    expect(screen.getByTestId('reconcile-row-acc-1')).toBeInTheDocument();
    expect(screen.getByTestId('reconcile-row-acc-2')).toBeInTheDocument();
    expect(screen.getByTestId('reconcile-anomaly-row-tx-bad-1')).toBeInTheDocument();

    // Submit button MUST stay disabled until reason >= 3 characters
    const repairBtn = screen.getByTestId('reconcile-btn-repair');
    expect(repairBtn).toBeDisabled();

    fireEvent.change(screen.getByTestId('reconcile-input-reason'), {
      target: { value: 'ซ่อมยอดหลังย้ายข้อมูล' },
    });
    expect(repairBtn).not.toBeDisabled();

    fireEvent.click(repairBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/accounts/reconcile', {
        reason: 'ซ่อมยอดหลังย้ายข้อมูล',
        repairBalances: true,
        sanitizeDates: true,
      });
    });

    expect(await screen.findByTestId('reconcile-all-healthy')).toBeInTheDocument();
    expect(screen.getByTestId('reconcile-stat-mismatched')).toHaveTextContent('0');
    expect(screen.getByTestId('reconcile-stat-anomalies')).toHaveTextContent('0');
    expect(onRepaired).toHaveBeenCalledTimes(1);
  });

  it('shows healthy state directly when dry-run reports zero issues', async () => {
    (api.get as any).mockResolvedValue({
      data: {
        summary: {
          totalAccounts: 3,
          matchedAccounts: 3,
          mismatchedAccounts: 0,
          anomalyDateCount: 0,
          duplicateWarningCount: 0,
          totalDriftAmount: 0,
        },
        accounts: [],
        anomalyDates: [],
      },
    });

    renderModal();

    expect(await screen.findByTestId('reconcile-all-healthy')).toBeInTheDocument();
    expect(screen.queryByTestId('reconcile-btn-repair')).toBeNull();
  });
});
