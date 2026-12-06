import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDashboardCockpitHandler } from '../../controllers/dashboard.controller';
import { prisma } from '../../lib/prisma';

// Mock Prisma client
vi.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
    loan: { findMany: vi.fn() },
    organization: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    goal: { findMany: vi.fn() },
    systemConfig: { findUnique: vi.fn() }
  }
}));

describe('Dashboard Controller - getDashboardCockpitHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should fetch data in parallel and return the cockpit financial stats', async () => {
    // 1. Setup Mock Data
    const mockAccounts = [
      { id: '1', name: 'Savings Account', type: 'BANK', isPersonal: true, asset: { amount: 50000 } },
      { id: '2', name: 'Credit Card', type: 'LIABILITY', isPersonal: true, liability: { amount: -15000 } }
    ];
    
    const mockTransactions = [
      { 
        id: 'tx1', 
        amount: 20000, 
        date: new Date('2026-05-01T10:00:00Z'), 
        type: { behavior: 'INCOME' },
        account: { type: 'BANK' }
      }
    ];

    (prisma.account.findMany as any).mockResolvedValue(mockAccounts);
    (prisma.transaction.findMany as any).mockResolvedValue(mockTransactions);
    (prisma.loan.findMany as any).mockResolvedValue([]);
    (prisma.goal.findMany as any).mockResolvedValue([]);
    (prisma.organization.findUnique as any).mockResolvedValue({ id: 'org-1', name: 'Nexworth Org' });
    (prisma.systemConfig.findUnique as any).mockResolvedValue(null);

    // 2. Mock Fastify Request & Reply
    const request = {
      user: { sub: 'user-1', organizationId: 'org-1' },
      query: { year: '2026', month: '4' }, // May (0-indexed)
      log: { error: vi.fn() }
    } as any;

    const reply = {
      send: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis()
    } as any;

    // 3. Execute Handler
    await getDashboardCockpitHandler(request, reply);

    // 4. Assertions
    // Verify parallel queries were executed
    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-1', isActive: true },
      include: { asset: true, liability: true }
    });
    expect(prisma.transaction.findMany).toHaveBeenCalled();

    // Verify response payload
    expect(reply.send).toHaveBeenCalled();
    const responsePayload = reply.send.mock.calls[0][0];
    
    expect(responsePayload).toHaveProperty('currency', '฿');
    expect(responsePayload.summary).toHaveProperty('totalAssets', 50000);
    expect(responsePayload.summary).toHaveProperty('totalLiabilities', 15000);
    expect(responsePayload.summary).toHaveProperty('netWorth', 35000); // 50000 - 15000
    
    expect(responsePayload).toHaveProperty('health');
    expect(responsePayload).toHaveProperty('monthlyCashflow');
    expect(responsePayload).toHaveProperty('assetsByAccount');
  });

  it('should calculate cashflow health status correctly based on user settings', async () => {
    // 1. Setup Mock Data with SAFE status (Income 100k - Expense 10k = 90k > 70k safe zone)
    const mockAccounts = [
      { id: '1', name: 'Cashflow Account', type: 'CASHFLOW', isPersonal: true, asset: { amount: 85000 } }
    ];
    const mockTransactions = [
      { 
        id: 'tx1', amount: 100000, date: new Date('2026-05-01T10:00:00Z'), 
        type: { behavior: 'INCOME' }, account: { type: 'CASHFLOW' }
      },
      { 
        id: 'tx2', amount: 10000, date: new Date('2026-05-02T10:00:00Z'), 
        type: { behavior: 'EXPENSE' }, account: { type: 'CASHFLOW' }
      }
    ];

    (prisma.account.findMany as any).mockResolvedValue(mockAccounts);
    (prisma.transaction.findMany as any).mockResolvedValue(mockTransactions);
    (prisma.goal.findMany as any).mockResolvedValue([]);
    (prisma.user.findUnique as any).mockResolvedValue({ 
      id: 'user-1', liquidityDangerZone: 30000, liquiditySafeZone: 70000 
    });
    (prisma.systemConfig.findUnique as any).mockResolvedValue(null);

    const request = {
      user: { sub: 'user-1', organizationId: 'org-1' },
      query: { year: '2026', month: '4' }, // May
      log: { info: vi.fn(), error: vi.fn() }
    } as any;

    const reply = { send: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis() } as any;

    await getDashboardCockpitHandler(request, reply);

    const responsePayload = reply.send.mock.calls[0][0];
    expect(responsePayload.summary.cashflowStatus).toBe('SAFE');
    expect(responsePayload.summary.liquiditySafeZone).toBe(70000);
    expect(responsePayload.summary.liquidityDangerZone).toBe(30000);
  });

  it('should handle errors gracefully and return 500 status', async () => {
    // Force an error
    (prisma.account.findMany as any).mockRejectedValue(new Error('Database timeout'));

    const request = {
      user: { sub: 'user-1', organizationId: 'org-1' },
      query: {},
      log: { error: vi.fn() }
    } as any;

    const reply = {
      send: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis()
    } as any;

    await getDashboardCockpitHandler(request, reply);

    // Verify error handling
    expect(request.log.error).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(500);
    expect(reply.send).toHaveBeenCalledWith({ error: 'Internal Server Error' });
  });

  it('excludes BALANCE_ADJUSTMENT, prevents transfer double-counting, and switches KPIs between annual & monthly modes (NEX-103)', async () => {
    const mockAccounts = [
      { id: 'acc-cf', name: 'กสิกร Cashflow', type: 'CASHFLOW', tag: 'Cashflow', isPersonal: true, asset: { id: 'a-cf', amount: 112000 } },
      { id: 'acc-sav', name: 'ออมสิน สำรอง', type: 'SAVING', tag: null, isPersonal: true, asset: { id: 'a-sav', amount: 88000 } },
      { id: 'acc-cc', name: 'บัตรเครดิต', type: 'LIABILITY', tag: null, isPersonal: true, liability: { id: 'l-cc', amount: 35000 } },
    ];

    const mockTransactions = [
      // Dec 2025 opening balance adjustments — must NOT pollute 2025 Dec cashflow
      {
        id: 'tx-adj-1', accountId: 'acc-sav', amount: 100000, direction: 'TO',
        date: new Date('2025-12-31T16:59:59.000Z'),
        type: { behavior: 'BALANCE_ADJUSTMENT', cashflowBucket: null, assetMultiplier: 1, liabMultiplier: 1 },
        category: { systemKey: 'BALANCE_ADJUSTMENT_SYS' },
        account: { id: 'acc-sav', type: 'SAVING' },
      },
      {
        id: 'tx-adj-2', accountId: 'acc-cc', amount: 20000, direction: null,
        date: new Date('2025-12-31T16:59:59.000Z'),
        type: { behavior: 'BALANCE_ADJUSTMENT', cashflowBucket: null, assetMultiplier: 1, liabMultiplier: 1 },
        category: { systemKey: 'BALANCE_ADJUSTMENT_SYS' },
        account: { id: 'acc-cc', type: 'LIABILITY' },
      },
      // Jan 2026: Salary 40k, Expense 10k, Linked Transfer CF -> SAV 8k
      {
        id: 'tx-jan-inc', accountId: 'acc-cf', amount: 40000, direction: 'TO',
        date: new Date('2026-01-15T10:00:00.000Z'),
        type: { behavior: 'INCOME', cashflowBucket: 'income', assetMultiplier: 1, liabMultiplier: -1 },
        account: { id: 'acc-cf', type: 'CASHFLOW' },
      },
      {
        id: 'tx-jan-exp', accountId: 'acc-cf', amount: 10000, direction: 'FROM',
        date: new Date('2026-01-16T10:00:00.000Z'),
        type: { behavior: 'EXPENSE', cashflowBucket: 'expense', assetMultiplier: -1, liabMultiplier: 1 },
        account: { id: 'acc-cf', type: 'CASHFLOW' },
      },
      {
        id: 'tx-jan-tr-from', accountId: 'acc-cf', amount: 8000, direction: 'FROM', linkedTransactionId: 'tx-jan-tr-to',
        date: new Date('2026-01-20T10:00:00.000Z'),
        type: { behavior: 'INTERNAL_TRANSFER', cashflowBucket: null, assetMultiplier: 1, liabMultiplier: -1 },
        category: { systemKey: 'TRANSFER_OUT' },
        account: { id: 'acc-cf', type: 'CASHFLOW' },
      },
      {
        id: 'tx-jan-tr-to', accountId: 'acc-sav', amount: 8000, direction: 'TO', linkedTransactionId: 'tx-jan-tr-from',
        date: new Date('2026-01-20T10:00:00.000Z'),
        type: { behavior: 'INTERNAL_TRANSFER', cashflowBucket: null, assetMultiplier: 1, liabMultiplier: -1 },
        category: { systemKey: 'TRANSFER_IN' },
        account: { id: 'acc-sav', type: 'SAVING' },
      },
      // May 2026: Salary 60k, Credit Card Expense 15k (expense ONLY, not debt!), Outbound withdrawal SAV -> CF 20k (NOT saving!)
      {
        id: 'tx-may-inc', accountId: 'acc-cf', amount: 60000, direction: 'TO',
        date: new Date('2026-05-05T10:00:00.000Z'),
        type: { behavior: 'INCOME', cashflowBucket: 'income', assetMultiplier: 1, liabMultiplier: -1 },
        account: { id: 'acc-cf', type: 'CASHFLOW' },
      },
      {
        id: 'tx-may-cc-exp', accountId: 'acc-cc', amount: 15000, direction: 'FROM',
        date: new Date('2026-05-08T10:00:00.000Z'),
        type: { behavior: 'EXPENSE', cashflowBucket: 'expense', assetMultiplier: -1, liabMultiplier: 1 },
        account: { id: 'acc-cc', type: 'LIABILITY' },
      },
      {
        id: 'tx-may-wd-from', accountId: 'acc-sav', amount: 20000, direction: 'FROM', linkedTransactionId: 'tx-may-wd-to',
        date: new Date('2026-05-10T10:00:00.000Z'),
        type: { behavior: 'INTERNAL_TRANSFER', cashflowBucket: null, assetMultiplier: 1, liabMultiplier: -1 },
        category: { systemKey: 'TRANSFER_OUT' },
        account: { id: 'acc-sav', type: 'SAVING' },
      },
      {
        id: 'tx-may-wd-to', accountId: 'acc-cf', amount: 20000, direction: 'TO', linkedTransactionId: 'tx-may-wd-from',
        date: new Date('2026-05-10T10:00:00.000Z'),
        type: { behavior: 'INTERNAL_TRANSFER', cashflowBucket: null, assetMultiplier: 1, liabMultiplier: -1 },
        category: { systemKey: 'TRANSFER_IN' },
        account: { id: 'acc-cf', type: 'CASHFLOW' },
      },
    ];

    (prisma.account.findMany as any).mockResolvedValue(mockAccounts);
    (prisma.transaction.findMany as any).mockResolvedValue(mockTransactions);
    (prisma.goal.findMany as any).mockResolvedValue([]);
    (prisma.user.findUnique as any).mockResolvedValue(null);
    (prisma.systemConfig.findUnique as any).mockResolvedValue(null);

    const invoke = async (query: Record<string, string>) => {
      const reply = { send: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis() } as any;
      await getDashboardCockpitHandler({ user: { sub: 'u1', organizationId: 'org-1' }, query, log: { error: vi.fn() } } as any, reply);
      return reply.send.mock.calls[0][0];
    };

    // 1. 2025 Annual: rolls back all 2026 transactions & excludes BALANCE_ADJUSTMENT from Dec 2025 cashflow
    const res2025 = await invoke({ year: '2025', month: '11', viewMode: 'annual' });
    // Rollback from current: cf 112k - (40k - 10k - 8k + 60k + 20k = 102k) = 10k; sav 88k - (8k - 20k = -12k) = 100k; cc 35k - 15k = 20k
    expect(res2025.summary.totalAssets).toBe(110000);
    expect(res2025.summary.totalLiabilities).toBe(20000);
    expect(res2025.summary.netWorth).toBe(90000);
    expect(res2025.monthlyCashflow[11].saving).toBe(0);
    expect(res2025.monthlyCashflow[11].debt).toBe(0);
    expect(res2025.monthlyCashflow[11].net).toBe(0);
    expect(res2025.summary.emergencyMonths).toBe(0); // No expense in 2025 -> 0 (not liquid/1)

    // 2. Jan 2026 Monthly: rolls back May 2026 transactions; Jan KPIs reflect Jan only
    const resJan = await invoke({ year: '2026', month: '0', viewMode: 'monthly' });
    // Rollback May: cf 112k - (60k + 20k) = 32k; sav 88k - (-20k) = 108k; cc 35k - 15k = 20k
    expect(resJan.summary.totalAssets).toBe(140000);
    expect(resJan.summary.totalLiabilities).toBe(20000);
    expect(resJan.summary.netWorth).toBe(120000);
    expect(resJan.summary.savingRate).toBe(20); // 8,000 / 40,000 = 20%
    expect(resJan.summary.emergencyMonths).toBe(14); // 140,000 / 10,000 = 14 months
    expect(resJan.monthlyCashflow[0].saving).toBe(8000); // NOT double-counted 16,000

    // 3. May 2026 Monthly: credit card expense not counted as debt, withdrawal not counted as saving
    const resMay = await invoke({ year: '2026', month: '4', viewMode: 'monthly' });
    expect(resMay.summary.totalAssets).toBe(200000);
    expect(resMay.summary.totalLiabilities).toBe(35000);
    expect(resMay.summary.netWorth).toBe(165000);
    expect(resMay.monthlyCashflow[4].expense).toBe(15000);
    expect(resMay.monthlyCashflow[4].debt).toBe(0);
    expect(resMay.monthlyCashflow[4].saving).toBe(0);
    expect(resMay.monthlyCashflow[4].net).toBe(45000);
    expect(resMay.summary.savingRate).toBe(0);

    // 4. 2026 Annual: KPIs aggregate full year (savingRate = 8k / 100k = 8%, emergencyMonths uses 2 active expense months avg 12.5k)
    const resAnnual = await invoke({ year: '2026', month: '4', viewMode: 'annual' });
    expect(resAnnual.summary.viewMode).toBe('annual');
    expect(resAnnual.summary.totalAssets).toBe(200000);
    expect(resAnnual.summary.totalLiabilities).toBe(35000);
    expect(resAnnual.summary.netWorth).toBe(165000);
    expect(resAnnual.summary.periodIncome).toBe(100000);
    expect(resAnnual.summary.periodExpense).toBe(25000);
    expect(resAnnual.summary.savingRate).toBe(8); // 8,000 / 100,000 = 8%
    expect(resAnnual.summary.emergencyMonths).toBe(16); // 200,000 / (25,000 / 2) = 16 months
  });
});
