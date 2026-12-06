import { config } from './config/index'; // MUST BE FIRST
import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyJwt from '@fastify/jwt';
import fastifyRawBody from 'fastify-raw-body';
import multipart from '@fastify/multipart';
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import transactionRoutes from './routes/transaction.routes';
import { impersonationGuard } from './middlewares/impersonation.middleware';
import { performanceRequestHook, performanceResponseHook } from './middlewares/performance.middleware';
import { contextRequestHook } from './middlewares/context.middleware';

export const buildServer = async (): Promise<FastifyInstance> => {
  const isTestEnv = !!process.env.VITEST || process.env.NODE_ENV === 'test';
  const server = Fastify({
    logger: !isTestEnv,
    routerOptions: { ignoreTrailingSlash: true },
  });

  await server.register(fastifyRawBody, {
    field: 'rawBody',
    global: true,
    encoding: 'utf8', // Ensure raw body is UTF-8
    runFirst: true
  });
  
  await server.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB limit
    }
  });

  await server.register(cors, {
    origin: config.cors.origin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Requested-With'],
    credentials: config.cors.credentials,
    preflightContinue: false, // Let the plugin handle the response
    preflight: true
  });

  await server.register(fastifyJwt, {
    secret: config.jwtSecret
  });

  const fastifyRateLimit = (await import('@fastify/rate-limit')).default;
  
  await server.register(fastifyRateLimit, {
    max: config.rateLimit.max,
    timeWindow: config.rateLimit.timeWindow,
    allowList: config.isStaging ? ['127.0.0.1', 'localhost'] : []
  });

  // Global Context & Performance Interceptors
  server.addHook('onRequest', contextRequestHook);
  server.addHook('onRequest', performanceRequestHook);
  server.addHook('onResponse', performanceResponseHook);


  // Global Impersonation Guard (Read-only enforcement)
  server.addHook('preHandler', impersonationGuard);

  // Health Check Route
    server.get('/', async () => {
      return { 
        message: 'Nexworth API is online!',
        status: 'stable',
        version: '3.2.0'
      };
    });

  server.get('/health', async (request, reply) => {
    try {
      const { prisma } = await import('./lib/prisma');
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'connected' };
    } catch (err: any) {
      // Return 200 to keep health checks green but notify database state/wake-up trigger
      return reply.code(200).send({
        status: 'ok',
        database: 'waking_up_or_error',
        message: err.message
      });
    }
  });

  // ISP Policy: Global UTF-8 Enforcement for Thai Language Support
  server.addHook('onSend', async (request, reply, payload) => {
    const contentType = reply.getHeader('content-type') as string;
    if (contentType && contentType.includes('application/json') && !contentType.includes('charset')) {
      reply.header('content-type', 'application/json; charset=utf-8');
    }
    return payload;
  });

  server.get('/api/v1/debug-encoding', async (request, reply) => {
    const { prisma } = await import('./lib/prisma');
    const configs = await prisma.systemConfig.findMany({
      where: { category: 'DROPDOWNS' }
    });
    const banks = await prisma.bank.findMany({ take: 3 });
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .send({ configs, banks });
  });

    // API Routes
    await server.register(authRoutes, { prefix: '/api/v1/auth' });
    await server.register(userRoutes, { prefix: '/api/v1' });
    
    const bankRoutes = (await import('./routes/bank.routes')).default;
    const accountRoutes = (await import('./routes/account.routes')).default;
    const categoryRoutes = (await import('./routes/category.routes')).default;
    
    const dashboardRoutes = (await import('./routes/dashboard.routes')).default;
    const { loanRoutes } = await import('./routes/loan.routes');
    const { goalRoutes } = await import('./routes/goal.routes');
    const typeRoutes = (await import('./routes/type.routes')).default;
    const permissionRoutes = (await import('./routes/permission.routes')).default;
  
    const financialRecordRoutes = (await import('./routes/financial-record.routes')).default;
    const { alertRoutes } = await import('./routes/alert.routes');
  
    await server.register(bankRoutes, { prefix: '/api/v1' });
    await server.register(accountRoutes, { prefix: '/api/v1' });
    await server.register(typeRoutes, { prefix: '/api/v1' });
    await server.register(categoryRoutes, { prefix: '/api/v1' });
    await server.register(transactionRoutes, { prefix: '/api/v1' });
    await server.register(permissionRoutes, { prefix: '/api/v1' });
    await server.register(financialRecordRoutes, { prefix: '/api/v1' });
    await server.register(dashboardRoutes, { prefix: '/api/v1/dashboard' });
    await server.register(loanRoutes, { prefix: '/api/v1/loans' });
    await server.register(goalRoutes, { prefix: '/api/v1/goals' });
    
    const aiRoutes = (await import('./routes/ai.routes')).default;
    await server.register(aiRoutes, { prefix: '/api/v1/ai' });
  
    const organizationRoutes = (await import('./routes/organization.routes')).default;
    await server.register(organizationRoutes, { prefix: '/api/v1/organizations' });

    const invitationRoutes = (await import('./routes/invitation.routes')).default;
    await server.register(invitationRoutes, { prefix: '/api/v1/invitations' });

    const settingsRoutes = (await import('./routes/settings.routes')).default;
    await server.register(settingsRoutes, { prefix: '/api/v1/settings' });

    const featureFlagsRoutes = (await import('./routes/feature-flags.routes')).default;
    await server.register(featureFlagsRoutes, { prefix: '/api/v1/features' });

    const configRoutes = (await import('./routes/config.routes')).default;
    await server.register(configRoutes, { prefix: '/api/v1' });

    await server.register(alertRoutes, { prefix: '/api/v1/admin/alerts' });

    // LINE Webhook Routes (to support both API and Bot services handling)
    const lineWebhookRoutes = (await import('./routes/lineWebhookRoutes')).default;
    await server.register(lineWebhookRoutes, { prefix: '/api/webhook/line' });

  return server;
};

