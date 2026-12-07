/**
 * Integration Tests: Balance Reconciliation & Data Sanitizer API (NEX-95 / NEX-FEAT-08)
 *
 * Full-stack HTTP -> Fastify JWT/RBAC -> Reconciliation Service -> Real PostgreSQL.
 * Verifies Asset + Liability drift detection, GoalAllocation sync, Anomaly Date sanitization
 * (year 46143 & Buddhist Era 2569), RBAC (403 Viewer), mandatory reason (400), and AuditLog trail.
 *
 * Non-destructive: isolated org cleanup in afterAll.
 *
 * Run: npx vitest run src/tests/reconciliation.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('Balance Reconciliation & Data Sanitizer — Real Postgres Integration (NEX-95)', () => {
  let server: FastifyInstance;
  let orgId: string;
  let adminUserId: string;
  let viewerUserId: string;
  let adminToken: string;
  let viewerToken: string;

  let accAssetId: string;
  let accLiabId: string;
  let goalId: string;
  let txGarbageDateId: string;
  let txBeDateId: string;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const authHeader = (tok: string) => ({ authorization: `Bearer ${tok}` });

  beforeAll(async () => {
    server = await buildServer();

    const org = await prisma.organization.create({
      data: { name: `ReconcileInt Org ${suffix}` },
    });
    orgId = org.id;

    const [adminRole, viewerRole] = await Promise.all([
      prisma.role.create({ data: { name: 'Admin', organizationId: orgId } }),
      prisma.role.create({ data: { name: 'Viewer', organizationId: orgId } }),
    ]);

    const [uAdmin, uViewer] = await Promise.all([
      prisma.user.create({
        data: {
          email: `recon-admin-${suffix}@nexworth.cc`,
          passwordHash: 'test-hash',
          organizationId: orgId,
          roleId: adminRole.id,
        },
      }),
      prisma.user.create({
        data: {
          email: `recon-viewer-${suffix}@nexworth.cc`,
          passwordHash: 'test-hash',
          organizationId: orgId,
          roleId: viewerRole.id,
        },
      }),
    ]);
    adminUserId = uAdmin.id;
    viewerUserId = uViewer.id;

    const [accAsset, accLiab] = await Promise.all([
      prisma.account.create({
        data: {
          name: 'ออมทรัพย์ Reconcile Test',
          type: 'SAVING',
          isPersonal: true,
          isActive: true,
          userId: adminUserId,
          organizationId: orgId,
        },
      }),
      prisma.account.create({
        data: {
          name: 'บัตรเครดิต Reconcile Test',
          type: 'LIABILITY',
          isPersonal: true,
          isActive: true,
          userId: adminUserId,
          organizationId: orgId,
        },
      }),
    ]);
    accAssetId = accAsset.id;
    accLiabId = accLiab.id;

    // Seed INTENTIONALLY DRIFTED cached balances:
    // Asset stored=99999 (true ledger will be 50000 - 12000 = 38000)
    // Liability stored=20000 (true ledger will be +8000 - 3000 = 5000)
    const [assetRow] = await Promise.all([
      prisma.asset.create({
        data: { accountId: accAssetId, amount: 99999, userId: adminUserId, organizationId: orgId },
      }),
      prisma.liability.create({
        data: { accountId: accLiabId, amount: 20000, userId: adminUserId, organizationId: orgId },
      }),
    ]);

    const goal = await prisma.goal.create({
      data: {
        name: 'Emergency Goal Reconcile',
        targetAmount: 100000,
        userId: adminUserId,
        organizationId: orgId,
      },
    });
    goalId = goal.id;
    await prisma.goalAllocation.create({
      data: { goalId, assetId: assetRow.id, allocatedAmount: 99999 },
    });

    const [tIncome, tExpense, tDebt] = await Promise.all([
      prisma.transactionType.create({
        data: {
          name: 'รายรับ',
          behavior: 'INCOME',
          organizationId: orgId,
          defaultDirection: 'INBOUND',
          assetMultiplier: 1,
          liabMultiplier: -1,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'รายจ่าย',
          behavior: 'EXPENSE',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          assetMultiplier: -1,
          liabMultiplier: 1,
        },
      }),
      prisma.transactionType.create({
        data: {
          name: 'ชำระหนี้',
          behavior: 'DEBT',
          organizationId: orgId,
          defaultDirection: 'OUTBOUND',
          assetMultiplier: -1,
          liabMultiplier: -1,
        },
      }),
    ]);

    const [cInc, cExp, cDebt] = await Promise.all([
      prisma.transactionCategory.create({ data: { name: 'เงินเดือน', typeId: tIncome.id, organizationId: orgId } }),
      prisma.transactionCategory.create({ data: { name: 'ค่าใช้จ่าย', typeId: tExpense.id, organizationId: orgId } }),
      prisma.transactionCategory.create({ data: { name: 'จ่ายบัตร', typeId: tDebt.id, organizationId: orgId } }),
    ]);

    // Seed transactions (including 2 anomaly dates: out-of-range year 9999 & Thai BE 2569)
    const tx1 = await prisma.transaction.create({
      data: {
        accountId: accAssetId,
        typeId: tIncome.id,
        categoryId: cInc.id,
        amount: 50000,
        direction: 'TO',
        description: 'เงินเดือน (ปีขยะ 9999)',
        date: new Date(Date.UTC(9999, 0, 15, 10, 0, 0)),
        userId: adminUserId,
        organizationId: orgId,
      },
    });
    txGarbageDateId = tx1.id;

    const tx2 = await prisma.transaction.create({
      data: {
        accountId: accAssetId,
        typeId: tExpense.id,
        categoryId: cExp.id,
        amount: 12000,
        direction: 'FROM',
        description: 'ค่าใช้จ่าย (ปี พ.ศ. 2569)',
        date: new Date(Date.UTC(2569, 5, 10, 10, 0, 0)),
        userId: adminUserId,
        organizationId: orgId,
      },
    });
    txBeDateId = tx2.id;

    await prisma.transaction.createMany({
      data: [
        {
          accountId: accLiabId,
          typeId: tExpense.id,
          categoryId: cExp.id,
          amount: 8000,
          direction: 'FROM',
          description: 'รูดบัตรเครดิต',
          date: new Date('2026-06-01T10:00:00.000Z'),
          userId: adminUserId,
          organizationId: orgId,
        },
        {
          accountId: accLiabId,
          typeId: tDebt.id,
          categoryId: cDebt.id,
          amount: 3000,
          direction: 'FROM',
          description: 'ชำระหนี้บัตรเครดิต',
          date: new Date('2026-06-15T10:00:00.000Z'),
          userId: adminUserId,
          organizationId: orgId,
        },
      ],
    });

    adminToken = jsonwebtoken.sign(
      { sub: adminUserId, email: uAdmin.email, role: 'Admin', organizationId: orgId, isSystemAdmin: false },
      config.jwtSecret
    );
    viewerToken = jsonwebtoken.sign(
      { sub: viewerUserId, email: uViewer.email, role: 'Viewer', organizationId: orgId, isSystemAdmin: false },
      config.jwtSecret
    );
    await prisma.session.createMany({
      data: [
        { userId: adminUserId, token: adminToken, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
        { userId: viewerUserId, token: viewerToken, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
      ],
    });
  }, 30000);

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 150));

    await prisma.goalAllocation.deleteMany({ where: { goalId } });
    await prisma.goal.deleteMany({ where: { organizationId: orgId } });
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionCategory.deleteMany({ where: { organizationId: orgId } });
    await prisma.transactionType.deleteMany({ where: { organizationId: orgId } });
    await prisma.asset.deleteMany({ where: { organizationId: orgId } });
    await prisma.liability.deleteMany({ where: { organizationId: orgId } });
    await prisma.account.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId: { in: [adminUserId, viewerUserId] } } });
    await prisma.user.deleteMany({ where: { organizationId: orgId } });
    await prisma.role.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });

    await server.close();
    await prisma.$disconnect();
  }, 30000);

  it('rejects non-Admin (Viewer) with 403 and rejects repair without mandatory reason (400)', async () => {
    const viewerScan = await server.inject({
      method: 'GET',
      url: '/api/v1/accounts/reconcile',
      headers: authHeader(viewerToken),
    });
    expect(viewerScan.statusCode).toBe(403);

    const viewerRepair = await server.inject({
      method: 'POST',
      url: '/api/v1/accounts/reconcile',
      headers: authHeader(viewerToken),
      payload: { reason: 'Should be blocked' },
    });
    expect(viewerRepair.statusCode).toBe(403);

    const missingReason = await server.inject({
      method: 'POST',
      url: '/api/v1/accounts/reconcile',
      headers: authHeader(adminToken),
      payload: { reason: '  ' },
    });
    expect(missingReason.statusCode).toBe(400);
  });

  it('dry-run detects Asset & Liability drifts and anomaly dates without mutating DB, then atomic repair fixes everything and writes AuditLog', async () => {
    // 1. Dry-run scan
    const scanRes = await server.inject({
      method: 'GET',
      url: '/api/v1/accounts/reconcile',
      headers: authHeader(adminToken),
    });
    expect(scanRes.statusCode).toBe(200);
    const scan = scanRes.json();

    expect(scan.summary.totalAccounts).toBe(2);
    expect(scan.summary.mismatchedAccounts).toBe(2);
    expect(scan.summary.anomalyDateCount).toBe(2);

    const assetItem = scan.accounts.find((a: any) => a.accountId === accAssetId);
    expect(assetItem.storedBalance).toBe(99999);
    expect(assetItem.calculatedBalance).toBe(38000);
    expect(assetItem.diff).toBe(61999);
    expect(assetItem.isMatch).toBe(false);

    const liabItem = scan.accounts.find((a: any) => a.accountId === accLiabId);
    expect(liabItem.isLiability).toBe(true);
    expect(liabItem.storedBalance).toBe(20000);
    expect(liabItem.calculatedBalance).toBe(5000);
    expect(liabItem.diff).toBe(15000);
    expect(liabItem.isMatch).toBe(false);

    const beAnomaly = scan.anomalyDates.find((a: any) => a.transactionId === txBeDateId);
    expect(beAnomaly.reason).toBe('BUDDHIST_ERA_OFFSET');
    expect(new Date(beAnomaly.suggestedDate).getUTCFullYear()).toBe(2026);

    const garbageAnomaly = scan.anomalyDates.find((a: any) => a.transactionId === txGarbageDateId);
    expect(garbageAnomaly.reason).toBe('OUT_OF_SAFE_RANGE');

    // 2. Atomic repair
    const repairRes = await server.inject({
      method: 'POST',
      url: '/api/v1/accounts/reconcile',
      headers: authHeader(adminToken),
      payload: {
        reason: 'Reconcile drifted Asset/Liability balances and sanitize anomaly dates',
        repairBalances: true,
        sanitizeDates: true,
      },
    });
    expect(repairRes.statusCode).toBe(200);
    const repair = repairRes.json();

    expect(repair.repairedBalancesCount).toBe(2);
    expect(repair.sanitizedDatesCount).toBe(2);
    expect(repair.report.summary.mismatchedAccounts).toBe(0);
    expect(repair.report.summary.anomalyDateCount).toBe(0);

    // 3. Verify DB rows directly: Asset, Liability, GoalAllocation, Transaction dates, AuditLog
    const [updatedAsset, updatedLiab, updatedAlloc, fixedBeTx, fixedGarbageTx, auditLog] =
      await Promise.all([
        prisma.asset.findUnique({ where: { accountId: accAssetId } }),
        prisma.liability.findUnique({ where: { accountId: accLiabId } }),
        prisma.goalAllocation.findFirst({ where: { goalId } }),
        prisma.transaction.findUnique({ where: { id: txBeDateId } }),
        prisma.transaction.findUnique({ where: { id: txGarbageDateId } }),
        prisma.auditLog.findFirst({
          where: { organizationId: orgId, action: 'RECONCILE_BALANCES' },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

    expect(updatedAsset?.amount).toBe(38000);
    expect(updatedLiab?.amount).toBe(5000);
    expect(updatedAlloc?.allocatedAmount).toBe(38000);
    expect(fixedBeTx?.date.getUTCFullYear()).toBe(2026);
    expect(fixedGarbageTx!.date.getUTCFullYear()).toBeGreaterThanOrEqual(1900);
    expect(fixedGarbageTx!.date.getUTCFullYear()).toBeLessThanOrEqual(2100);
    expect(auditLog).not.toBeNull();
    expect(auditLog?.reason).toContain('Reconcile drifted Asset/Liability');
  });
});
