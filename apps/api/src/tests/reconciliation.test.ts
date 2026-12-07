import { describe, it, expect } from 'vitest';
import {
  computeLedgerBalance,
  isAnomalyDate,
  suggestSanitizedDate,
  round2,
} from '../services/reconciliation.service.js';

describe('NEX-95 — Balance Reconciliation & Date Sanitizer Pure Logic', () => {
  it('computes Asset ledger balance accurately across INCOME, EXPENSE, TRANSFER, and BALANCE_ADJUSTMENT', () => {
    const balance = computeLedgerBalance(
      [
        { amount: 50000, direction: 'TO', type: { behavior: 'BALANCE_ADJUSTMENT' } },
        { amount: 30000.25, direction: 'TO', type: { behavior: 'INCOME' } },
        { amount: 12000.1, direction: 'FROM', type: { behavior: 'EXPENSE' } },
        { amount: 5000, direction: 'FROM', type: { behavior: 'INTERNAL_TRANSFER' } },
        { amount: 2500.05, direction: 'TO', type: { behavior: 'INTERNAL_TRANSFER' } },
      ],
      false
    );

    expect(balance).toBe(65500.2);
  });

  it('computes Liability (Credit Card) ledger balance accurately across EXPENSE, DEBT repayment, LIABILITY_PAYMENT, and BALANCE_ADJUSTMENT', () => {
    const balance = computeLedgerBalance(
      [
        // Opening credit card debt: +10,000 (FROM on liability adds to debt)
        { amount: 10000, direction: 'FROM', type: { behavior: 'BALANCE_ADJUSTMENT' } },
        // New card spend: +3,500.75 (EXPENSE FROM liability increases debt)
        { amount: 3500.75, direction: 'FROM', type: { behavior: 'EXPENSE' } },
        // Single-leg DEBT repayment: -2,000 (NEX-BUG-11: DEBT on liability always reduces debt even with FROM)
        { amount: 2000, direction: 'FROM', type: { behavior: 'DEBT' } },
        // Card bill payment transfer leg TO liability: -4,500.25 (TO liability reduces debt)
        { amount: 4500.25, direction: 'TO', type: { behavior: 'LIABILITY_PAYMENT' } },
      ],
      true
    );

    expect(balance).toBe(7000.5);
  });

  it('detects anomaly dates outside Safe Zone (1900–2100) and suggests BE->CE or createdAt fallback', () => {
    const createdAt = new Date('2026-12-01T08:30:00.000Z');

    // Valid CE date
    expect(isAnomalyDate(new Date('2026-05-14T10:00:00.000Z'))).toBe(false);

    // Thai Buddhist Era date (2569 -> 2026)
    const beDate = new Date(Date.UTC(2569, 4, 14, 10, 0, 0));
    expect(isAnomalyDate(beDate)).toBe(true);
    const beFix = suggestSanitizedDate(beDate, createdAt);
    expect(beFix.reason).toBe('BUDDHIST_ERA_OFFSET');
    expect(beFix.suggestedDate.getUTCFullYear()).toBe(2026);
    expect(beFix.suggestedDate.getUTCMonth()).toBe(4);
    expect(beFix.suggestedDate.getUTCDate()).toBe(14);

    // Garbage Excel serial year (46143 -> createdAt fallback)
    const garbageDate = new Date(Date.UTC(46143, 0, 1, 0, 0, 0));
    expect(isAnomalyDate(garbageDate)).toBe(true);
    const garbageFix = suggestSanitizedDate(garbageDate, createdAt);
    expect(garbageFix.reason).toBe('OUT_OF_SAFE_RANGE');
    expect(garbageFix.suggestedDate.toISOString()).toBe(createdAt.toISOString());

    // Year before 1900 (e.g. 1850 -> createdAt fallback)
    const oldDate = new Date(Date.UTC(1850, 0, 1));
    expect(isAnomalyDate(oldDate)).toBe(true);
    expect(suggestSanitizedDate(oldDate, createdAt).suggestedDate.toISOString()).toBe(
      createdAt.toISOString()
    );
  });

  it('round2 eliminates floating-point drift and negative zero', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(Object.is(round2(-0.0001), 0)).toBe(true);
  });
});