const runSchemaMigrations = async () => {
  const { prisma } = await import('./lib/prisma.js');
  const run = (sql: string) => prisma.$executeRawUnsafe(sql).catch((e: any) => {
    if (!e.message?.includes('already exists') && !e.message?.includes('already of type')) {
      console.warn('[migration] warning:', e.message);
    }
  });

  // Convert Account.type from enum to text (safe — keeps all data)
  await run(`ALTER TABLE "Account" ALTER COLUMN "type" TYPE TEXT USING "type"::TEXT`);

  // New User columns (with defaults — no data loss)
  await run(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "savingRateTarget" DOUBLE PRECISION NOT NULL DEFAULT 0.20`);
  await run(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "investmentRateTarget" DOUBLE PRECISION NOT NULL DEFAULT 0.15`);
  await run(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "debtRatioTarget" DOUBLE PRECISION NOT NULL DEFAULT 0.30`);
  await run(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emergencyMonthsTarget" DOUBLE PRECISION NOT NULL DEFAULT 6.0`);

  // New TransactionType columns
  await run(`ALTER TABLE "TransactionType" ADD COLUMN IF NOT EXISTS "defaultDirection" TEXT`);
  await run(`ALTER TABLE "TransactionType" ADD COLUMN IF NOT EXISTS "isExpenseLike" BOOLEAN NOT NULL DEFAULT false`);
  await run(`ALTER TABLE "TransactionType" ADD COLUMN IF NOT EXISTS "cashflowBucket" TEXT`);
  // NEX-BUG-17: assetMultiplier/liabMultiplier (NEX-FEAT-11) were never added here — ran on
  // staging via a one-off `prisma db push` + backfill script, but production never got the
  // column at all, breaking every query that touches TransactionType (P2022).
  await run(`ALTER TABLE "TransactionType" ADD COLUMN IF NOT EXISTS "assetMultiplier" INTEGER`);
  await run(`ALTER TABLE "TransactionType" ADD COLUMN IF NOT EXISTS "liabMultiplier" INTEGER`);

  // New TransactionCategory column + index
  await run(`ALTER TABLE "TransactionCategory" ADD COLUMN IF NOT EXISTS "systemKey" TEXT`);
  await run(`CREATE INDEX IF NOT EXISTS "TransactionCategory_organizationId_systemKey_idx" ON "TransactionCategory"("organizationId", "systemKey")`);

  // Loan: direction + borrowerName (Lendings tab)
  await run(`ALTER TABLE "Loan" ADD COLUMN IF NOT EXISTS "direction" TEXT NOT NULL DEFAULT 'BORROW'`);
  await run(`ALTER TABLE "Loan" ADD COLUMN IF NOT EXISTS "borrowerName" TEXT`);

  // TransactionBehavior enum: add LEND_OUT + LEND_REPAY values
  await run(`ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS 'LEND_OUT'`);
  await run(`ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS 'LEND_REPAY'`);
  // NEX-BUG-19: LIABILITY_PAYMENT (NEX-FEAT-09) + BALANCE_ADJUSTMENT (NEX-FEAT-12) were pushed
  // to staging only via `prisma db push`, leaving production's TransactionBehavior enum without them.
  await run(`ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS 'LIABILITY_PAYMENT'`);
  await run(`ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS 'BALANCE_ADJUSTMENT'`);

  // New FeatureFlag table
  await run(`CREATE TABLE IF NOT EXISTS "FeatureFlag" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
    "updatedBy" TEXT,
    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("id")
  )`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS "FeatureFlag_name_key" ON "FeatureFlag"("name")`);
  await run(`CREATE INDEX IF NOT EXISTS "FeatureFlag_name_idx" ON "FeatureFlag"("name")`);

  // NEX-100: Active/Inactive support for Bank master data
  await run(`ALTER TABLE "Bank" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true`);

  console.log('[boot] Schema migrations applied');
};

const seedAccountTypes = async () => {
  const { prisma } = await import('./lib/prisma.js');
  const ACCOUNT_TYPES_VALUE = [
    { value: 'BANK',        label: 'ธนาคาร',         category: 'ASSET',     subCategory: 'NONE' },
    { value: 'CASHFLOW',    label: 'กระแสเงินสด',    category: 'ASSET',     subCategory: 'NONE' },
    { value: 'INTERNAL',    label: 'ภายใน',           category: 'ASSET',     subCategory: 'NONE' },
    { value: 'SAVING',      label: 'เงินออม',         category: 'ASSET',     subCategory: 'LIQUID' },
    { value: 'EMERGENCY',   label: 'เงินฉุกเฉิน',     category: 'ASSET',     subCategory: 'LIQUID' },
    { value: 'GOAL',        label: 'เป้าหมาย',        category: 'ASSET',     subCategory: 'LIQUID' },
    { value: 'GOAL_SAVING', label: 'เงินมีเป้าหมาย', category: 'ASSET',     subCategory: 'LIQUID' },
    { value: 'FAMILY',      label: 'ครอบครัว',        category: 'ASSET',     subCategory: 'LIQUID' },
    { value: 'STOCK',       label: 'หุ้น',             category: 'ASSET',     subCategory: 'INVESTMENT' },
    { value: 'GOLD',        label: 'ทอง',             category: 'ASSET',     subCategory: 'INVESTMENT' },
    { value: 'INVESTMENT',  label: 'การลงทุน',        category: 'ASSET',     subCategory: 'INVESTMENT' },
    { value: 'LIABILITY',   label: 'หนี้สิน',         category: 'LIABILITY', subCategory: 'NONE' },
  ];
  await prisma.systemConfig.upsert({
    where: { key: 'ACCOUNT_TYPES' },
    update: { value: ACCOUNT_TYPES_VALUE as any, category: 'DROPDOWNS', updatedBy: 'SERVER_BOOT' },
    create: { key: 'ACCOUNT_TYPES', value: ACCOUNT_TYPES_VALUE as any, category: 'DROPDOWNS', updatedBy: 'SERVER_BOOT' },
  });
  console.log('[boot] ACCOUNT_TYPES seeded');
};

const start = async () => {
  const server = await buildServer();
  const port = config.port;
  try {
    await server.listen({ port, host: '0.0.0.0' });
    console.log(`Server listening on port ${port}`);
    await runSchemaMigrations();
    await seedAccountTypes();

    // Start Discord Bot ONLY in local and ONLY if this is the bot service
    // (We will handle this in apps/bot/src/server.ts instead)
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

if (process.env.NODE_ENV !== 'test') {
  start();
}
