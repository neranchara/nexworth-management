import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

export interface SeededE2EContext {
  prisma: PrismaClient;
  orgId: string;
  roleId: string;
  userId: string;
  email: string;
  password: string;
  accounts: {
    kbankId: string;
    scbId: string;
    gsbId: string;
  };
  types: {
    expenseId: string;
    incomeId: string;
    transferId: string;
  };
  categories: {
    foodId: string;
    travelId: string;
    salaryId: string;
    transferId: string;
  };
  seededTx: {
    expenseId: string;
    incomeId: string;
  };
}

const E2E_RESOURCES = [
  'dashboard',
  'transactions',
  'accounts',
  'assets',
  'liabilities',
  'categories',
  'types',
  'banks',
  'goals',
  'loans',
];

export async function seedE2EOrganization(): Promise<SeededE2EContext> {
  const prisma = new PrismaClient();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `e2e-${suffix}@nexworth.cc`;
  const password = `NexworthE2E!${suffix}`;
  const passwordHash = await bcrypt.hash(password, 10);

  const org = await prisma.organization.create({
    data: { name: `E2E Test Org ${suffix}`, isActive: true },
  });

  const role = await prisma.role.create({
    data: {
      name: 'E2E Admin',
      description: 'Isolated E2E Admin Role',
      organizationId: org.id,
      isActive: true,
      permissions: {
        create: E2E_RESOURCES.map(resource => ({
          resource,
          canView: true,
          canCreate: true,
          canUpdate: true,
          canDelete: true,
        })),
      },
    },
  });

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: 'E2E',
      lastName: 'Tester',
      roleId: role.id,
      organizationId: org.id,
      isActive: true,
    },
  });

  const [tExp, tInc, tTrf] = await Promise.all([
    prisma.transactionType.create({
      data: {
        name: 'รายจ่าย',
        behavior: 'EXPENSE',
        organizationId: org.id,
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
        name: 'รายรับ',
        behavior: 'INCOME',
        organizationId: org.id,
        defaultDirection: 'INBOUND',
        isExpenseLike: false,
        cashflowBucket: 'income',
        assetMultiplier: 1,
        liabMultiplier: -1,
        isActive: true,
      },
    }),
    prisma.transactionType.create({
      data: {
        name: 'โอนภายใน',
        behavior: 'INTERNAL_TRANSFER',
        organizationId: org.id,
        defaultDirection: 'NEUTRAL',
        isExpenseLike: false,
        cashflowBucket: null,
        assetMultiplier: 1,
        liabMultiplier: -1,
        isActive: true,
      },
    }),
  ]);

  const [cFood, cTravel, cSalary, cTrf] = await Promise.all([
    prisma.transactionCategory.create({
      data: { name: 'อาหาร', typeId: tExp.id, organizationId: org.id, isActive: true },
    }),
    prisma.transactionCategory.create({
      data: { name: 'เดินทาง', typeId: tExp.id, organizationId: org.id, isActive: true },
    }),
    prisma.transactionCategory.create({
      data: { name: 'เงินเดือน', typeId: tInc.id, organizationId: org.id, isActive: true },
    }),
    prisma.transactionCategory.create({
      data: { name: 'โอนภายใน', typeId: tTrf.id, organizationId: org.id, isActive: true },
    }),
  ]);

  const [aKbank, aScb, aGsb] = await Promise.all([
    prisma.account.create({
      data: { name: 'กสิกร E2E', type: 'BANK', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'ไทยพาณิชย์ E2E', type: 'BANK', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
    prisma.account.create({
      data: { name: 'ออมสิน E2E', type: 'SAVING', isPersonal: true, isActive: true, userId: user.id, organizationId: org.id },
    }),
  ]);

  const [assetKbank, assetScb] = await Promise.all([
    prisma.asset.create({ data: { accountId: aKbank.id, amount: 52000, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aScb.id, amount: 19500, userId: user.id, organizationId: org.id } }),
    prisma.asset.create({ data: { accountId: aGsb.id, amount: 10000, userId: user.id, organizationId: org.id } }),
  ]);

  const now = new Date();
  const tx1Date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1, 12, 0, 0));
  const tx2Date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 2, 12, 0, 0));

  const txExpense = await prisma.transaction.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      accountId: aScb.id,
      assetId: assetScb.id,
      categoryId: cFood.id,
      typeId: tExp.id,
      amount: 500,
      direction: 'FROM',
      description: 'มื้อกลางวัน E2E',
      date: tx1Date,
      createdAt: new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1, 8, 30, 0)),
      transactionType: 'EXPENSE',
    },
  });

  const txIncome = await prisma.transaction.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      accountId: aKbank.id,
      assetId: assetKbank.id,
      categoryId: cSalary.id,
      typeId: tInc.id,
      amount: 2000,
      direction: 'TO',
      description: 'โบนัส E2E',
      date: tx2Date,
      createdAt: new Date(Date.UTC(now.getFullYear(), now.getMonth(), 2, 15, 45, 0)),
      transactionType: 'INCOME',
    },
  });

  return {
    prisma,
    orgId: org.id,
    roleId: role.id,
    userId: user.id,
    email,
    password,
    accounts: {
      kbankId: aKbank.id,
      scbId: aScb.id,
      gsbId: aGsb.id,
    },
    types: {
      expenseId: tExp.id,
      incomeId: tInc.id,
      transferId: tTrf.id,
    },
    categories: {
      foodId: cFood.id,
      travelId: cTravel.id,
      salaryId: cSalary.id,
      transferId: cTrf.id,
    },
    seededTx: {
      expenseId: txExpense.id,
      incomeId: txIncome.id,
    },
  };
}

export async function cleanupE2EOrganization(ctx: SeededE2EContext) {
  const { prisma, orgId, userId, roleId } = ctx;
  // Allow async AuditLog writes from the final API call to settle
  await new Promise(res => setTimeout(res, 200));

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
  await prisma.permission.deleteMany({ where: { roleId } });
  await prisma.role.deleteMany({ where: { id: roleId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });

  await prisma.$disconnect();
}
