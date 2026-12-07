/**
 * Integration Tests: Team Invitation RBAC, IDOR, Mailer Fallback & Full HTTP Flow (NEX-93 / NEX-FEAT-03)
 *
 * Full-stack HTTP -> Fastify JWT/Session + RBAC Middleware -> Controller -> Service -> Real PostgreSQL.
 * Non-destructive: creates isolated organizations/users/sessions in beforeAll and cleans them up in afterAll.
 *
 * Run: npx vitest run src/tests/invitation_integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('Team Invitation Full-Stack HTTP — Real Postgres Integration (NEX-93)', () => {
  let server: FastifyInstance;

  let orgAId: string;
  let orgBId: string;

  let adminRoleAId: string;
  let editorRoleAId: string;
  let inactiveRoleAId: string;
  let viewerRoleAId: string;
  let roleBId: string;

  let adminUserId: string;
  let viewerUserId: string;
  let targetUserId: string;
  let revokedTargetUserId: string;

  let adminToken: string;
  let viewerToken: string;
  let targetToken: string;
  let revokedTargetToken: string;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminEmail = `inv-admin-${suffix}@nexworth.cc`;
  const viewerEmail = `inv-viewer-${suffix}@nexworth.cc`;
  const targetEmail = `inv-target-${suffix}@nexworth.cc`;
  const revokedTargetEmail = `inv-revoked-${suffix}@nexworth.cc`;
  const expiredTargetEmail = `inv-expired-${suffix}@nexworth.cc`;

  const authHeader = (tok: string) => ({ authorization: `Bearer ${tok}` });

  const signAndPersistSession = async (user: {
    id: string;
    email: string;
    role: string;
    organizationId: string | null;
  }) => {
    const tok = jsonwebtoken.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        isSystemAdmin: false,
      },
      config.jwtSecret
    );
    await prisma.session.create({
      data: {
        userId: user.id,
        token: tok,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    return tok;
  };

  beforeAll(async () => {
    server = await buildServer();

    const [orgA, orgB] = await Promise.all([
      prisma.organization.create({ data: { name: `InviteOrg A ${suffix}` } }),
      prisma.organization.create({ data: { name: `InviteOrg B ${suffix}` } }),
    ]);
    orgAId = orgA.id;
    orgBId = orgB.id;

    const [rAdmin, rEditor, rInactive, rViewer, rOtherOrg] = await Promise.all([
      prisma.role.create({ data: { name: 'Admin', organizationId: orgAId, isActive: true } }),
      prisma.role.create({ data: { name: 'Editor', organizationId: orgAId, isActive: true } }),
      prisma.role.create({ data: { name: 'LegacyInactive', organizationId: orgAId, isActive: false } }),
      prisma.role.create({ data: { name: 'Viewer', organizationId: orgAId, isActive: true } }),
      prisma.role.create({ data: { name: 'Editor', organizationId: orgBId, isActive: true } }),
    ]);
    adminRoleAId = rAdmin.id;
    editorRoleAId = rEditor.id;
    inactiveRoleAId = rInactive.id;
    viewerRoleAId = rViewer.id;
    roleBId = rOtherOrg.id;

    const [uAdmin, uViewer, uTarget, uRevokedTarget] = await Promise.all([
      prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash: 'test-hash',
          firstName: 'Org',
          lastName: 'Admin',
          organizationId: orgAId,
          roleId: adminRoleAId,
        },
      }),
      prisma.user.create({
        data: {
          email: viewerEmail,
          passwordHash: 'test-hash',
          firstName: 'Org',
          lastName: 'Viewer',
          organizationId: orgAId,
          roleId: viewerRoleAId,
        },
      }),
      prisma.user.create({
        data: {
          email: targetEmail,
          passwordHash: 'test-hash',
          firstName: 'New',
          lastName: 'Member',
          organizationId: orgBId,
          roleId: roleBId,
        },
      }),
      prisma.user.create({
        data: {
          email: revokedTargetEmail,
          passwordHash: 'test-hash',
          firstName: 'Revoked',
          lastName: 'Member',
          organizationId: orgBId,
          roleId: roleBId,
        },
      }),
    ]);
    adminUserId = uAdmin.id;
    viewerUserId = uViewer.id;
    targetUserId = uTarget.id;
    revokedTargetUserId = uRevokedTarget.id;

    [adminToken, viewerToken, targetToken, revokedTargetToken] = await Promise.all([
      signAndPersistSession({ id: adminUserId, email: adminEmail, role: 'Admin', organizationId: orgAId }),
      signAndPersistSession({ id: viewerUserId, email: viewerEmail, role: 'Viewer', organizationId: orgAId }),
      signAndPersistSession({ id: targetUserId, email: targetEmail, role: 'Editor', organizationId: orgBId }),
      signAndPersistSession({ id: revokedTargetUserId, email: revokedTargetEmail, role: 'Editor', organizationId: orgBId }),
    ]);
  }, 30000);

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 150));

    const userIds = [adminUserId, viewerUserId, targetUserId, revokedTargetUserId].filter(Boolean);
    const orgIds = [orgAId, orgBId].filter(Boolean);

    await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.invitation.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.role.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });

    await server.close();
    await prisma.$disconnect();
  }, 30000);

  it('enforces RBAC: rejects non-Admin (Viewer) on POST, GET, and DELETE /api/v1/invitations with 403', async () => {
    const postRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(viewerToken),
      payload: { email: targetEmail, roleId: editorRoleAId },
    });
    expect(postRes.statusCode).toBe(403);

    const getRes = await server.inject({
      method: 'GET',
      url: '/api/v1/invitations',
      headers: authHeader(viewerToken),
    });
    expect(getRes.statusCode).toBe(403);

    const delRes = await server.inject({
      method: 'DELETE',
      url: '/api/v1/invitations/00000000-0000-4000-8000-000000000000',
      headers: authHeader(viewerToken),
    });
    expect(delRes.statusCode).toBe(403);
  });

  it('blocks cross-tenant and inactive role IDOR when sending an invitation', async () => {
    const crossTenantRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
      payload: { email: targetEmail, roleId: roleBId },
    });
    expect(crossTenantRes.statusCode).toBe(400);
    expect(crossTenantRes.json().error).toBe('Invalid organization or role');

    const inactiveRoleRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
      payload: { email: targetEmail, roleId: inactiveRoleAId },
    });
    expect(inactiveRoleRes.statusCode).toBe(400);
    expect(inactiveRoleRes.json().error).toBe('Invalid organization or role');
  });

  it('full happy path: Admin invites (case-insensitive email) -> GET hides raw token -> duplicates blocked -> Target accepts & receives fresh JWT', async () => {
    // Send with mixed-case email to verify normalization
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
      payload: { email: targetEmail.toUpperCase(), roleId: editorRoleAId },
    });
    expect(createRes.statusCode).toBe(201);
    const createdBody = createRes.json();
    expect(createdBody.invitation.email).toBe(targetEmail);
    expect(createdBody.invitation.status).toBe('PENDING');
    expect(createdBody.invitePath).toMatch(/^\/invite\/accept\?token=[a-f0-9]{64}$/);
    const rawToken = createdBody.invitePath.split('token=')[1];

    // Duplicate pending invite is rejected
    const dupRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
      payload: { email: targetEmail, roleId: editorRoleAId },
    });
    expect(dupRes.statusCode).toBe(400);

    // Inviting existing org member is rejected
    const alreadyInOrgRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
      payload: { email: viewerEmail, roleId: editorRoleAId },
    });
    expect(alreadyInOrgRes.statusCode).toBe(400);

    // GET /invitations lists invitation WITHOUT leaking raw token
    const listRes = await server.inject({
      method: 'GET',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
    });
    expect(listRes.statusCode).toBe(200);
    const list = listRes.json() as any[];
    const item = list.find((i) => i.id === createdBody.invitation.id);
    expect(item).toBeDefined();
    expect(item.token).toBeUndefined();
    expect(item.role?.name).toBe('Editor');

    // Wrong logged-in user cannot hijack token (403 EMAIL_MISMATCH)
    const hijackRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      headers: authHeader(viewerToken),
      payload: { token: rawToken },
    });
    expect(hijackRes.statusCode).toBe(403);

    // Target user accepts invite -> receives fresh JWT & immediately reflects Org A + Editor role
    const acceptRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      headers: authHeader(targetToken),
      payload: { token: rawToken },
    });
    expect(acceptRes.statusCode).toBe(200);
    const acceptBody = acceptRes.json();
    expect(acceptBody.token).toBeTruthy();
    expect(acceptBody.user.organizationId).toBe(orgAId);
    expect(acceptBody.user.role).toBe('Editor');

    // Verify fresh token works immediately on /api/v1/auth/me with updated org & role
    const meRes = await server.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(acceptBody.token),
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.organizationId).toBe(orgAId);
    expect(meRes.json().user.role).toBe('Editor');

    // Re-accepting already ACCEPTED invite fails with 400
    const replayRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      headers: authHeader(acceptBody.token),
      payload: { token: rawToken },
    });
    expect(replayRes.statusCode).toBe(400);
  });

  it('revocation & expiration: revoked invite returns exact Thai BA message and expired invite transitions to EXPIRED', async () => {
    // 1. Send + Revoke
    const createRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: authHeader(adminToken),
      payload: { email: revokedTargetEmail, roleId: viewerRoleAId },
    });
    expect(createRes.statusCode).toBe(201);
    const { invitation, invitePath } = createRes.json();
    const revokedToken = invitePath.split('token=')[1];

    const revokeRes = await server.inject({
      method: 'DELETE',
      url: `/api/v1/invitations/${invitation.id}`,
      headers: authHeader(adminToken),
    });
    expect(revokeRes.statusCode).toBe(200);

    const acceptRevokedRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      headers: authHeader(revokedTargetToken),
      payload: { token: revokedToken },
    });
    expect(acceptRevokedRes.statusCode).toBe(400);
    expect(acceptRevokedRes.json().error).toBe('ลิงก์คำเชิญไม่ถูกต้องหรือถูกยกเลิกแล้ว');

    // 2. Expired token -> transitions to EXPIRED and rejects with 400
    const expiredToken = `expired-token-${suffix}`;
    const expiredInvite = await prisma.invitation.create({
      data: {
        email: expiredTargetEmail,
        organizationId: orgAId,
        roleId: viewerRoleAId,
        token: expiredToken,
        status: 'PENDING',
        expiresAt: new Date(Date.now() - 60 * 1000),
        invitedByUserId: adminUserId,
      },
    });

    const acceptExpiredRes = await server.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      headers: authHeader(targetToken),
      payload: { token: expiredToken },
    });
    expect(acceptExpiredRes.statusCode).toBe(400);
    expect(acceptExpiredRes.json().error).toBe('This invitation has expired');

    const refreshed = await prisma.invitation.findUnique({ where: { id: expiredInvite.id } });
    expect(refreshed?.status).toBe('EXPIRED');
  });
});
