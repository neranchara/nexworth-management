import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolveReassignDirection } from '../../constants/transactionConfig';
import { reassignCategoryHandler } from '../../controllers/category.controller';
import { reassignTypeHandler } from '../../controllers/type.controller';
import { reassignAccountHandler } from '../../controllers/account.controller';
import { listBanksHandler, updateBankHandler } from '../../controllers/bank.controller';
import { prisma } from '../../lib/prisma';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
    bank: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    account: {
      findUnique: vi.fn(),
    },
    asset: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
    },
    liability: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
    },
    goalAllocation: {
      updateMany: vi.fn(),
    },
    monthlyFinancialSnapshot: {
      upsert: vi.fn(),
    },
  },
}));

const ORG_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_ORG_ID = '00000000-0000-4000-8000-000000000002';
const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

function makeReply() {
  const reply: any = {
    statusCode: 200,
    payload: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(body: any) {
      this.payload = body;
      return this;
    },
    header() {
      return this;
    },
  };
  return reply;
}

function makeRequest(params: any = {}, body: any = {}, orgId = ORG_ID) {
  return {
    params,
    body,
    user: { sub: 'user-1', role: 'Admin', organizationId: orgId },
    log: { error: vi.fn(), info: vi.fn() },
  } as any;
}

describe('NEX-100 Unit: resolveReassignDirection', () => {
  it('flips FROM -> TO for single-leg EXPENSE -> INCOME reassignment', () => {
    expect(
      resolveReassignDirection(
        { direction: 'FROM', linkedTransactionId: null },
        { behavior: 'EXPENSE', defaultDirection: 'OUTBOUND' },
        { behavior: 'INCOME', defaultDirection: 'INBOUND' }
      )
    ).toBe('TO');
  });

  it('flips TO -> FROM for single-leg INCOME -> EXPENSE reassignment', () => {
    expect(
      resolveReassignDirection(
        { direction: 'TO', linkedTransactionId: null },
        { behavior: 'INCOME', defaultDirection: 'INBOUND' },
        { behavior: 'EXPENSE', defaultDirection: 'OUTBOUND' }
      )
    ).toBe('FROM');
  });

  it('preserves original FROM/TO direction on linked transfer legs', () => {
    expect(
      resolveReassignDirection(
        { direction: 'FROM', linkedTransactionId: 'linked-tx-id' },
        { behavior: 'EXPENSE', defaultDirection: 'OUTBOUND' },
        { behavior: 'INCOME', defaultDirection: 'INBOUND' }
      )
    ).toBe('FROM');
  });

  it('preserves direction when source and target share the same defaultDirection', () => {
    expect(
      resolveReassignDirection(
        { direction: 'FROM', linkedTransactionId: null },
        { behavior: 'EXPENSE', defaultDirection: 'OUTBOUND' },
        { behavior: 'DEBT', defaultDirection: 'OUTBOUND' }
      )
    ).toBe('FROM');
  });
});

