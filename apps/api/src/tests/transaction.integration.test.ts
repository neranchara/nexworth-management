/**
 * Integration Tests: Transaction Concurrency, Balance Ledger & Dashboard (NEX-98 / NEX-101)
 *
 * Full-stack HTTP -> Fastify -> Controller -> Real PostgreSQL -> Balance Verification.
 * Non-destructive: creates an isolated test organization in beforeAll and cleans it up in afterAll.
 *
 * Run: npx vitest run src/tests/transaction.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('Transaction & Balance Ledger API — Real Postgres Integration (NEX-98 / NEX-101)', () => {
  let server: FastifyInstance;
  let token: string;
  let orgId: string;
  let userId: string;

  let accSavingId: string;
  let accGoldId: string;
  let accCashflowId: string;
  let accCardId: string;
  let accInactiveId: string;

  let typeExpenseId: string;
  let typeInvestId: string;
  let typeTransferId: string;

  let catExpenseId: string;
  let catGoldId: string;
  let catTransferId: string;

  const authHeaders = () => ({ authorization: `Bearer ${token}` });

  const getAssetAmount = async (accountId: string) => {
    const a = await prisma.asset.findUnique({ where: { accountId } });
    return a?.amount ?? 0;
  };

  const getLiabAmount = async (accountId: string) => {
    const l = await prisma.liability.findUnique({ where: { accountId } });
    return l?.amount ?? 0;
  };

  beforeAll(async () => {
    server = await buildServer();

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const org = await prisma.organization.create({
      data: { name: `TxIntTest Org ${suffix}` },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        email: `tx-int-${suffix}@nexworth.cc`,
        passwordHash: 'test-hash',
        organizationId: orgId,
      },
    });
    userId = user.id;

    // Seed org-scoped transaction types & categories
    const [tExp, tInv, tTrf] = await Promise.all([
      prisma.transactionType.create({
        data: {
          name: 'รายจ่าย',
          behavior: 'EXPENSE',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          isExpenseLike: true,
          cashflowBucket: 'expense',
          assetMultiplier: -1,
          liabMultiplier: 1,
          isActive: true,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'ลงทุน',
          behavior: 'INVESTMENT',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          isExpenseLike: false,
          cashflowBucket: 'invest',
          assetMultiplier: 1,
          liabMultiplier: -1,
          isActive: true,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'โอนภายใน',
          behavior: 'INTERNAL_TRANSFER',
          organizationId: orgId,
          defaultDirection: 'NEUTRAL',
          isExpenseLike: false,
          cashflowBucket: null,
          assetMultiplier: 1,
          liabMultiplier: -1,
          isActive: true,
        },
      }),
    ]);
    typeExpenseId = tExp.id;
    typeInvestId = tInv.id;
    typeTransferId = tTrf.id;

    const [cExp, cGold, cTrf] = await Promise.all([
      prisma.transactionCategory.create({
        data: { name: 'อาหาร', typeId: typeExpenseId, organizationId: orgId, isActive: true },
      }),
      prisma.transactionCategory.create({
        data: { name: 'ลงทุนทอง', typeId: typeInvestId, organizationId: orgId, isActive: true },
      }),
      prisma.transactionCategory.create({
        data: { name: 'โอนภายใน', typeId: typeTransferId, organizationId: orgId, isActive: true },
      }),
    ]);
    catExpenseId = cExp.id;
    catGoldId = cGold.id;
    catTransferId = cTrf.id;

    // Seed accounts + initial balances
    const [aSaving, aGold, aCash, aCard, aInactive] = await Promise.all([
      prisma.account.create({
        data: { name: 'ออมสิน ทดสอบ', type: 'SAVING', isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'ออมทอง ทดสอบ', type: 'GOLD', isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'ไทยพาณิชย์ ทดสอบ', type: 'CASHFLOW', isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'บัตรเครดิต UOB ทดสอบ', type: 'LIABILITY', isPersonal: false, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'บัญชีปิดแล้ว ทดสอบ', type: 'SAVING', isPersonal: true, isActive: false, userId, organizationId: orgId },
      }),
    ]);

    accSavingId = aSaving.id;
    accGoldId = aGold.id;
    accCashflowId = aCash.id;
    accCardId = aCard.id;
    accInactiveId = aInactive.id;

    await Promise.all([
      prisma.asset.create({ data: { accountId: accSavingId, amount: 100000, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accGoldId, amount: 0, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accCashflowId, amount: 0, userId, organizationId: orgId } }),
      prisma.liability.create({ data: { accountId: accCardId, amount: 30000, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accInactiveId, amount: 99999, userId, organizationId: orgId } }),
    ]);

    token = jsonwebtoken.sign(
      { sub: userId, email: user.email, role: 'Admin', organizationId: orgId },
      config.jwtSecret
    );
    await prisma.session.create({
      data: { userId, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
  });

  afterAll(async () => {
    // Allow async AuditLog writes from the final test to settle before cleanup
    await new Promise(res => setTimeout(res, 150));

    await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.loan.deleteMany({ where: { organizationId: orgId } });
    await prisma.monthlyFinancialSnapshot.deleteMany({ where: { organizationId: orgId } });
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
    await prisma.asset.deleteMany({ where: { organizationId: orgId } });
    await prisma.liability.deleteMany({ where: { organizationId: orgId } });
    await prisma.account.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });

    await server.close();
    await prisma.$disconnect();
  });

  it('concurrent double-submit PUT /transactions/:id serializes via FOR UPDATE without double-reversing or swapping legs (NEX-98)', async () => {
    // 1. Create transfer: accSaving -> accGold (35,000, INVESTMENT)
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accSavingId,
        toAccountId: accGoldId,
        categoryId: catGoldId,
        typeId: typeInvestId,
        amount: 35000,
        description: 'ออมทอง',
        date: '2026-11-19T00:00:00.000Z',
        direction: null,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdDest = createRes.json().transaction;
    const fromLegId = createdDest.linkedTransactionId as string;
    expect(fromLegId).toBeTruthy();

    expect(await getAssetAmount(accSavingId)).toBe(65000);
    expect(await getAssetAmount(accGoldId)).toBe(35000);
    expect(await getAssetAmount(accCashflowId)).toBe(0);

    // 2. Fire 2 concurrent PUTs on the FROM leg changing destination from accGold -> accCashflow
    //    (exact reproduction of the 2026-12-06 08:47:46 prod double-submit incident)
    const editPayload = {
      fromAccountId: accSavingId,
      toAccountId: accCashflowId,
      categoryId: catTransferId,
      typeId: typeTransferId,
      amount: 35000,
      description: 'ย้ายปลายทาง',
      date: '2026-11-19T00:00:00.000Z',
      direction: null,
    };

    const [res1, res2] = await Promise.all([
      server.inject({ method: 'PUT', url: `/api/v1/transactions/${fromLegId}`, headers: authHeaders(), payload: editPayload }),
      server.inject({ method: 'PUT', url: `/api/v1/transactions/${fromLegId}`, headers: authHeaders(), payload: editPayload }),
    ]);

    expect(res1.statusCode).toBe(200);
    expect(res2.statusCode).toBe(200);

    // Balances MUST be exact (no -35,000 on accGold and no +70,000 on accCashflow)
    expect(await getAssetAmount(accSavingId)).toBe(65000);
    expect(await getAssetAmount(accGoldId)).toBe(0);
    expect(await getAssetAmount(accCashflowId)).toBe(35000);

    // Verify FROM leg stayed FROM on accSaving (never swapped)
    const updatedFrom = await prisma.transaction.findUnique({ where: { id: fromLegId } });
    expect(updatedFrom?.accountId).toBe(accSavingId);
    expect(updatedFrom?.direction).toBe('FROM');

    // 3. Fire 2 concurrent DELETEs on the same transfer (only one 200, one 404, no double reversal)
    const [del1, del2] = await Promise.all([
      server.inject({ method: 'DELETE', url: `/api/v1/transactions/${fromLegId}`, headers: authHeaders() }),
      server.inject({ method: 'DELETE', url: `/api/v1/transactions/${fromLegId}`, headers: authHeaders() }),
    ]);

    expect([del1.statusCode, del2.statusCode].sort()).toEqual([200, 404]);
    expect(await getAssetAmount(accSavingId)).toBe(100000);
    expect(await getAssetAmount(accGoldId)).toBe(0);
    expect(await getAssetAmount(accCashflowId)).toBe(0);
  });

  it('GET /transactions attaches linkedTransaction summary even when partner leg is in another month (NEX-98)', async () => {
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accSavingId,
        toAccountId: accCashflowId,
        categoryId: catTransferId,
        typeId: typeTransferId,
        amount: 5000,
        description: 'โอนข้ามเดือน',
        date: '2026-11-15T00:00:00.000Z',
        direction: null,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const destTx = createRes.json().transaction;
    const fromTxId = destTx.linkedTransactionId as string;

    // Move partner leg into October so November query won't return it in the top-level list
    await prisma.transaction.update({
      where: { id: fromTxId },
      data: { date: new Date('2026-10-31T00:00:00.000Z') },
    });

    const listRes = await server.inject({
      method: 'GET',
      url: '/api/v1/transactions?month=11&year=2026',
      headers: authHeaders(),
    });
    expect(listRes.statusCode).toBe(200);
    const novTx = listRes.json().transactions.find((t: any) => t.id === destTx.id);
    expect(novTx).toBeTruthy();
    expect(novTx.linkedTransaction).toEqual(
      expect.objectContaining({
        id: fromTxId,
        accountId: accSavingId,
        direction: 'FROM',
      })
    );

    // Cleanup via API DELETE
    const delRes = await server.inject({
      method: 'DELETE',
      url: `/api/v1/transactions/${destTx.id}`,
      headers: authHeaders(),
    });
    expect(delRes.statusCode).toBe(200);
    expect(await getAssetAmount(accSavingId)).toBe(100000);
    expect(await getAssetAmount(accCashflowId)).toBe(0);
  });

  it('Credit card LIABILITY_PAYMENT create, edit, and delete preserve LIABILITY_PAYMENT behavior and exact balances (NEX-37 / NEX-98)', async () => {
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accSavingId,
        toAccountId: accCardId,
        categoryId: catExpenseId,
        typeId: typeExpenseId,
        amount: 10000,
        description: 'จ่ายบัตร UOB',
        date: '2026-12-06T00:00:00.000Z',
        direction: null,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const sourceTx = createRes.json().transaction;
    const liabLegId = sourceTx.linkedTransactionId as string;

    expect(await getAssetAmount(accSavingId)).toBe(90000);
    expect(await getLiabAmount(accCardId)).toBe(20000);

    // Edit payment amount 10,000 -> 12,000
    const editRes = await server.inject({
      method: 'PUT',
      url: `/api/v1/transactions/${sourceTx.id}`,
      headers: authHeaders(),
      payload: {
        fromAccountId: accSavingId,
        toAccountId: accCardId,
        categoryId: catExpenseId,
        typeId: typeExpenseId,
        amount: 12000,
        description: 'จ่ายบัตร UOB แก้ยอด',
        date: '2026-12-06T00:00:00.000Z',
        direction: null,
      },
    });
    expect(editRes.statusCode).toBe(200);
    expect(await getAssetAmount(accSavingId)).toBe(88000);
    expect(await getLiabAmount(accCardId)).toBe(18000);

    // Destination leg MUST remain LIABILITY_PAYMENT (not overwritten to INCOME)
    const liabLeg = await prisma.transaction.findUnique({
      where: { id: liabLegId },
      include: { type: true },
    });
    expect(liabLeg?.type.behavior).toBe('LIABILITY_PAYMENT');
    expect(liabLeg?.direction).toBe('TO');

    // Delete restores both accounts
    const delRes = await server.inject({
      method: 'DELETE',
      url: `/api/v1/transactions/${sourceTx.id}`,
      headers: authHeaders(),
    });
    expect(delRes.statusCode).toBe(200);
    expect(await getAssetAmount(accSavingId)).toBe(100000);
    expect(await getLiabAmount(accCardId)).toBe(30000);
  });

  it('BALANCE_ADJUSTMENT decrease stores signed direction (FROM for Asset, TO for Liability) and reverses cleanly on delete (NEX-98)', async () => {
    // 1. Decrease Asset: accSaving 100,000 -> 65,000 (delta = -35,000)
    const assetAdjRes = await server.inject({
      method: 'PUT',
      url: `/api/v1/financial-records/acc-${accSavingId}`,
      headers: authHeaders(),
      payload: { amount: 65000, type: 'ASSET', note: 'rebase asset down' },
    });
    expect(assetAdjRes.statusCode).toBe(200);
    expect(await getAssetAmount(accSavingId)).toBe(65000);

    const assetAdjTx = await prisma.transaction.findFirst({
      where: { accountId: accSavingId, type: { behavior: 'BALANCE_ADJUSTMENT' } },
      orderBy: { createdAt: 'desc' },
    });
    expect(assetAdjTx?.amount).toBe(35000);
    expect(assetAdjTx?.direction).toBe('FROM');

    // Deleting the downward adjustment MUST restore 100,000 (not drop to 30,000!)
    const delAssetAdj = await server.inject({
      method: 'DELETE',
      url: `/api/v1/transactions/${assetAdjTx!.id}`,
      headers: authHeaders(),
    });
    expect(delAssetAdj.statusCode).toBe(200);
    expect(await getAssetAmount(accSavingId)).toBe(100000);

    // 2. Decrease Liability: accCard 30,000 -> 18,000 (delta = -12,000)
    const liabAdjRes = await server.inject({
      method: 'PUT',
      url: `/api/v1/financial-records/acc-${accCardId}`,
      headers: authHeaders(),
      payload: { amount: 18000, type: 'LIABILITY', note: 'rebase liab down' },
    });
    expect(liabAdjRes.statusCode).toBe(200);
    expect(await getLiabAmount(accCardId)).toBe(18000);

    const liabAdjTx = await prisma.transaction.findFirst({
      where: { accountId: accCardId, type: { behavior: 'BALANCE_ADJUSTMENT' } },
      orderBy: { createdAt: 'desc' },
    });
    expect(liabAdjTx?.amount).toBe(12000);
    expect(liabAdjTx?.direction).toBe('TO');

    // Deleting the downward liability adjustment MUST restore 30,000
    const delLiabAdj = await server.inject({
      method: 'DELETE',
      url: `/api/v1/transactions/${liabAdjTx!.id}`,
      headers: authHeaders(),
    });
    expect(delLiabAdj.statusCode).toBe(200);
    expect(await getLiabAmount(accCardId)).toBe(30000);
  });

  it('Single Expense -> Transfer Investment -> Single Expense conversions keep categories, directions, and balances accurate (NEX-98)', async () => {
    // 1. Create single Expense 10,000 on accSaving
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accSavingId,
        categoryId: catExpenseId,
        typeId: typeExpenseId,
        amount: 10000,
        description: 'ค่าใช้จ่ายทดสอบ',
        date: '2026-11-20T00:00:00.000Z',
        direction: 'FROM',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const txId = createRes.json().transaction.id as string;
    expect(await getAssetAmount(accSavingId)).toBe(90000);

    // 2. Convert Single Expense -> Transfer Investment (accSaving -> accGold)
    const toTransferRes = await server.inject({
      method: 'PUT',
      url: `/api/v1/transactions/${txId}`,
      headers: authHeaders(),
      payload: {
        fromAccountId: accSavingId,
        toAccountId: accGoldId,
        categoryId: catGoldId,
        typeId: typeInvestId,
        amount: 10000,
        description: 'เปลี่ยนเป็นออมทอง',
        date: '2026-11-20T00:00:00.000Z',
        direction: null,
      },
    });
    expect(toTransferRes.statusCode).toBe(200);
    const linkedGoldId = toTransferRes.json().transaction.linkedTransactionId as string;
    expect(linkedGoldId).toBeTruthy();

    const [fromLeg, toLeg] = await Promise.all([
      prisma.transaction.findUnique({ where: { id: txId }, include: { category: true } }),
      prisma.transaction.findUnique({ where: { id: linkedGoldId }, include: { category: true } }),
    ]);
    expect(fromLeg?.direction).toBe('FROM');
    expect(fromLeg?.category.systemKey).toBe('TRANSFER_OUT');
    expect(toLeg?.direction).toBe('TO');
    expect(toLeg?.categoryId).toBe(catGoldId);
    expect(await getAssetAmount(accSavingId)).toBe(90000);
    expect(await getAssetAmount(accGoldId)).toBe(10000);

    // 3. Convert Transfer (editing the TO leg!) -> Single Expense on accSaving with direction=null
    const toSingleRes = await server.inject({
      method: 'PUT',
      url: `/api/v1/transactions/${linkedGoldId}`,
      headers: authHeaders(),
      payload: {
        accountId: accSavingId,
        fromAccountId: null,
        toAccountId: null,
        categoryId: catExpenseId,
        typeId: typeExpenseId,
        amount: 10000,
        description: 'เปลี่ยนกลับเป็นรายจ่าย',
        date: '2026-11-20T00:00:00.000Z',
        direction: null,
      },
    });
    expect(toSingleRes.statusCode).toBe(200);

    const deletedOldFrom = await prisma.transaction.findUnique({ where: { id: txId } });
    expect(deletedOldFrom).toBeNull();

    const singleTx = await prisma.transaction.findUnique({ where: { id: linkedGoldId } });
    expect(singleTx?.direction).toBe('FROM'); // Derived from new EXPENSE type (not stale INVESTMENT/TO)
    expect(singleTx?.linkedTransactionId).toBeNull();
    expect(await getAssetAmount(accGoldId)).toBe(0);
    expect(await getAssetAmount(accSavingId)).toBe(90000);

    // Cleanup
    const delRes = await server.inject({
      method: 'DELETE',
      url: `/api/v1/transactions/${linkedGoldId}`,
      headers: authHeaders(),
    });
    expect(delRes.statusCode).toBe(200);
    expect(await getAssetAmount(accSavingId)).toBe(100000);
  });

  it('GET /dashboard/cockpit excludes inactive accounts from totalAssets (NEX-BUG-13 / NEX-98)', async () => {
    const res = await server.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cockpit?year=2026&month=11',
      headers: authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    const { summary } = res.json();
    // Active personal assets: accSaving (100,000) + accGold (0) + accCashflow (0) = 100,000
    // Inactive accInactive (99,999) MUST be excluded!
    expect(summary.totalAssets).toBe(100000);
    expect(summary.totalLiabilities).toBe(30000);
    expect(summary.netWorth).toBe(70000);
  });
});
