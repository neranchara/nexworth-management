import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSystemCategory, updateTransactionHandler, deleteTransactionHandler } from '../../controllers/transaction.controller';
import { SYSTEM_CATEGORY_KEYS } from '../../constants/transactionConfig.js';
import { prisma } from '../../lib/prisma';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
    transaction: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      aggregate: vi.fn(),
    },
    transactionCategory: {
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    transactionType: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    account: { findUnique: vi.fn() },
    asset: { findUnique: vi.fn(), upsert: vi.fn(), aggregate: vi.fn() },
    liability: { findUnique: vi.fn(), upsert: vi.fn(), aggregate: vi.fn() },
  },
}));

describe('Transaction Controller - getSystemCategory() (NEX-BUG-19)', () => {
  const orgId = 'org-test-1';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeDb() {
    return {
      transactionCategory: {
        findFirst: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      },
      transactionType: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
    };
  }

  it('returns category immediately when found by systemKey', async () => {
    const db = makeDb();
    const existing = {
      id: 'cat-1',
      name: 'ชำระบัตรเครดิต',
      typeId: 'type-1',
      systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      type: { id: 'type-1', behavior: 'LIABILITY_PAYMENT' },
    };
    db.transactionCategory.findFirst.mockResolvedValueOnce(existing);

    const result = await getSystemCategory(
      db,
      SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      'ชำระบัตรเครดิต',
      'LIABILITY_PAYMENT',
      orgId
    );

    expect(result).toBe(existing);
    expect(db.transactionCategory.findFirst).toHaveBeenCalledTimes(1);
    expect(db.transactionType.findFirst).not.toHaveBeenCalled();
    expect(db.transactionType.create).not.toHaveBeenCalled();
  });

  it('heals missing systemKey when category is found by name + behavior', async () => {
    const db = makeDb();
    const byName = {
      id: 'cat-2',
      name: 'ชำระบัตรเครดิต',
      typeId: 'type-2',
      systemKey: null,
      type: { id: 'type-2', behavior: 'LIABILITY_PAYMENT' },
    };
    db.transactionCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(byName);
    db.transactionCategory.update.mockResolvedValueOnce({
      ...byName,
      systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
    });

    const result = await getSystemCategory(
      db,
      SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      'ชำระบัตรเครดิต',
      'LIABILITY_PAYMENT',
      orgId
    );

    expect(result).toBe(byName);
    expect(db.transactionCategory.update).toHaveBeenCalledWith({
      where: { id: 'cat-2' },
      data: { systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS },
    });
    expect(db.transactionType.create).not.toHaveBeenCalled();
  });

  it('reuses existing org TransactionType and creates missing system category', async () => {
    const db = makeDb();
    const existingType = { id: 'type-existing', organizationId: orgId, behavior: 'LIABILITY_PAYMENT' };
    const createdCat = {
      id: 'cat-new',
      name: 'ชำระบัตรเครดิต',
      organizationId: orgId,
      typeId: existingType.id,
      systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      isActive: true,
      type: existingType,
    };
    db.transactionCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    db.transactionType.findFirst.mockResolvedValueOnce(existingType);
    db.transactionCategory.create.mockResolvedValueOnce(createdCat);

    const result = await getSystemCategory(
      db,
      SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      'ชำระบัตรเครดิต',
      'LIABILITY_PAYMENT',
      orgId
    );

    expect(result).toEqual(createdCat);
    expect(db.transactionType.create).not.toHaveBeenCalled();
    expect(db.transactionCategory.create).toHaveBeenCalledWith({
      data: {
        name: 'ชำระบัตรเครดิต',
        organizationId: orgId,
        typeId: existingType.id,
        systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
        isActive: true,
      },
      include: { type: true },
    });
  });

  it('auto-creates org-scoped LIABILITY_PAYMENT TransactionType and category when org has neither', async () => {
    const db = makeDb();
    const createdType = { id: 'type-auto-lp', name: 'ชำระหนี้บัตรเครดิต', behavior: 'LIABILITY_PAYMENT', organizationId: orgId };
    const createdCat = {
      id: 'cat-auto-lp',
      name: 'ชำระบัตรเครดิต',
      organizationId: orgId,
      typeId: createdType.id,
      systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      isActive: true,
      type: createdType,
    };
    db.transactionCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    db.transactionType.findFirst
      .mockResolvedValueOnce(null) // no org type with behavior
      .mockResolvedValueOnce(null); // no name conflict
    db.transactionType.create.mockResolvedValueOnce(createdType);
    db.transactionCategory.create.mockResolvedValueOnce(createdCat);

    const result = await getSystemCategory(
      db,
      SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      'ชำระบัตรเครดิต',
      'LIABILITY_PAYMENT',
      orgId
    );

    expect(result).toEqual(createdCat);
    // Must only query within orgId (never fall back to another org's TransactionType)
    expect(db.transactionType.findFirst).toHaveBeenNthCalledWith(1, {
      where: { organizationId: orgId, behavior: 'LIABILITY_PAYMENT' },
    });
    expect(db.transactionType.create).toHaveBeenCalledWith({
      data: {
        name: 'ชำระหนี้บัตรเครดิต',
        behavior: 'LIABILITY_PAYMENT',
        organizationId: orgId,
        defaultDirection: 'OUTBOUND',
        isExpenseLike: false,
        cashflowBucket: 'debt',
        assetMultiplier: -1,
        liabMultiplier: -1,
        isActive: true,
      },
    });
    expect(db.transactionCategory.create).toHaveBeenCalledWith({
      data: {
        name: 'ชำระบัตรเครดิต',
        organizationId: orgId,
        typeId: createdType.id,
        systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
        isActive: true,
      },
      include: { type: true },
    });
  });

  it('auto-creates org-scoped BALANCE_ADJUSTMENT TransactionType and category when org has neither', async () => {
    const db = makeDb();
    const createdType = { id: 'type-auto-ba', name: 'ปรับยอดเปิดบัญชี', behavior: 'BALANCE_ADJUSTMENT', organizationId: orgId };
    const createdCat = {
      id: 'cat-auto-ba',
      name: 'ปรับยอดเปิดบัญชี',
      organizationId: orgId,
      typeId: createdType.id,
      systemKey: SYSTEM_CATEGORY_KEYS.BALANCE_ADJUSTMENT_SYS,
      isActive: true,
      type: createdType,
    };
    db.transactionCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    db.transactionType.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    db.transactionType.create.mockResolvedValueOnce(createdType);
    db.transactionCategory.create.mockResolvedValueOnce(createdCat);

    const result = await getSystemCategory(
      db,
      SYSTEM_CATEGORY_KEYS.BALANCE_ADJUSTMENT_SYS,
      'ปรับยอดเปิดบัญชี',
      'BALANCE_ADJUSTMENT',
      orgId
    );

    expect(result).toEqual(createdCat);
    expect(db.transactionType.create).toHaveBeenCalledWith({
      data: {
        name: 'ปรับยอดเปิดบัญชี',
        behavior: 'BALANCE_ADJUSTMENT',
        organizationId: orgId,
        defaultDirection: 'NEUTRAL',
        isExpenseLike: false,
        cashflowBucket: null,
        assetMultiplier: 1,
        liabMultiplier: 1,
        isActive: true,
      },
    });
  });

  it('disambiguates auto-created TransactionType name on unique-name collision within the org', async () => {
    const db = makeDb();
    const createdType = { id: 'type-disambig', name: 'ชำระหนี้บัตรเครดิต (LIABILITY_PAYMENT)', behavior: 'LIABILITY_PAYMENT', organizationId: orgId };
    const createdCat = {
      id: 'cat-disambig',
      name: 'ชำระบัตรเครดิต',
      organizationId: orgId,
      typeId: createdType.id,
      systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      isActive: true,
      type: createdType,
    };
    db.transactionCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    db.transactionType.findFirst
      .mockResolvedValueOnce(null) // no org type with behavior
      .mockResolvedValueOnce({ id: 'custom-type', name: 'ชำระหนี้บัตรเครดิต', behavior: 'DEBT' }); // name already taken
    db.transactionType.create.mockResolvedValueOnce(createdType);
    db.transactionCategory.create.mockResolvedValueOnce(createdCat);

    const result = await getSystemCategory(
      db,
      SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
      'ชำระบัตรเครดิต',
      'LIABILITY_PAYMENT',
      orgId
    );

    expect(result).toEqual(createdCat);
    expect(db.transactionType.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'ชำระหนี้บัตรเครดิต (LIABILITY_PAYMENT)',
        behavior: 'LIABILITY_PAYMENT',
        organizationId: orgId,
      }),
    });
  });

  it('returns null without creating a TransactionType for an unknown behavior', async () => {
    const db = makeDb();
    db.transactionCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    db.transactionType.findFirst.mockResolvedValueOnce(null);

    const result = await getSystemCategory(db, 'UNKNOWN_SYS', 'ไม่ทราบ', 'UNKNOWN_BEHAVIOR', orgId);

    expect(result).toBeNull();
    expect(db.transactionType.create).not.toHaveBeenCalled();
    expect(db.transactionCategory.create).not.toHaveBeenCalled();
  });
});

