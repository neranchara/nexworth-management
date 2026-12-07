/**
 * Integration Tests: AI Slip Verification Endpoint (NEX-92 / NEX-BUG-04)
 *
 * Full-stack HTTP -> Fastify auth middleware -> /api/v1/ai/verify-slip -> Real PostgreSQL Session.
 * Non-destructive: creates an isolated org/user/session in beforeAll and cleans up in afterAll.
 *
 * Run: npx vitest run src/tests/verify-slip.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('AI /verify-slip Endpoint — Real Postgres Auth Integration (NEX-92)', () => {
  let server: FastifyInstance;
  let token: string;
  let orgId: string;
  let userId: string;

  const authHeaders = () => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    server = await buildServer();

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const org = await prisma.organization.create({
      data: { name: `VerifySlipInt Org ${suffix}` },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        email: `verifyslip-int-${suffix}@nexworth.cc`,
        passwordHash: 'test-hash',
        organizationId: orgId,
      },
    });
    userId = user.id;

    token = jsonwebtoken.sign(
      { sub: userId, email: user.email, role: 'Admin', organizationId: orgId },
      config.jwtSecret
    );
    await prisma.session.create({
      data: { userId, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
  }, 30000);

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 150));
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await server.close();
    await prisma.$disconnect();
  }, 30000);

  it('rejects unauthenticated requests with 401 and invalid/empty payloads with 400', async () => {
    const unauthRes = await server.inject({
      method: 'POST',
      url: '/api/v1/ai/verify-slip',
      payload: { payload: '00410006000001010300402200461' },
    });
    expect(unauthRes.statusCode).toBe(401);

    const emptyRes = await server.inject({
      method: 'POST',
      url: '/api/v1/ai/verify-slip',
      headers: authHeaders(),
      payload: { payload: '   ' },
    });
    expect(emptyRes.statusCode).toBe(400);
    expect(emptyRes.json().success).toBe(false);

    const missingRes = await server.inject({
      method: 'POST',
      url: '/api/v1/ai/verify-slip',
      headers: authHeaders(),
      payload: {},
    });
    expect(missingRes.statusCode).toBe(400);
  });

  it('verifies QR slip payload and returns UTF-8 Thai receiverName, amount, and valid ISO transTime', async () => {
    const res = await server.inject({
      method: 'POST',
      url: '/api/v1/ai/verify-slip',
      headers: authHeaders(),
      payload: { payload: '00410006000001010300402200461' },
    });

    expect(res.statusCode).toBe(200);
    expect(String(res.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.amount).toBe(8500);
    expect(body.data.receiverName).toBe('เนรัญชรา (KBank)');
    expect(body.data.bankName).toBe('KBank');
    expect(Number.isNaN(new Date(body.data.transTime).getTime())).toBe(false);
  });
});
