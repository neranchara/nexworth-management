import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  scanOrganizationIntegrity,
  repairOrganizationIntegrity,
} from '../services/reconciliation.service.js';

const querySchema = z.object({
  accountId: z.string().uuid().optional(),
  accountType: z.string().min(1).optional(),
});

const repairSchema = z.object({
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters'),
  repairBalances: z.boolean().optional().default(true),
  sanitizeDates: z.boolean().optional().default(true),
  accountIds: z.array(z.string().uuid()).optional(),
  transactionIds: z.array(z.string().uuid()).optional(),
});

/**
 * GET /api/v1/accounts/reconcile
 * Read-only dry-run scan of all accounts (Assets + Liabilities) and anomaly dates in the caller's org.
 */
export const scanReconciliationHandler = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  try {
    const user = request.user as { sub?: string; organizationId?: string | null };
    if (!user?.organizationId) {
      return reply.status(400).send({ error: 'User does not belong to an organization' });
    }

    const query = querySchema.parse(request.query || {});
    const report = await scanOrganizationIntegrity(user.organizationId, query);
    return reply.status(200).send(report);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: error.format() });
    }
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

/**
 * POST /api/v1/accounts/reconcile
 * Atomic balance reconciliation & anomaly-date sanitizer repair with mandatory reason & AuditLog.
 */
export const repairReconciliationHandler = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  try {
    const user = request.user as { sub?: string; id?: string; organizationId?: string | null };
    if (!user?.organizationId) {
      return reply.status(400).send({ error: 'User does not belong to an organization' });
    }

    const body = repairSchema.parse(request.body);
    const performedBy = user.sub || user.id || 'SYSTEM';

    const result = await repairOrganizationIntegrity(user.organizationId, performedBy, body);
    return reply.status(200).send({
      message: 'Balance reconciliation and data sanitization completed',
      ...result,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: error.format() });
    }
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};
