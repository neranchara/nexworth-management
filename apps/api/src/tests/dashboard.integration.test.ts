/**
 * Integration Tests: Dashboard Cockpit 2-Zone Architecture (Live Balance Sheet + Period Cashflow) (NEX-103 / NEX-104)
 *
 * Full-stack HTTP -> Fastify -> Controller -> Real PostgreSQL -> Live Balance Sheet & Period KPI Verification.
 * Non-destructive: creates an isolated test organization in beforeAll and cleans it up in afterAll.
 *
 * Run: npx vitest run src/tests/dashboard.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('Dashboard API — Real Postgres Live Balance Sheet & Period Cashflow Integration (NEX-104)', () => {
  let server: FastifyInstance;
  let token: string;
  let orgId: string;
  let userId: string;

  let accCashflow1Id: string;
  let accCashflow2Id: string;
  let accSavingId: string;
  let accInvestId: string;
  let accCardId: string;

  let catIncomeId: string;
  let catExpenseId: string;
  let catTransferId: string;
  let typeBalAdjId: string;
  let catBalAdjId: string;

  const authHeaders = () => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    server = await buildServer();

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const org = await prisma.organization.create({
      data: { name: `DashboardInt Org ${suffix}` },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        email: `dash-int-${suffix}@nexworth.cc`,
        passwordHash: 'test-hash',
        organizationId: orgId,
        liquidityDangerZone: 30000,
        liquiditySafeZone: 70000,
      },
    });
    userId = user.id;

    const bank = await prisma.bank.create({
      data: { code: 'KBK', name: 'กสิกร ทดสอบ', color: '#00A950', isActive: true, organizationId: orgId },
    });

    const [aCf1, aCf2, aSav, aInv, aCard] = await Promise.all([
      prisma.account.create({
        data: { name: 'กสิกร Cashflow', type: 'CASHFLOW', tag: 'Cashflow', bankId: bank.id, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'ไทยพาณิชย์ Cashflow', type: 'CASHFLOW', tag: 'Cashflow', bankId: bank.id, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'ออมสิน สำรองครอบครัว', type: 'SAVING', bankId: bank.id, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'Dime พอร์ตหุ้น', type: 'STOCK', bankId: bank.id, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'บัตรเครดิตหลัก', type: 'LIABILITY', bankId: bank.id, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
    ]);
    accCashflow1Id = aCf1.id;
    accCashflow2Id = aCf2.id;
    accSavingId = aSav.id;
    accInvestId = aInv.id;
    accCardId = aCard.id;

    // Seed opening balances at 2025-12-31
    await Promise.all([
      prisma.asset.create({ data: { accountId: accCashflow1Id, amount: 50000, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accCashflow2Id, amount: 0, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accSavingId, amount: 100000, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accInvestId, amount: 50000, userId, organizationId: orgId } }),
      prisma.liability.create({ data: { accountId: accCardId, amount: 20000, userId, organizationId: orgId } }),
    ]);

    const [tInc, tExp, tTr, tAdj] = await Promise.all([
      prisma.transactionType.create({
        data: {
          name: 'รายรับ', behavior: 'INCOME', organizationId: orgId,
          defaultDirection: 'INBOUND', isExpenseLike: false, cashflowBucket: 'income',
          assetMultiplier: 1, liabMultiplier: -1, isActive: true,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'รายจ่าย', behavior: 'EXPENSE', organizationId: orgId,
          defaultDirection: 'OUTBOUND', isExpenseLike: true, cashflowBucket: 'expense',
          assetMultiplier: -1, liabMultiplier: 1, isActive: true,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'โอนภายใน', behavior: 'INTERNAL_TRANSFER', organizationId: orgId,
          defaultDirection: 'NEUTRAL', isExpenseLike: false, cashflowBucket: null,
          assetMultiplier: 1, liabMultiplier: -1, isActive: true,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'ปรับยอดเปิดบัญชี', behavior: 'BALANCE_ADJUSTMENT', organizationId: orgId,
          defaultDirection: 'NEUTRAL', isExpenseLike: false, cashflowBucket: null,
          assetMultiplier: 1, liabMultiplier: 1, isActive: true,
        },
      }),
    ]);
    typeBalAdjId = tAdj.id;

    const [cInc, cExp, cTr, cAdj] = await Promise.all([
      prisma.transactionCategory.create({ data: { name: 'เงินเดือน', typeId: tInc.id, organizationId: orgId } }),
      prisma.transactionCategory.create({ data: { name: 'อาหารและค่าใช้จ่าย', typeId: tExp.id, organizationId: orgId } }),
      prisma.transactionCategory.create({ data: { name: 'โยกย้ายเงิน', typeId: tTr.id, organizationId: orgId } }),
      prisma.transactionCategory.create({
        data: { name: 'ปรับยอดเปิดบัญชี', typeId: tAdj.id, organizationId: orgId, systemKey: 'BALANCE_ADJUSTMENT_SYS' },
      }),
    ]);
    catIncomeId = cInc.id;
    catExpenseId = cExp.id;
    catTransferId = cTr.id;
    catBalAdjId = cAdj.id;

    // 2025-12-31 opening BALANCE_ADJUSTMENT ledger rows
    await prisma.transaction.createMany({
      data: [
        { accountId: accCashflow1Id, typeId: typeBalAdjId, categoryId: catBalAdjId, amount: 50000, direction: null, description: 'Opening CF1', date: new Date('2025-12-31T12:00:00.000Z'), userId, organizationId: orgId },
        { accountId: accSavingId, typeId: typeBalAdjId, categoryId: catBalAdjId, amount: 100000, direction: null, description: 'Opening Sav', date: new Date('2025-12-31T12:00:00.000Z'), userId, organizationId: orgId },
        { accountId: accInvestId, typeId: typeBalAdjId, categoryId: catBalAdjId, amount: 50000, direction: null, description: 'Opening Inv', date: new Date('2025-12-31T12:00:00.000Z'), userId, organizationId: orgId },
        { accountId: accCardId, typeId: typeBalAdjId, categoryId: catBalAdjId, amount: 20000, direction: null, description: 'Opening Card', date: new Date('2025-12-31T12:00:00.000Z'), userId, organizationId: orgId },
      ],
    });

    token = jsonwebtoken.sign(
      { sub: userId, email: user.email, role: 'Admin', organizationId: orgId, orgName: org.name, isSystemAdmin: false },
      config.jwtSecret
    );
    await prisma.session.create({
      data: { userId, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });

    const postTx = async (payload: Record<string, any>) => {
      const res = await server.inject({
        method: 'POST',
        url: '/api/v1/transactions',
        headers: authHeaders(),
        payload,
      });
      expect(res.statusCode).toBe(201);
    };

    // Jan 2026: Salary +40,000, Expense -10,000, Transfer CF1->Saving 8,000, Transfer CF1->Invest 10,000
    await postTx({ toAccountId: accCashflow1Id, categoryId: catIncomeId, amount: 40000, description: 'เงินเดือน ม.ค.', date: '2026-01-15T10:00:00.000Z' });
    await postTx({ fromAccountId: accCashflow1Id, categoryId: catExpenseId, amount: 10000, description: 'ค่ากิน ม.ค.', date: '2026-01-18T10:00:00.000Z' });
    await postTx({ fromAccountId: accCashflow1Id, toAccountId: accSavingId, categoryId: catTransferId, amount: 8000, description: 'ออมเงิน ม.ค.', date: '2026-01-20T10:00:00.000Z' });
    await postTx({ fromAccountId: accCashflow1Id, toAccountId: accInvestId, categoryId: catTransferId, amount: 10000, description: 'ลงทุน ม.ค.', date: '2026-01-22T10:00:00.000Z' });

    // May 2026: Salary +60,000 into CF2, Card Expense 15,000, Withdrawal Saving -> CF2 20,000
    await postTx({ toAccountId: accCashflow2Id, categoryId: catIncomeId, amount: 60000, description: 'เงินเดือน พ.ค.', date: '2026-05-05T10:00:00.000Z' });
    await postTx({ fromAccountId: accCardId, categoryId: catExpenseId, amount: 15000, description: 'รูดบัตร พ.ค.', date: '2026-05-08T10:00:00.000Z' });
    await postTx({ fromAccountId: accSavingId, toAccountId: accCashflow2Id, categoryId: catTransferId, amount: 20000, description: 'ถอนสำรอง พ.ค.', date: '2026-05-10T10:00:00.000Z' });

    // Resulting LIVE current balances:
    // cf1 = 50k + 40k - 10k - 8k - 10k = 62,000
    // cf2 = 0 + 60k + 20k = 80,000
    // sav = 100k + 8k - 20k = 88,000
    // inv = 50k + 10k = 60,000
    // Total Assets = 290,000 (Liquid = 230,000), Total Liabilities = 35,000, Net Worth = 255,000
  }, 30000);

  afterAll(async () => {
    await new Promise(res => setTimeout(res, 150));
    if (orgId) {
      await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
      await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
      await prisma.goalAllocation.deleteMany({ where: { goal: { organizationId: orgId } } });
      await prisma.goal.deleteMany({ where: { organizationId: orgId } });
      await prisma.monthlyFinancialSnapshot.deleteMany({ where: { organizationId: orgId } });
      await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
      await prisma.asset.deleteMany({ where: { organizationId: orgId } });
      await prisma.liability.deleteMany({ where: { organizationId: orgId } });
      await prisma.account.deleteMany({ where: { organizationId: orgId } });
      await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
      await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
      await prisma.bank.deleteMany({ where: { organizationId: orgId } });
      await prisma.session.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { organizationId: orgId } });
      await prisma.organization.delete({ where: { id: orgId } });
    }
    if (server) await server.close();
  }, 30000);

  it('2025 Annual preserves Live Balance Sheet while returning 0 period cashflow & excluding BALANCE_ADJUSTMENT', async () => {
    const res = await server.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cockpit?year=2025&month=11&viewMode=annual',
      headers: authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // Zone 1 Live Balance Sheet stays consistent (never phantom negative / zero rollback)
    expect(body.summary.totalAssets).toBe(290000);
    expect(body.summary.totalLiabilities).toBe(35000);
    expect(body.summary.netWorth).toBe(255000);
    const cf1 = body.cashflowAccounts.find((a: any) => a.id === accCashflow1Id);
    const cf2 = body.cashflowAccounts.find((a: any) => a.id === accCashflow2Id);
    expect(cf1?.balance).toBe(62000);
    expect(cf2?.balance).toBe(80000);

    // Zone 2 Period Cashflow & pure-flow KPIs reflect 2025 (0 activity, BALANCE_ADJUSTMENT ignored)
    expect(body.summary.periodIncome).toBe(0);
    expect(body.summary.periodExpense).toBe(0);
    expect(body.summary.periodNet).toBe(0);
    expect(body.summary.savingRate).toBe(0);
    expect(body.summary.investmentRatio).toBe(0);
    expect(body.summary.emergencyMonths).toBe(0);
    expect(body.monthlyCashflow[11].saving).toBe(0);
    expect(body.monthlyCashflow[11].debt).toBe(0);
    expect(body.monthlyCashflow[11].invest).toBe(0);
    expect(body.monthlyCashflow[11].net).toBe(0);
  });

  it('Jan 2026 Monthly computes Jan-only cashflow and pure-flow Saving & Investment Rates', async () => {
    const res = await server.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cockpit?year=2026&month=0&viewMode=monthly',
      headers: authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.summary.viewMode).toBe('monthly');
    expect(body.summary.netWorth).toBe(255000);
    expect(body.summary.periodIncome).toBe(40000);
    expect(body.summary.periodExpense).toBe(10000);
    expect(body.summary.periodNet).toBe(30000);
    expect(body.monthlyCashflow[0].saving).toBe(8000);
    expect(body.monthlyCashflow[0].invest).toBe(10000);
    expect(body.summary.savingRate).toBe(20); // 8,000 / 40,000 = 20%
    expect(body.summary.investmentRatio).toBe(25); // 10,000 / 40,000 = 25% pure flow
    expect(body.summary.emergencyMonths).toBe(23); // Live liquid 230,000 / Jan expense 10,000 = 23 months
  });

  it('May 2026 Monthly ignores saving withdrawal & prevents credit-card expense double-count in debt', async () => {
    const res = await server.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cockpit?year=2026&month=4&viewMode=monthly',
      headers: authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.summary.netWorth).toBe(255000);
    expect(body.summary.periodIncome).toBe(60000);
    expect(body.summary.periodExpense).toBe(15000);
    expect(body.summary.periodNet).toBe(45000);
    expect(body.monthlyCashflow[4].debt).toBe(0);
    expect(body.monthlyCashflow[4].saving).toBe(0);
    expect(body.summary.savingRate).toBe(0);
    expect(body.summary.investmentRatio).toBe(0);
  });

  it('2026 Annual aggregates full-year income, expense, net, and pure-flow KPIs', async () => {
    const res = await server.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cockpit?year=2026&month=4&viewMode=annual',
      headers: authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.summary.viewMode).toBe('annual');
    expect(body.summary.netWorth).toBe(255000);
    expect(body.summary.periodIncome).toBe(100000);
    expect(body.summary.periodExpense).toBe(25000);
    expect(body.summary.periodNet).toBe(75000);
    expect(body.summary.savingRate).toBe(8); // 8,000 / 100,000 = 8.0%
    expect(body.summary.investmentRatio).toBe(10); // 10,000 / 100,000 = 10.0%
    // Live liquid 230,000 / avg monthly expense (25,000 / 2 = 12,500) = 18.4 months
    expect(body.summary.emergencyMonths).toBe(18.4);
  });
});
