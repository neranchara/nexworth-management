import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSystemCategory } from '../../controllers/transaction.controller';
import { SYSTEM_CATEGORY_KEYS } from '../../constants/transactionConfig.js';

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
