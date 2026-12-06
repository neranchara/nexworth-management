/**
 * Integration Tests: Master Data Active/Inactive, Item Counts (_count) & Safe Reassign (NEX-100)
 *
 * Full-stack HTTP -> Fastify -> Controller -> Real PostgreSQL -> Balance & Count Verification.
 * Non-destructive: creates an isolated test organization in beforeAll and cleans it up in afterAll.
 *
 * Run: npx vitest run src/tests/master-data.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('Master Data API — Real Postgres Integration (NEX-100)', () => {
  let server: FastifyInstance;
  let token: string;
  let orgId: string;
  let userId: string;

  let bankKbankId: string;
  let accAId: string;
  let accBId: string;

  let typeExp1Id: string;
  let typeExp2Id: string;
  let typeIncId: string;

  let catFoodId: string;
  let catDrinkId: string;
  let catCommon1Id: string;
  let catUnique1Id: string;
  let catCommon2Id: string;
  let catSalaryId: string;

  const authHeaders = () => ({ authorization: `Bearer ${token}` });

  const getAssetAmount = async (accountId: string) => {
    const a = await prisma.asset.findUnique({ where: { accountId } });
    return a?.amount ?? 0;
  };

  beforeAll(async () => {
    server = await buildServer();

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const org = await prisma.organization.create({
      data: { name: `MasterDataInt Org ${suffix}` },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        email: `md-int-${suffix}@nexworth.cc`,
        passwordHash: 'test-hash',
        organizationId: orgId,
      },
    });
    userId = user.id;

    const bank = await prisma.bank.create({
      data: { code: 'KBK', name: 'กสิกร ทดสอบ', color: '#00A950', isActive: true, organizationId: orgId },
    });
    bankKbankId = bank.id;

    const [aA, aB] = await Promise.all([
      prisma.account.create({
        data: { name: 'บัญชี A', type: 'BANK', bankId: bankKbankId, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
      prisma.account.create({
        data: { name: 'บัญชี B', type: 'SAVING', bankId: bankKbankId, isPersonal: true, isActive: true, userId, organizationId: orgId },
      }),
    ]);
    accAId = aA.id;
    accBId = aB.id;

    await Promise.all([
      prisma.asset.create({ data: { accountId: accAId, amount: 10000, userId, organizationId: orgId } }),
      prisma.asset.create({ data: { accountId: accBId, amount: 5000, userId, organizationId: orgId } }),
    ]);

    const [tExp1, tExp2, tInc] = await Promise.all([
      prisma.transactionType.create({
        data: {
          name: 'รายจ่ายหลัก',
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
          name: 'รายจ่ายสำรอง',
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
          name: 'รายรับหลัก',
          behavior: 'INCOME',
          organizationId: orgId,
          defaultDirection: 'INBOUND',
          isExpenseLike: false,
          cashflowBucket: 'income',
          assetMultiplier: 1,
          liabMultiplier: -1,
          isActive: true,
        },
      }),
    ]);
    typeExp1Id = tExp1.id;
    typeExp2Id = tExp2.id;
    typeIncId = tInc.id;

    const [cFood, cDrink, cCommon1, cUnique1, cCommon2, cSalary] = await Promise.all([
      prisma.transactionCategory.create({ data: { name: 'อาหาร', typeId: typeExp1Id, organizationId: orgId, isActive: true } }),
      prisma.transactionCategory.create({ data: { name: 'เครื่องดื่ม', typeId: typeExp1Id, organizationId: orgId, isActive: true } }),
      prisma.transactionCategory.create({ data: { name: 'ทั่วไป', typeId: typeExp2Id, organizationId: orgId, isActive: true } }),
      prisma.transactionCategory.create({ data: { name: 'พิเศษ', typeId: typeExp2Id, organizationId: orgId, isActive: true } }),
      prisma.transactionCategory.create({ data: { name: 'ทั่วไป', typeId: typeIncId, organizationId: orgId, isActive: true } }),
      prisma.transactionCategory.create({ data: { name: 'เงินเดือน', typeId: typeIncId, organizationId: orgId, isActive: true } }),
    ]);
    catFoodId = cFood.id;
    catDrinkId = cDrink.id;
    catCommon1Id = cCommon1.id;
    catUnique1Id = cUnique1.id;
    catCommon2Id = cCommon2.id;
    catSalaryId = cSalary.id;

    token = jsonwebtoken.sign(
      { sub: userId, email: user.email, role: 'Admin', organizationId: orgId },
      config.jwtSecret
    );
    await prisma.session.create({
      data: { userId, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
  });

  afterAll(async () => {
    await new Promise(res => setTimeout(res, 150));

    await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.loan.deleteMany({ where: { organizationId: orgId } });
    await prisma.financialRecord.deleteMany({ where: { organizationId: orgId } });
    await prisma.monthlyFinancialSnapshot.deleteMany({ where: { organizationId: orgId } });
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
    await prisma.asset.deleteMany({ where: { organizationId: orgId } });
    await prisma.liability.deleteMany({ where: { organizationId: orgId } });
    await prisma.account.deleteMany({ where: { organizationId: orgId } });
    await prisma.bank.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });

    await server.close();
    await prisma.$disconnect();
  });

  it('Bank supports isActive toggle and GET /banks returns _count.accounts', async () => {
    const toggleOff = await server.inject({
      method: 'PUT',
      url: `/api/v1/banks/${bankKbankId}`,
      headers: authHeaders(),
      payload: { code: 'KBK', name: 'กสิกร ทดสอบ', color: '#00A950', isActive: false },
    });
    expect(toggleOff.statusCode).toBe(200);
    expect(toggleOff.json().bank.isActive).toBe(false);
    expect(toggleOff.json().bank._count.accounts).toBe(2);

    const listRes = await server.inject({ method: 'GET', url: '/api/v1/banks', headers: authHeaders() });
    expect(listRes.statusCode).toBe(200);
    const bankRow = listRes.json().banks.find((b: any) => b.id === bankKbankId);
    expect(bankRow.isActive).toBe(false);
    expect(bankRow._count.accounts).toBe(2);

    // Toggle back on
    const toggleOn = await server.inject({
      method: 'PUT',
      url: `/api/v1/banks/${bankKbankId}`,
      headers: authHeaders(),
      payload: { code: 'KBK', name: 'กสิกร ทดสอบ', color: '#00A950', isActive: true },
    });
    expect(toggleOn.statusCode).toBe(200);
    expect(toggleOn.json().bank.isActive).toBe(true);
  });

  it('POST /categories/:id/reassign moves transactions, updates _count, and rebalances when crossing EXPENSE -> INCOME', async () => {
    // Seed 1,000 expense in catFood on accA (10,000 -> 9,000)
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accAId,
        categoryId: catFoodId,
        typeId: typeExp1Id,
        amount: 1000,
        description: 'ข้าวเที่ยง',
        date: '2026-12-06T00:00:00.000Z',
        direction: 'FROM',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const txId = createRes.json().transaction.id as string;
    expect(await getAssetAmount(accAId)).toBe(9000);

    // 1. Reassign same type: catFood -> catDrink (balance stays 9,000)
    const moveSame = await server.inject({
      method: 'POST',
      url: `/api/v1/categories/${catFoodId}/reassign`,
      headers: authHeaders(),
      payload: { targetCategoryId: catDrinkId },
    });
    expect(moveSame.statusCode).toBe(200);
    expect(moveSame.json().movedCount).toBe(1);
    expect(await getAssetAmount(accAId)).toBe(9000);

    const catList1 = await server.inject({ method: 'GET', url: '/api/v1/categories', headers: authHeaders() });
    const foodRow = catList1.json().categories.find((c: any) => c.id === catFoodId);
    const drinkRow = catList1.json().categories.find((c: any) => c.id === catDrinkId);
    expect(foodRow._count.transactions).toBe(0);
    expect(drinkRow._count.transactions).toBe(1);

    // 2. Reassign across types: catDrink (EXPENSE) -> catSalary (INCOME)
    //    Reverses -1,000 (+1,000 -> 10,000) and applies +1,000 (-> 11,000), flipping direction FROM -> TO
    const moveCross = await server.inject({
      method: 'POST',
      url: `/api/v1/categories/${catDrinkId}/reassign`,
      headers: authHeaders(),
      payload: { targetCategoryId: catSalaryId },
    });
    expect(moveCross.statusCode).toBe(200);
    expect(await getAssetAmount(accAId)).toBe(11000);

    const updatedTx = await prisma.transaction.findUnique({ where: { id: txId } });
    expect(updatedTx?.categoryId).toBe(catSalaryId);
    expect(updatedTx?.typeId).toBe(typeIncId);
    expect(updatedTx?.direction).toBe('TO');

    // Cleanup tx (restores accA to 10,000)
    const del = await server.inject({ method: 'DELETE', url: `/api/v1/transactions/${txId}`, headers: authHeaders() });
    expect(del.statusCode).toBe(200);
    expect(await getAssetAmount(accAId)).toBe(10000);
  });

  it('POST /types/:id/reassign merges duplicate category names, moves unique categories, and rebalances accounts', async () => {
    // Seed 500 expense in catCommon1 (under typeExp2) on accA (10,000 -> 9,500)
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accAId,
        categoryId: catCommon1Id,
        typeId: typeExp2Id,
        amount: 500,
        description: 'ค่าใช้จ่ายทั่วไป',
        date: '2026-12-06T00:00:00.000Z',
        direction: 'FROM',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const txId = createRes.json().transaction.id as string;
    expect(await getAssetAmount(accAId)).toBe(9500);

    // Check GET /types _count before reassign
    const typesBefore = await server.inject({ method: 'GET', url: '/api/v1/types', headers: authHeaders() });
    const exp2Before = typesBefore.json().types.find((t: any) => t.id === typeExp2Id);
    expect(exp2Before._count.categories).toBe(2); // ทั่วไป + พิเศษ
    expect(exp2Before._count.transactions).toBe(1);

    // Reassign typeExp2 (EXPENSE) -> typeInc (INCOME)
    const reassignRes = await server.inject({
      method: 'POST',
      url: `/api/v1/types/${typeExp2Id}/reassign`,
      headers: authHeaders(),
      payload: { targetTypeId: typeIncId },
    });
    expect(reassignRes.statusCode).toBe(200);
    expect(reassignRes.json()).toMatchObject({
      movedCategories: 1, // พิเศษ moved
      mergedCategories: 1, // ทั่วไป merged into catCommon2Id
      movedTransactions: 1,
    });

    // Balance swings -500 -> +500 => 10,500
    expect(await getAssetAmount(accAId)).toBe(10500);

    // Verify catCommon1 was merged & removed, catUnique1 moved to typeIncId, tx re-pointed to catCommon2Id
    expect(await prisma.transactionCategory.findUnique({ where: { id: catCommon1Id } })).toBeNull();
    const movedUnique = await prisma.transactionCategory.findUnique({ where: { id: catUnique1Id } });
    expect(movedUnique?.typeId).toBe(typeIncId);

    const movedTx = await prisma.transaction.findUnique({ where: { id: txId } });
    expect(movedTx?.categoryId).toBe(catCommon2Id);
    expect(movedTx?.typeId).toBe(typeIncId);
    expect(movedTx?.direction).toBe('TO');

    // Cleanup tx (restores accA to 10,000)
    const del = await server.inject({ method: 'DELETE', url: `/api/v1/transactions/${txId}`, headers: authHeaders() });
    expect(del.statusCode).toBe(200);
    expect(await getAssetAmount(accAId)).toBe(10000);
  });

  it('POST /accounts/:id/reassign blocks direct linked transfer self-loop and safely migrates transactions & balances', async () => {
    // 1. Create transfer accA -> accB (1,000) -> verify reassign accA -> accB is blocked (400)
    const trfRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accAId,
        toAccountId: accBId,
        categoryId: catFoodId,
        typeId: typeExp1Id,
        amount: 1000,
        description: 'โอนข้ามบัญชี',
        date: '2026-12-06T00:00:00.000Z',
        direction: null,
      },
    });
    expect(trfRes.statusCode).toBe(201);
    const trfTxId = trfRes.json().transaction.id as string;

    const blockedRes = await server.inject({
      method: 'POST',
      url: `/api/v1/accounts/${accAId}/reassign`,
      headers: authHeaders(),
      payload: { targetAccountId: accBId },
    });
    expect(blockedRes.statusCode).toBe(400);

    // Delete transfer so accounts return to 10,000 and 5,000
    await server.inject({ method: 'DELETE', url: `/api/v1/transactions/${trfTxId}`, headers: authHeaders() });
    expect(await getAssetAmount(accAId)).toBe(10000);
    expect(await getAssetAmount(accBId)).toBe(5000);

    // 2. Create single expense 2,500 on accA (accA = 7,500, accB = 5,000)
    const expRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: accAId,
        categoryId: catFoodId,
        typeId: typeExp1Id,
        amount: 2500,
        description: 'ค่าอาหารย้ายบัญชี',
        date: '2026-12-06T00:00:00.000Z',
        direction: 'FROM',
      },
    });
    expect(expRes.statusCode).toBe(201);
    const expTxId = expRes.json().transaction.id as string;
    expect(await getAssetAmount(accAId)).toBe(7500);

    // Check GET /accounts _count before reassign
    const accsBefore = await server.inject({ method: 'GET', url: '/api/v1/accounts', headers: authHeaders() });
    expect(accsBefore.json().accounts.find((a: any) => a.id === accAId)._count.transactions).toBe(1);
    expect(accsBefore.json().accounts.find((a: any) => a.id === accBId)._count.transactions).toBe(0);

    // 3. Reassign accA -> accB
    const reassignAcc = await server.inject({
      method: 'POST',
      url: `/api/v1/accounts/${accAId}/reassign`,
      headers: authHeaders(),
      payload: { targetAccountId: accBId },
    });
    expect(reassignAcc.statusCode).toBe(200);
    expect(reassignAcc.json().movedTransactions).toBe(1);

    // accA restored to 10,000; accB reduced 5,000 - 2,500 = 2,500
    expect(await getAssetAmount(accAId)).toBe(10000);
    expect(await getAssetAmount(accBId)).toBe(2500);

    const accsAfter = await server.inject({ method: 'GET', url: '/api/v1/accounts', headers: authHeaders() });
    expect(accsAfter.json().accounts.find((a: any) => a.id === accAId)._count.transactions).toBe(0);
    expect(accsAfter.json().accounts.find((a: any) => a.id === accBId)._count.transactions).toBe(1);

    const assetB = await prisma.asset.findUnique({ where: { accountId: accBId } });
    const movedTx = await prisma.transaction.findUnique({ where: { id: expTxId } });
    expect(movedTx?.accountId).toBe(accBId);
    expect(movedTx?.assetId).toBe(assetB?.id);

    // Cleanup tx (restores accB to 5,000)
    await server.inject({ method: 'DELETE', url: `/api/v1/transactions/${expTxId}`, headers: authHeaders() });
    expect(await getAssetAmount(accBId)).toBe(5000);
  });
});
