import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import CashflowHealthWidget from '../features/dashboard-overview/components/CashflowHealthWidget';

describe('CashflowHealthWidget - Component Test', () => {
  const mockOnOpenSettings = vi.fn();

  it('renders SAFE status with correct colors', () => {
    render(
      <CashflowHealthWidget 
        remaining={85000} 
        status="SAFE" 
        onOpenSettings={mockOnOpenSettings} 
      />
    );

    expect(screen.getByText(/ปลอดภัยมาก/i)).toBeDefined();
    expect(screen.getByText(/85,000/i)).toBeDefined();
    // Check if the text has emerald classes
    const statusText = screen.getByText(/ปลอดภัยมาก/i);
    expect(statusText.className).toContain('text-emerald');
  });

  it('renders WATCH status with correct colors', () => {
    render(
      <CashflowHealthWidget 
        remaining={45000} 
        status="WATCH" 
        onOpenSettings={mockOnOpenSettings} 
      />
    );

    expect(screen.getByText(/เฝ้าระวัง/i)).toBeDefined();
    expect(screen.getByText(/45,000/i)).toBeDefined();
    const statusText = screen.getByText(/เฝ้าระวัง/i);
    expect(statusText.className).toContain('text-amber');
  });

  it('renders DANGER status with correct colors', () => {
    render(
      <CashflowHealthWidget 
        remaining={15000} 
        status="DANGER" 
        onOpenSettings={mockOnOpenSettings} 
      />
    );

    expect(screen.getByText(/ระดับอันตราย/i)).toBeDefined();
    expect(screen.getByText(/15,000/i)).toBeDefined();
    const statusText = screen.getByText(/ระดับอันตราย/i);
    expect(statusText.className).toContain('text-rose');
  });

  it('triggers settings callback when gear icon clicked', () => {
    render(
      <CashflowHealthWidget 
        remaining={50000} 
        status="WATCH" 
        onOpenSettings={mockOnOpenSettings} 
      />
    );

    const settingsBtn = screen.getByTestId('dashboard-cashflow-btn-settings');
    fireEvent.click(settingsBtn);
    expect(mockOnOpenSettings).toHaveBeenCalled();
  });

  it('renders all cashflow accounts in full without horizontal scroll or name truncation (NEX-103)', () => {
    render(
      <CashflowHealthWidget
        remaining={4205.9}
        status="DANGER"
        onOpenSettings={mockOnOpenSettings}
        accounts={[
          { id: 'acc-1', name: 'กสิกร Cashflow', balance: 484.7, status: 'DANGER' },
          { id: 'acc-2', name: 'ไทยพาณิชย์ Cashflow', balance: 1426.2, status: 'DANGER' },
          { id: 'acc-3', name: 'กรุงเทพ Cashflow', balance: 2295, status: 'DANGER' },
        ]}
      />
    );

    const listEl = screen.getByTestId('dashboard-cashflow-list-accounts');
    expect(listEl.className).toContain('flex-wrap');
    expect(listEl.className).not.toContain('overflow-x-auto');
    expect(listEl.className).not.toContain('max-w-[420px]');

    const kbank = screen.getByText('กสิกร Cashflow');
    const scb = screen.getByText('ไทยพาณิชย์ Cashflow');
    const bbl = screen.getByText('กรุงเทพ Cashflow');
    expect(kbank).toBeDefined();
    expect(scb).toBeDefined();
    expect(bbl).toBeDefined();
    expect(kbank.className).not.toContain('truncate');
    expect(kbank.className).not.toContain('max-w-[72px]');
  });
});