describe('Transaction Controller - updateTransactionHandler() tx isolation (NEX-39)', () => {
  const orgId = '32839490-a7f5-4730-a78f-0923f494bf47';
  const userId = '2dc4de80-5323-4859-81f0-caf914fc5f60';
  const txId = '6d5f01c2-d646-45c2-bf74-2999cc6350df';
  const linkedTxId = '11111111-1111-4111-8111-111111111111';
  const newLegId = '22222222-2222-4222-8222-222222222222';
  const fromAccId = 'bdc303b8-199c-432d-9a43-2ceee54b4adf';
  const toAccId = 'a9debac2-2e2e-450c-ada1-2d652c557801';
  const transferCatId = '0c8a91f9-4fce-4356-9bb5-4b38484f498e';
  const transferTypeId = '1fd11f93-e7b8-46f8-b3df-2fefb2e9c1d0';
  const transferOutCatId = '15612f36-f503-482a-bc69-9c9ec28e587a';
  const expenseTypeId = '50eef538-7008-4732-a6b3-8039b36305c6';

  const liabAccId = '70eef538-7008-4732-a6b3-8039b36305c9';
  const liabPayCatId = '80eef538-7008-4732-a6b3-8039b36305ca';
  const liabPayTypeId = '90eef538-7008-4732-a6b3-8039b36305cb';
  const investCatId = 'a0eef538-7008-4732-a6b3-8039b36305cc';
  const investTypeId = 'b0eef538-7008-4732-a6b3-8039b36305cd';
  const expenseCatId = 'c0eef538-7008-4732-a6b3-8039b36305ce';
  const transferInCatId = 'd0eef538-7008-4732-a6b3-8039b36305cf';
  const incomeTypeId = 'e0eef538-7008-4732-a6b3-8039b36305d0';

  function makeReply() {
    return {
      status: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
    } as any;
  }

  function makeTxClient() {
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      account: {
        findUnique: vi.fn().mockImplementation(({ where }: any) => Promise.resolve({
          id: where.id,
          type: where.id === liabAccId ? 'LIABILITY' : 'BANK',
          userId,
          organizationId: orgId,
          isPersonal: true,
        })),
      },
      asset: {
        findUnique: vi.fn().mockResolvedValue({ id: 'asset-1', amount: 100000 }),
        upsert: vi.fn().mockResolvedValue({ id: 'asset-1', amount: 50000 }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 100000 } }),
      },
      liability: {
        findUnique: vi.fn().mockResolvedValue({ id: 'liab-1', amount: 20000 }),
        upsert: vi.fn().mockResolvedValue({ id: 'liab-1', amount: 10000 }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 10000 } }),
      },
      goalAllocation: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      monthlyFinancialSnapshot: {
        upsert: vi.fn().mockResolvedValue({}),
      },
      transactionType: {
        findUnique: vi.fn().mockImplementation(({ where }: any) => {
          if (where.id === expenseTypeId) {
            return Promise.resolve({ id: expenseTypeId, behavior: 'EXPENSE', isExpenseLike: true, defaultDirection: 'OUTBOUND', assetMultiplier: -1, liabMultiplier: 1 });
          }
          if (where.id === investTypeId) {
            return Promise.resolve({ id: investTypeId, behavior: 'INVESTMENT', isExpenseLike: false, defaultDirection: 'OUTBOUND', assetMultiplier: 1, liabMultiplier: -1 });
          }
          if (where.id === liabPayTypeId) {
            return Promise.resolve({ id: liabPayTypeId, behavior: 'LIABILITY_PAYMENT', isExpenseLike: false, defaultDirection: 'OUTBOUND', assetMultiplier: -1, liabMultiplier: -1 });
          }
          if (where.id === incomeTypeId) {
            return Promise.resolve({ id: incomeTypeId, behavior: 'INCOME', isExpenseLike: false, defaultDirection: 'INBOUND', assetMultiplier: 1, liabMultiplier: -1 });
          }
          return Promise.resolve({
            id: transferTypeId,
            behavior: 'INTERNAL_TRANSFER',
            isExpenseLike: false,
            defaultDirection: 'NEUTRAL',
            assetMultiplier: 1,
            liabMultiplier: -1,
          });
        }),
        findFirst: vi.fn().mockResolvedValue({ id: expenseTypeId, behavior: 'EXPENSE' }),
        create: vi.fn(),
      },
      transactionCategory: {
        findFirst: vi.fn().mockImplementation(({ where }: any) => {
          if (where?.id === transferCatId) {
            return Promise.resolve({
              id: transferCatId,
              name: 'โอนภายใน',
              typeId: transferTypeId,
              type: { id: transferTypeId, behavior: 'INTERNAL_TRANSFER', isExpenseLike: false, defaultDirection: 'NEUTRAL' },
            });
          }
          if (where?.id === expenseCatId) {
            return Promise.resolve({
              id: expenseCatId,
              name: 'อาหาร',
              typeId: expenseTypeId,
              type: { id: expenseTypeId, behavior: 'EXPENSE', isExpenseLike: true, defaultDirection: 'OUTBOUND' },
            });
          }
          if (where?.id === investCatId) {
            return Promise.resolve({
              id: investCatId,
              name: 'ลงทุนทอง',
              typeId: investTypeId,
              type: { id: investTypeId, behavior: 'INVESTMENT', isExpenseLike: false, defaultDirection: 'OUTBOUND' },
            });
          }
          if (where?.systemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_OUT) {
            return Promise.resolve({
              id: transferOutCatId,
              name: 'โอนออกภายใน',
              typeId: expenseTypeId,
              systemKey: SYSTEM_CATEGORY_KEYS.TRANSFER_OUT,
              type: { id: expenseTypeId, behavior: 'EXPENSE', isExpenseLike: true },
            });
          }
          if (where?.systemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_IN) {
            return Promise.resolve({
              id: transferInCatId,
              name: 'โอนเข้าภายใน',
              typeId: incomeTypeId,
              systemKey: SYSTEM_CATEGORY_KEYS.TRANSFER_IN,
              type: { id: incomeTypeId, behavior: 'INCOME', isExpenseLike: false },
            });
          }
          if (where?.systemKey === SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS) {
            return Promise.resolve({
              id: liabPayCatId,
              name: 'ชำระบัตรเครดิต',
              typeId: liabPayTypeId,
              systemKey: SYSTEM_CATEGORY_KEYS.LIABILITY_PAYMENT_SYS,
              type: { id: liabPayTypeId, behavior: 'LIABILITY_PAYMENT', isExpenseLike: false },
            });
          }
          return Promise.resolve(null);
        }),
        update: vi.fn(),
        create: vi.fn(),
      },
      transaction: {
        findUnique: vi.fn(),
        update: vi.fn().mockImplementation(({ where, data }: any) => Promise.resolve({
          id: where.id,
          accountId: data.accountId ?? toAccId,
          categoryId: data.categoryId ?? transferCatId,
          typeId: data.typeId ?? transferTypeId,
          amount: data.amount ?? 50000,
          description: data.description ?? 'ซื้อทองเส้น',
          note: data.note ?? '',
          date: data.date ?? new Date('2026-11-19T00:00:00.000Z'),
          actualDate: data.actualDate ?? null,
          linkedTransactionId: data.linkedTransactionId ?? null,
          direction: data.direction ?? 'TO',
          loanId: null,
          organizationId: orgId,
          userId,
          category: { id: data.categoryId ?? transferCatId, type: { id: data.typeId ?? transferTypeId, behavior: 'INTERNAL_TRANSFER' } },
          type: { id: data.typeId ?? transferTypeId, behavior: 'INTERNAL_TRANSFER' },
        })),
        create: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({
          id: newLegId,
          ...data,
        })),
        delete: vi.fn().mockResolvedValue({ id: linkedTxId }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      loan: {
        update: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
      },
    };
    return tx;
  }

  function poisonRootPrismaInsideTx() {
    const deadlockErr = () => {
      throw new Error('SELF-DEADLOCK REGRESSION: root prisma called inside $transaction callback instead of tx');
    };
    (prisma.transaction.findUnique as any).mockImplementation(deadlockErr);
    (prisma.transaction.create as any).mockImplementation(deadlockErr);
    (prisma.transaction.update as any).mockImplementation(deadlockErr);
    (prisma.transaction.delete as any).mockImplementation(deadlockErr);
    (prisma.account.findUnique as any).mockImplementation(deadlockErr);
    (prisma.asset.findUnique as any).mockImplementation(deadlockErr);
    (prisma.liability.findUnique as any).mockImplementation(deadlockErr);
    (prisma.transactionCategory.findFirst as any).mockImplementation(deadlockErr);
    (prisma.transactionType.findUnique as any).mockImplementation(deadlockErr);
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Single -> Transfer conversion acquires FOR UPDATE lock and uses tx exclusively inside $transaction', async () => {
    const tx = makeTxClient();

    tx.transaction.findUnique.mockResolvedValueOnce({
      id: txId,
      organizationId: orgId,
      userId,
      accountId: toAccId,
      categoryId: transferCatId,
      typeId: transferTypeId,
      amount: 50000,
      date: new Date('2026-11-19T00:00:00.000Z'),
      actualDate: null,
      linkedTransactionId: null,
      direction: 'TO',
      taxAmount: 0,
      taxType: 'NONE',
      transactionType: 'INCOME',
    });

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      body: {
        date: '2026-11-19T00:00:00.000Z',
        actualDate: null,
        fromAccountId: fromAccId,
        toAccountId: toAccId,
        categoryId: transferCatId,
        typeId: transferTypeId,
        amount: 50000,
        description: 'ซื้อทองเส้น',
        note: '',
        direction: null,
      },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await updateTransactionHandler(request, reply);

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(reply.status).not.toHaveBeenCalledWith(500);
    expect(reply.send).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Transaction updated (v2)',
        transaction: expect.objectContaining({ linkedTransactionId: newLegId }),
      })
    );
    expect(tx.transaction.create).toHaveBeenCalledTimes(1);
    expect(tx.transaction.update).toHaveBeenCalledTimes(2);
  });

  it('Transfer -> Single conversion deletes linked leg via tx and derives direction from NEW category type', async () => {
    const tx = makeTxClient();

    tx.transaction.findUnique
      .mockResolvedValueOnce({
        id: txId,
        organizationId: orgId,
        userId,
        accountId: toAccId,
        categoryId: transferCatId,
        typeId: transferTypeId,
        amount: 50000,
        date: new Date('2026-11-19T00:00:00.000Z'),
        actualDate: null,
        linkedTransactionId: linkedTxId,
        direction: 'TO',
        taxAmount: 0,
        taxType: 'NONE',
        transactionType: 'INCOME',
      })
      .mockResolvedValueOnce({
        id: linkedTxId,
        accountId: fromAccId,
        categoryId: transferOutCatId,
        typeId: expenseTypeId,
        amount: 50000,
        direction: 'FROM',
      });

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      body: {
        date: '2026-11-19T00:00:00.000Z',
        actualDate: null,
        accountId: toAccId,
        fromAccountId: null,
        toAccountId: null,
        categoryId: expenseCatId, // Changing TO-leg transfer into a single EXPENSE (OUTBOUND -> FROM)
        typeId: expenseTypeId,
        amount: 50000,
        description: 'ซื้อทองเส้น',
        note: '',
        direction: null,
      },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await updateTransactionHandler(request, reply);

    expect(reply.status).not.toHaveBeenCalledWith(500);
    expect(tx.transaction.delete).toHaveBeenCalledWith({ where: { id: linkedTxId } });
    expect(tx.transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: txId },
        data: expect.objectContaining({ direction: 'FROM', linkedTransactionId: null }),
      })
    );
  });

  it('Transfer -> Transfer preserves FROM leg direction even when existingType.isExpenseLike is false (NEX-98)', async () => {
    const tx = makeTxClient();

    // Reproduces the 08:47:46 prod bug: primary leg has direction='FROM' with a non-expense type.
    // Previously `isExistingExpense=false` caused it to flip FROM <-> TO and swap accounts!
    tx.transaction.findUnique
      .mockResolvedValueOnce({
        id: txId,
        organizationId: orgId,
        userId,
        accountId: fromAccId,
        categoryId: transferCatId,
        typeId: transferTypeId, // isExpenseLike = false, yet direction = 'FROM'
        amount: 35000,
        date: new Date('2026-11-19T00:00:00.000Z'),
        actualDate: null,
        linkedTransactionId: linkedTxId,
        direction: 'FROM',
        taxAmount: 0,
        taxType: 'NONE',
        transactionType: 'EXPENSE',
      })
      .mockResolvedValueOnce({
        id: linkedTxId,
        accountId: toAccId,
        categoryId: investCatId,
        typeId: investTypeId,
        amount: 35000,
        direction: 'TO',
      });

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      body: {
        date: '2026-11-19T00:00:00.000Z',
        actualDate: null,
        fromAccountId: fromAccId,
        toAccountId: toAccId,
        categoryId: investCatId,
        typeId: investTypeId,
        amount: 35000,
        description: 'ออมทอง',
        note: '',
        direction: null,
      },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await updateTransactionHandler(request, reply);

    expect(reply.status).not.toHaveBeenCalledWith(500);
    // Primary leg MUST stay FROM on fromAccId (with TRANSFER_OUT), linked MUST stay TO on toAccId (with investCatId)
    expect(tx.transaction.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { id: txId },
        data: expect.objectContaining({
          accountId: fromAccId,
          direction: 'FROM',
          categoryId: transferOutCatId,
        }),
      })
    );
    expect(tx.transaction.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: linkedTxId },
        data: expect.objectContaining({
          accountId: toAccId,
          direction: 'TO',
          categoryId: investCatId,
        }),
      })
    );
  });

  it('Transfer -> Transfer preserves LIABILITY_PAYMENT system category when destination is a LIABILITY account (NEX-98)', async () => {
    const tx = makeTxClient();

    tx.transaction.findUnique
      .mockResolvedValueOnce({
        id: txId,
        organizationId: orgId,
        userId,
        accountId: fromAccId,
        categoryId: expenseCatId,
        typeId: expenseTypeId,
        amount: 10000,
        date: new Date('2026-12-06T00:00:00.000Z'),
        actualDate: null,
        linkedTransactionId: linkedTxId,
        direction: 'FROM',
        taxAmount: 0,
        taxType: 'NONE',
        transactionType: 'EXPENSE',
      })
      .mockResolvedValueOnce({
        id: linkedTxId,
        accountId: liabAccId,
        categoryId: liabPayCatId,
        typeId: liabPayTypeId,
        amount: 10000,
        direction: 'TO',
      });

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      body: {
        date: '2026-12-06T00:00:00.000Z',
        actualDate: null,
        fromAccountId: fromAccId,
        toAccountId: liabAccId,
        categoryId: expenseCatId,
        typeId: expenseTypeId,
        amount: 12000,
        description: 'ชำระบัตร UOB',
        note: '',
        direction: null,
      },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await updateTransactionHandler(request, reply);

    expect(reply.status).not.toHaveBeenCalledWith(500);
    expect(tx.transaction.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: linkedTxId },
        data: expect.objectContaining({
          accountId: liabAccId,
          categoryId: liabPayCatId,
          typeId: liabPayTypeId,
          direction: 'TO',
        }),
      })
    );
  });

  it('Single Expense -> Transfer Investment puts TRANSFER_OUT on FROM leg and INVESTMENT on TO leg (NEX-98)', async () => {
    const tx = makeTxClient();

    tx.transaction.findUnique.mockResolvedValueOnce({
      id: txId,
      organizationId: orgId,
      userId,
      accountId: fromAccId,
      categoryId: expenseCatId,
      typeId: expenseTypeId,
      amount: 10000,
      date: new Date('2026-11-19T00:00:00.000Z'),
      actualDate: null,
      linkedTransactionId: null,
      direction: 'FROM',
      taxAmount: 0,
      taxType: 'NONE',
      transactionType: 'EXPENSE',
    });

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      body: {
        date: '2026-11-19T00:00:00.000Z',
        actualDate: null,
        fromAccountId: fromAccId,
        toAccountId: toAccId,
        categoryId: investCatId,
        typeId: investTypeId,
        amount: 10000,
        description: 'ออมทอง',
        note: '',
        direction: null,
      },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await updateTransactionHandler(request, reply);

    expect(reply.status).not.toHaveBeenCalledWith(500);
    expect(tx.transaction.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { id: txId },
        data: expect.objectContaining({
          accountId: fromAccId,
          categoryId: transferOutCatId,
          typeId: expenseTypeId,
          direction: 'FROM',
        }),
      })
    );
    expect(tx.transaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: toAccId,
          categoryId: investCatId,
          typeId: investTypeId,
          direction: 'TO',
        }),
      })
    );
  });

  it('deleteTransactionHandler locks rows inside $transaction and returns 404 when already deleted concurrently (NEX-98)', async () => {
    const tx = makeTxClient();
    tx.transaction.findUnique.mockResolvedValueOnce(null);

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await deleteTransactionHandler(request, reply);

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(reply.status).toHaveBeenCalledWith(404);
    expect(tx.transaction.delete).not.toHaveBeenCalled();
    expect(tx.asset.upsert).not.toHaveBeenCalled();
  });

  it('deleteTransactionHandler clears linkedTransactionId before deleting both legs via tx (NEX-98)', async () => {
    const tx = makeTxClient();
    tx.transaction.findUnique
      .mockResolvedValueOnce({
        id: txId,
        organizationId: orgId,
        userId,
        accountId: fromAccId,
        categoryId: transferOutCatId,
        typeId: expenseTypeId,
        amount: 5000,
        direction: 'FROM',
        linkedTransactionId: linkedTxId,
        loanId: null,
      })
      .mockResolvedValueOnce({
        id: linkedTxId,
        organizationId: orgId,
        userId,
        accountId: toAccId,
        categoryId: transferInCatId,
        typeId: incomeTypeId,
        amount: 5000,
        direction: 'TO',
        linkedTransactionId: txId,
        loanId: null,
      });

    poisonRootPrismaInsideTx();
    (prisma.$transaction as any).mockImplementationOnce(async (fn: any) => fn(tx));

    const request: any = {
      user: { sub: userId, organizationId: orgId },
      params: { id: txId },
      log: { error: vi.fn() },
    };
    const reply = makeReply();

    await deleteTransactionHandler(request, reply);

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Transaction deleted' });
    expect(tx.transaction.update).toHaveBeenCalledWith({ where: { id: txId }, data: { linkedTransactionId: null } });
    expect(tx.transaction.update).toHaveBeenCalledWith({ where: { id: linkedTxId }, data: { linkedTransactionId: null } });
    expect(tx.transaction.delete).toHaveBeenCalledWith({ where: { id: txId } });
    expect(tx.transaction.delete).toHaveBeenCalledWith({ where: { id: linkedTxId } });
  });
});