describe('NEX-100 Functional: Master Data Controllers (Active/Inactive, Counts, Reassign Guards)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listBanksHandler requests _count.accounts and updateBankHandler persists isActive=false', async () => {
    (prisma.bank.findMany as any).mockResolvedValueOnce([
      { id: ID_A, code: 'KBANK', name: 'กสิกรไทย', isActive: true, _count: { accounts: 3 } },
    ]);
    const listReply = makeReply();
    await listBanksHandler(makeRequest(), listReply);
    expect(listReply.statusCode).toBe(200);
    expect(listReply.payload.banks[0]._count.accounts).toBe(3);

    (prisma.bank.findUnique as any).mockResolvedValueOnce({
      id: ID_A,
      code: 'KBANK',
      name: 'กสิกรไทย',
      isActive: true,
      organizationId: ORG_ID,
    });
    (prisma.bank.update as any).mockResolvedValueOnce({
      id: ID_A,
      code: 'KBANK',
      name: 'กสิกรไทย',
      isActive: false,
      _count: { accounts: 3 },
    });

    const updateReply = makeReply();
    await updateBankHandler(
      makeRequest({ id: ID_A }, { code: 'KBANK', name: 'กสิกรไทย', color: '#00A950', isActive: false }),
      updateReply
    );
    expect(updateReply.statusCode).toBe(200);
    expect(prisma.bank.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ID_A },
        data: expect.objectContaining({ isActive: false }),
      })
    );
  });

  it('reassignCategoryHandler rejects identical source/target (400) and cross-org IDOR (404)', async () => {
    const sameReply = makeReply();
    await reassignCategoryHandler(makeRequest({ id: ID_A }, { targetCategoryId: ID_A }), sameReply);
    expect(sameReply.statusCode).toBe(400);

    (prisma.$transaction as any).mockImplementationOnce(async (cb: any) =>
      cb({
        transactionCategory: {
          findUnique: vi.fn()
            .mockResolvedValueOnce({ id: ID_A, organizationId: ORG_ID, typeId: 't1', type: { behavior: 'EXPENSE' } })
            .mockResolvedValueOnce({ id: ID_B, organizationId: OTHER_ORG_ID, typeId: 't2', type: { behavior: 'EXPENSE' } }),
        },
      })
    );
    const idorReply = makeReply();
    await reassignCategoryHandler(makeRequest({ id: ID_A }, { targetCategoryId: ID_B }), idorReply);
    expect(idorReply.statusCode).toBe(404);
  });

  it('reassignTypeHandler rejects identical source/target (400) and merges duplicate category names safely', async () => {
    const sameReply = makeReply();
    await reassignTypeHandler(makeRequest({ id: ID_A }, { targetTypeId: ID_A }), sameReply);
    expect(sameReply.statusCode).toBe(400);

    const txUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const catDelete = vi.fn().mockResolvedValue({});
    const catUpdate = vi.fn().mockResolvedValue({});

    (prisma.$transaction as any).mockImplementationOnce(async (cb: any) =>
      cb({
        transactionType: {
          findUnique: vi.fn()
            .mockResolvedValueOnce({ id: ID_A, name: 'Old', behavior: 'EXPENSE', organizationId: ORG_ID })
            .mockResolvedValueOnce({ id: ID_B, name: 'New', behavior: 'EXPENSE', organizationId: ORG_ID }),
        },
        transaction: {
          findMany: vi.fn().mockResolvedValue([]),
          updateMany: txUpdateMany,
        },
        transactionCategory: {
          findMany: vi.fn()
            .mockResolvedValueOnce([
              { id: 'cat-dup-src', name: 'ทั่วไป', typeId: ID_A, systemKey: null },
              { id: 'cat-unique-src', name: 'พิเศษ', typeId: ID_A, systemKey: null },
            ])
            .mockResolvedValueOnce([
              { id: 'cat-dup-dst', name: 'ทั่วไป', typeId: ID_B, systemKey: null },
            ]),
          delete: catDelete,
          update: catUpdate,
        },
      })
    );

    const mergeReply = makeReply();
    await reassignTypeHandler(makeRequest({ id: ID_A }, { targetTypeId: ID_B }), mergeReply);
    expect(mergeReply.statusCode).toBe(200);
    expect(mergeReply.payload).toMatchObject({ movedCategories: 1, mergedCategories: 1 });
    expect(catDelete).toHaveBeenCalledWith({ where: { id: 'cat-dup-src' } });
    expect(catUpdate).toHaveBeenCalledWith({ where: { id: 'cat-unique-src' }, data: { typeId: ID_B } });
  });

  it('reassignAccountHandler blocks direct transfer self-loop (400) and cross-org IDOR (403)', async () => {
    const sameReply = makeReply();
    await reassignAccountHandler(makeRequest({ id: ID_A }, { targetAccountId: ID_A }), sameReply);
    expect(sameReply.statusCode).toBe(400);

    (prisma.$transaction as any).mockImplementationOnce(async (cb: any) =>
      cb({
        account: {
          findUnique: vi.fn()
            .mockResolvedValueOnce({ id: ID_A, organizationId: ORG_ID, type: 'BANK' })
            .mockResolvedValueOnce({ id: ID_B, organizationId: OTHER_ORG_ID, type: 'BANK' }),
        },
      })
    );
    const idorReply = makeReply();
    await reassignAccountHandler(makeRequest({ id: ID_A }, { targetAccountId: ID_B }), idorReply);
    expect(idorReply.statusCode).toBe(403);

    (prisma.$transaction as any).mockImplementationOnce(async (cb: any) =>
      cb({
        account: {
          findUnique: vi.fn()
            .mockResolvedValueOnce({ id: ID_A, organizationId: ORG_ID, type: 'BANK' })
            .mockResolvedValueOnce({ id: ID_B, organizationId: ORG_ID, type: 'BANK' }),
        },
        transaction: {
          count: vi.fn().mockResolvedValueOnce(2),
        },
      })
    );
    const loopReply = makeReply();
    await reassignAccountHandler(makeRequest({ id: ID_A }, { targetAccountId: ID_B }), loopReply);
    expect(loopReply.statusCode).toBe(400);
    expect(loopReply.payload.error).toContain('2 transfer transaction(s)');
  });
});
