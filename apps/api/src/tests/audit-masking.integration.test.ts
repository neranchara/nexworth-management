/**
 * Integration Tests: AuditLog PII & Sensitive Data Masking (NEX-94 / NEX-SEC-01)
 *
 * Verifies real Prisma AuditLog middleware against PostgreSQL:
 * - User passwordHash, pairingCode, lineUserId, email are masked in AuditLog.oldValue & newValue
 * - Account accountNumber is partially masked while name & business fields stay intact
 * - PasswordReset & Invitation tokens are fully redacted
 * - Original Prisma return objects are NEVER mutated in memory
 *
 * Non-destructive: creates an isolated test organization and cleans up all test rows in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../lib/prisma';
import { REDACTED_VALUE } from '../utils/maskSensitiveData';

async function waitForAuditLog(entity: string, entityId: string, action: string, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const log = await prisma.auditLog.findFirst({
      where: { entity, entityId, action },
      orderBy: { createdAt: 'desc' },
    });
    if (log) return log;
    await new Promise((r) => setTimeout(r, 80));
  }
  return null;
}

describe('AuditLog PII Masking — Real Postgres Integration (NEX-94)', () => {
  let orgId: string;
  let roleId: string;
  let userId: string;
  let accountId: string;
  let resetId: string;
  let inviteId: string;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const rawEmail = `auditmask-${suffix}@nexworth.cc`;
  const rawPasswordHash1 = `$2b$10$initialSecretHashValue${suffix}`;
  const rawPasswordHash2 = `$2b$10$updatedSecretHashValue${suffix}`;
  const rawPairingCode = `PAIR-${suffix}`;
  const rawLineUserId = `U9876543210${suffix}xy`;
  const rawAccountNumber = '123-4-56789-0';
  const rawResetToken = `reset-secret-token-${suffix}`;
  const rawInviteToken = `invite-secret-token-${suffix}`;
  const rawInviteEmail = `invitee-${suffix}@nexworth.cc`;

  beforeAll(async () => {
    const org = await prisma.organization.create({
      data: { name: `AuditMaskInt Org ${suffix}` },
    });
    orgId = org.id;

    const role = await prisma.role.create({
      data: { name: 'Member', organizationId: orgId },
    });
    roleId = role.id;
  }, 30000);

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 200));
    const entityIds = [orgId, roleId, userId, accountId, resetId, inviteId].filter(Boolean);
    if (entityIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
    }
    if (orgId) {
      await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
      await prisma.invitation.deleteMany({ where: { organizationId: orgId } });
      await prisma.passwordReset.deleteMany({ where: { email: rawEmail } });
      await prisma.account.deleteMany({ where: { organizationId: orgId } });
      await prisma.user.deleteMany({ where: { organizationId: orgId } });
      await prisma.role.deleteMany({ where: { organizationId: orgId } });
      await prisma.organization.deleteMany({ where: { id: orgId } });
    }
  }, 30000);

  it('masks User passwordHash, pairingCode, lineUserId, and email on CREATE & UPDATE without mutating returned User', async () => {
    const createdUser = await prisma.user.create({
      data: {
        email: rawEmail,
        passwordHash: rawPasswordHash1,
        pairingCode: rawPairingCode,
        lineUserId: rawLineUserId,
        firstName: 'PII',
        lastName: 'Tester',
        organizationId: orgId,
        roleId,
      },
    });
    userId = createdUser.id;

    // Crucial immutability check: Prisma return object MUST stay unmasked for auth/controllers
    expect(createdUser.email).toBe(rawEmail);
    expect(createdUser.passwordHash).toBe(rawPasswordHash1);
    expect(createdUser.pairingCode).toBe(rawPairingCode);
    expect(createdUser.lineUserId).toBe(rawLineUserId);

    const createLog = await waitForAuditLog('User', userId, 'CREATE');
    expect(createLog).not.toBeNull();

    const createNew = createLog!.newValue as Record<string, any>;
    const createSerialized = JSON.stringify(createNew);
    expect(createNew.passwordHash).toBe(REDACTED_VALUE);
    expect(createNew.pairingCode).toBe(REDACTED_VALUE);
    expect(createNew.email).toBe('au***@nexworth.cc');
    expect(createNew.lineUserId).toMatch(/^U98\*\*\*xy$/);
    expect(createNew.firstName).toBe('PII');
    expect(createSerialized).not.toContain(rawPasswordHash1);
    expect(createSerialized).not.toContain(rawPairingCode);
    expect(createSerialized).not.toContain(rawEmail);
    expect(createSerialized).not.toContain(rawLineUserId);

    // Update passwordHash and verify BOTH oldValue & newValue are masked in AuditLog
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: rawPasswordHash2 },
    });
    expect(updatedUser.passwordHash).toBe(rawPasswordHash2);

    const updateLog = await waitForAuditLog('User', userId, 'UPDATE');
    expect(updateLog).not.toBeNull();

    const oldVal = updateLog!.oldValue as Record<string, any>;
    const newVal = updateLog!.newValue as Record<string, any>;
    expect(oldVal.passwordHash).toBe(REDACTED_VALUE);
    expect(newVal.passwordHash).toBe(REDACTED_VALUE);
    expect(JSON.stringify(oldVal)).not.toContain(rawPasswordHash1);
    expect(JSON.stringify(newVal)).not.toContain(rawPasswordHash2);
  });

  it('partially masks Account.accountNumber while keeping account name & business fields traceable', async () => {
    const acc = await prisma.account.create({
      data: {
        name: 'กสิกร Audit Test',
        type: 'CASHFLOW',
        accountNumber: rawAccountNumber,
        userId,
        organizationId: orgId,
      },
    });
    accountId = acc.id;

    expect(acc.accountNumber).toBe(rawAccountNumber);

    const createLog = await waitForAuditLog('Account', accountId, 'CREATE');
    expect(createLog).not.toBeNull();
    const newVal = createLog!.newValue as Record<string, any>;
    expect(newVal.name).toBe('กสิกร Audit Test');
    expect(newVal.accountNumber).toBe('****89-0');
    expect(JSON.stringify(newVal)).not.toContain(rawAccountNumber);
  });

  it('redacts tokens and masks emails on PasswordReset and Invitation AuditLogs', async () => {
    const reset = await prisma.passwordReset.create({
      data: {
        email: rawEmail,
        token: rawResetToken,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });
    resetId = reset.id;
    expect(reset.token).toBe(rawResetToken);

    const invite = await prisma.invitation.create({
      data: {
        email: rawInviteEmail,
        token: rawInviteToken,
        organizationId: orgId,
        roleId,
        invitedByUserId: userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });
    inviteId = invite.id;
    expect(invite.token).toBe(rawInviteToken);

    const [resetLog, inviteLog] = await Promise.all([
      waitForAuditLog('PasswordReset', resetId, 'CREATE'),
      waitForAuditLog('Invitation', inviteId, 'CREATE'),
    ]);

    expect(resetLog).not.toBeNull();
    expect((resetLog!.newValue as any).token).toBe(REDACTED_VALUE);
    expect((resetLog!.newValue as any).email).toBe('au***@nexworth.cc');
    expect(JSON.stringify(resetLog!.newValue)).not.toContain(rawResetToken);
    expect(JSON.stringify(resetLog!.newValue)).not.toContain(rawEmail);

    expect(inviteLog).not.toBeNull();
    expect((inviteLog!.newValue as any).token).toBe(REDACTED_VALUE);
    expect((inviteLog!.newValue as any).email).toBe('in***@nexworth.cc');
    expect(JSON.stringify(inviteLog!.newValue)).not.toContain(rawInviteToken);
    expect(JSON.stringify(inviteLog!.newValue)).not.toContain(rawInviteEmail);
  });
});
