/**
 * Integration Tests: Global UTF-8 Enforcement & Thai Data Integrity (NEX-91 / NEX-BUG-03)
 *
 * Full-stack HTTP -> Fastify onSend hook -> Controller -> Real PostgreSQL -> UTF-8 Verification.
 * Non-destructive: creates an isolated test organization and cleans up all test rows in afterAll.
 *
 * Run: npx vitest run src/tests/utf8-encoding.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import jsonwebtoken from 'jsonwebtoken';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { config } from '../config';

describe('UTF-8 Encoding & Thai Data Integrity — Real Postgres Integration (NEX-91)', () => {
  let server: FastifyInstance;
  let token: string;
  let orgId: string;
  let userId: string;
  let bankId: string;
  let configKey: string;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const thaiTypeName = 'รายจ่ายประจำ · ค่าอุปโภคบริโภค';
  const thaiCategoryName = 'ค่าอาหารและเครื่องดื่ม · เงินฉุกเฉิน ฿1,500';
  const thaiAccountName = 'กสิกรไทย · บัญชีออมทรัพย์เพื่อเป้าหมาย';
  const thaiTxDesc = 'ซื้อกาแฟเย็นและข้าวผัดกะเพราไข่ดาว ฿185.50';
  const thaiConfigLabel = 'เงินมีเป้าหมาย · สำรองฉุกเฉิน';

  const authHeaders = () => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    server = await buildServer();

    // Register a test-only route with uppercase JSON Content-Type and no charset
    // to prove the global onSend hook upgrades it case-insensitively.
    server.get('/api/v1/__test-utf8-case', async (_req, reply) => {
      return reply
        .header('Content-Type', 'Application/JSON')
        .send(JSON.stringify({ label: thaiCategoryName }));
    });

    const org = await prisma.organization.create({
      data: { name: `UTF8Int Org ${suffix}` },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        email: `utf8-int-${suffix}@nexworth.cc`,
        passwordHash: 'test-hash',
        organizationId: orgId,
      },
    });
    userId = user.id;

    const bank = await prisma.bank.create({
      data: {
        code: 'KBK',
        name: 'ธนาคารกสิกรไทย (ทดสอบ UTF-8)',
        color: '#00A950',
        isActive: true,
        organizationId: orgId,
      },
    });
    bankId = bank.id;

    configKey = `TEST_UTF8_CONFIG_${suffix}`;
    await prisma.systemConfig.create({
      data: {
        key: configKey,
        category: 'DROPDOWNS',
        value: [{ value: 'GOAL_SAVING', label: thaiConfigLabel }],
        updatedBy: 'UTF8_TEST',
      },
    });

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

    await prisma.systemConfig.deleteMany({ where: { key: configKey } });
    await prisma.transaction.updateMany({ where: { organizationId: orgId }, data: { linkedTransactionId: null } });
    await prisma.transaction.deleteMany({ where: { organizationId: orgId } });
    await prisma.financialRecord.deleteMany({ where: { organizationId: orgId } });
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
  }, 30000);

  it('enforces application/json; charset=utf-8 globally (including case-insensitive headers) and removes unauthenticated /debug-encoding', async () => {
    const healthRes = await server.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(String(healthRes.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
    expect(healthRes.json()).toMatchObject({ status: 'ok', database: 'connected' });

    const caseRes = await server.inject({ method: 'GET', url: '/api/v1/__test-utf8-case' });
    expect(caseRes.statusCode).toBe(200);
    expect(String(caseRes.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
    expect(caseRes.json().label).toBe(thaiCategoryName);

    const debugRes = await server.inject({ method: 'GET', url: '/api/v1/debug-encoding' });
    expect(debugRes.statusCode).toBe(404);
  });

  it('round-trips Thai UTF-8 text cleanly across Types, Categories, Accounts, Configs, and Transactions with zero mojibake', async () => {
    // 1. Create & GET Type
    const typeCreateRes = await server.inject({
      method: 'POST',
      url: '/api/v1/types',
      headers: authHeaders(),
      payload: { name: thaiTypeName, behavior: 'EXPENSE', isActive: true },
    });
    expect(typeCreateRes.statusCode).toBe(201);
    expect(String(typeCreateRes.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
    const createdTypeId = typeCreateRes.json().type.id;

    // 2. Create & GET Category
    const catCreateRes = await server.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: authHeaders(),
      payload: { name: thaiCategoryName, typeId: createdTypeId, isActive: true },
    });
    expect(catCreateRes.statusCode).toBe(201);
    expect(String(catCreateRes.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
    const createdCatId = catCreateRes.json().category.id;

    // 3. Create & GET Account
    const accCreateRes = await server.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders(),
      payload: {
        name: thaiAccountName,
        type: 'CASHFLOW',
        bankId,
        isPersonal: true,
        isActive: true,
      },
    });
    expect(accCreateRes.statusCode).toBe(201);
    expect(String(accCreateRes.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
    const createdAccId = accCreateRes.json().account.id;

    // 4. Create & GET Transaction
    const txCreateRes = await server.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders(),
      payload: {
        fromAccountId: createdAccId,
        typeId: createdTypeId,
        categoryId: createdCatId,
        amount: 185.5,
        description: thaiTxDesc,
        date: '2026-12-07T10:00:00.000Z',
      },
    });
    expect(txCreateRes.statusCode).toBe(201);
    expect(String(txCreateRes.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);

    // 5. Verify all GET endpoints return exact UTF-8 Thai strings and utf-8 Content-Type
    const [typesRes, catsRes, accsRes, txsRes, cfgRes] = await Promise.all([
      server.inject({ method: 'GET', url: '/api/v1/types', headers: authHeaders() }),
      server.inject({ method: 'GET', url: '/api/v1/categories', headers: authHeaders() }),
      server.inject({ method: 'GET', url: '/api/v1/accounts', headers: authHeaders() }),
      server.inject({ method: 'GET', url: '/api/v1/transactions?month=12&year=2026', headers: authHeaders() }),
      server.inject({ method: 'GET', url: `/api/v1/configs?key=${encodeURIComponent(configKey)}`, headers: authHeaders() }),
    ]);

    for (const res of [typesRes, catsRes, accsRes, txsRes, cfgRes]) {
      expect(res.statusCode).toBe(200);
      expect(String(res.headers['content-type'])).toMatch(/application\/json;\s*charset=utf-8/i);
      expect(res.body).not.toContain('\uFFFD');
      expect(res.body).not.toContain('???');
    }

    expect(typesRes.json().types.some((t: any) => t.name === thaiTypeName)).toBe(true);
    expect(catsRes.json().categories.some((c: any) => c.name === thaiCategoryName)).toBe(true);
    expect(accsRes.json().accounts.some((a: any) => a.name === thaiAccountName)).toBe(true);
    expect(txsRes.json().transactions.some((tx: any) => tx.description === thaiTxDesc)).toBe(true);
    expect(cfgRes.json().data[0].value[0].label).toBe(thaiConfigLabel);
  });
});
