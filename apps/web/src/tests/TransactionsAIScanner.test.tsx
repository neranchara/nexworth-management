import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import thMessages from '../../messages/th.json';
import TransactionsPage from '@/app/dashboard/transactions/page';
import api from '@/lib/api';
import { scanAmountFromImage } from '@/utils/ocrScanner';
import { scanQRFromImage } from '@/utils/qrScanner';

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

vi.mock('@/utils/ocrScanner', () => ({
  scanAmountFromImage: vi.fn(),
}));

vi.mock('@/utils/qrScanner', () => ({
  scanQRFromImage: vi.fn(),
}));

const renderPage = () =>
  render(
    <NextIntlClientProvider locale="th" messages={thMessages}>
      <TransactionsPage />
    </NextIntlClientProvider>
  );

describe('NEX-92 — Transactions AI Slip Scanner (OCR + QR + /ai/verify-slip)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/transactions') return Promise.resolve({ data: { transactions: [] } });
      if (url === '/accounts') {
        return Promise.resolve({
          data: {
            accounts: [
              { id: 'acc-inactive', name: 'KBank ปิดแล้ว', type: 'CASHFLOW', isActive: false, bank: { name: 'KBank' } },
              { id: 'acc-scb', name: 'ไทยพาณิชย์ หลัก', type: 'CASHFLOW', isActive: true, bank: { name: 'SCB' } },
              { id: 'acc-kbank', name: 'กสิกร Cashflow', type: 'CASHFLOW', isActive: true, bank: { name: 'KBank' } },
            ],
          },
        });
      }
      if (url === '/types') {
        return Promise.resolve({
          data: {
            types: [{ id: 'type-exp', name: 'รายจ่าย', behavior: 'EXPENSE', isActive: true }],
          },
        });
      }
      if (url === '/categories') {
        return Promise.resolve({
          data: {
            categories: [
              { id: 'cat-general', name: 'ทั่วไป', typeId: 'type-exp', isActive: true },
              { id: 'cat-food', name: 'อาหารและเครื่องดื่ม', typeId: 'type-exp', isActive: true },
            ],
          },
        });
      }
      if (url === '/configs') return Promise.resolve({ data: { data: [] } });
      return Promise.resolve({ data: {} });
    });
  });

  it('opens Add modal with Smart Slip Scanner visible when clicking header scan button', async () => {
    renderPage();

    const scannerBtn = await screen.findByTestId('transactions-header-btn-scan-slip');
    fireEvent.click(scannerBtn);

    expect(await screen.findByText('AI Slip Intelligence')).toBeInTheDocument();
    expect(screen.getByTestId('transactions-btn-scan-slip')).toBeInTheDocument();
    expect(screen.getByTestId('ai-scanner-input')).toBeInTheDocument();
  });

  it('autofills amount, date, Thai description, active KBank account, and category from OCR + /ai/verify-slip', async () => {
    (scanAmountFromImage as any).mockResolvedValue({
      amount: '150.50',
      text: 'KBank Slip อาหารและเครื่องดื่ม 150.50',
    });
    (scanQRFromImage as any).mockResolvedValue('00410006000001010300402200461');
    (api.post as any).mockResolvedValue({
      data: {
        success: true,
        data: {
          amount: 150.5,
          transTime: '2026-05-14T10:00:00.000Z',
          receiverName: 'เนรัญชรา (KBank)',
          bankName: 'KBank',
          category: 'อาหารและเครื่องดื่ม',
        },
      },
    });

    renderPage();

    fireEvent.click(await screen.findByTestId('transactions-header-btn-scan-slip'));
    const input = screen.getByTestId('ai-scanner-input');
    const file = new File(['dummy slip'], 'slip.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/ai/verify-slip', {
        payload: '00410006000001010300402200461',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('transactions-form-input-amount')).toHaveValue(150.5);
    });
    expect(screen.getByTestId('transactions-form-input-date')).toHaveValue('2026-05-14');
    expect(screen.getByTestId('transactions-form-input-description')).toHaveValue('โอนให้ เนรัญชรา (KBank)');
    // Active KBank account matched (must NOT pick inactive KBank account!)
    expect(screen.getByTestId('transactions-form-sel-from-account')).toHaveValue('acc-kbank');
    expect(screen.getByTestId('transactions-form-sel-category')).toHaveValue('cat-food');
    expect(screen.getByText('สแกนสลิปสำเร็จ!')).toBeInTheDocument();
    expect(screen.queryByText('สแกนไม่สำเร็จ กรุณาลองใหม่')).toBeNull();
  });

  it('gracefully keeps OCR amount and shows success toast even if /ai/verify-slip fails transiently', async () => {
    (scanAmountFromImage as any).mockResolvedValue({
      amount: '320.00',
      text: 'KBank Slip 320.00',
    });
    (scanQRFromImage as any).mockResolvedValue('qr-payload-network-fail');
    (api.post as any).mockRejectedValue(new Error('503 Service Unavailable'));

    renderPage();

    fireEvent.click(await screen.findByTestId('transactions-header-btn-scan-slip'));
    const input = screen.getByTestId('ai-scanner-input');
    const file = new File(['dummy slip'], 'slip.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByTestId('transactions-form-input-amount')).toHaveValue(320);
    });
    expect(screen.getByTestId('transactions-form-input-description')).toHaveValue('สแกนจากสลิปธนาคาร');
    expect(screen.getByText('สแกนสลิปสำเร็จ!')).toBeInTheDocument();
    expect(screen.queryByText('สแกนไม่สำเร็จ กรุณาลองใหม่')).toBeNull();
  });

  it('uses verified QR amount and safely falls back when transTime is invalid', async () => {
    (scanAmountFromImage as any).mockResolvedValue({ amount: null, text: '' });
    (scanQRFromImage as any).mockResolvedValue('qr-0461-invalid-date');
    (api.post as any).mockResolvedValue({
      data: {
        success: true,
        data: {
          amount: 8500,
          transTime: 'not-a-valid-date',
          receiverName: 'เนรัญชรา (KBank)',
          bankName: 'KBank',
        },
      },
    });

    renderPage();

    fireEvent.click(await screen.findByTestId('transactions-header-btn-scan-slip'));
    const input = screen.getByTestId('ai-scanner-input');
    const file = new File(['dummy slip'], 'slip.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByTestId('transactions-form-input-amount')).toHaveValue(8500);
    });
    expect((screen.getByTestId('transactions-form-input-date') as HTMLInputElement).value).toMatch(
      /^\d{4}-\d{2}-\d{2}$/
    );
    expect(screen.getByText('สแกนสลิปสำเร็จ!')).toBeInTheDocument();
  });

  it('shows failure toast when neither OCR nor QR extracts an amount', async () => {
    (scanAmountFromImage as any).mockResolvedValue({ amount: null, text: '' });
    (scanQRFromImage as any).mockResolvedValue(null);

    renderPage();

    fireEvent.click(await screen.findByTestId('transactions-header-btn-scan-slip'));
    const input = screen.getByTestId('ai-scanner-input');
    const file = new File(['blurry'], 'blurry.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('สแกนไม่สำเร็จ กรุณาลองใหม่')).toBeInTheDocument();
    expect(screen.queryByText('สแกนสลิปสำเร็จ!')).toBeNull();
  });
});
