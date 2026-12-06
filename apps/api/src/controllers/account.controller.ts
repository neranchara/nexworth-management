import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../lib/prisma';
import { z } from 'zod';
import { adjustAccountBalance } from './transaction.controller.js';

const accountSchema = z.object({
  name: z.string().min(1, 'Account name is required'),
  accountNumber: z.string().optional().nullable(),
  type: z.string(),
  bankId: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
  isPersonal: z.boolean().default(true),
  actualDate: z.string().datetime().optional().nullable(),
  tag: z.string().optional().nullable(),
  targetAmount: z.number().optional().nullable(),
});

const reassignAccountSchema = z.object({
  targetAccountId: z.string().uuid(),
});

export const listAccountsHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, role: string, organizationId: string };
    
    // Strict isolation by organizationId
    const whereClause = { organizationId: user.organizationId };

    const accounts = await prisma.account.findMany({
      where: whereClause,
      include: {
        bank: true,
        user: { select: { firstName: true, lastName: true, email: true } },
        _count: { select: { transactions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return reply.send({ accounts });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const createAccountHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const body = accountSchema.parse(request.body);
    const user = request.user as { sub: string, organizationId: string };
    
    // Relaxed bankId requirement
    /*
    if (body.type === 'BANK' && !body.bankId) {
      return reply.status(400).send({ error: 'Bank ID is required for BANK accounts' });
    }
    if (body.type !== 'BANK') {
      body.bankId = null;
    }
    */

    const newAccount = await prisma.account.create({
      data: {
        userId: user.sub,
        organizationId: user.organizationId,
        name: body.name,
        accountNumber: body.accountNumber || "",
        type: body.type,
        bankId: body.bankId,
        isActive: body.isActive,
        isPersonal: body.isPersonal,
        actualDate: body.actualDate ? new Date(body.actualDate) : null,
        tag: body.tag,
        targetAmount: body.targetAmount,
      },
      include: { bank: true, _count: { select: { transactions: true } } }
    });

    return reply.status(201).send({ message: 'Account created', account: newAccount });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const updateAccountHandler = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
  try {
    const id = request.params.id;
    const body = accountSchema.parse(request.body);
    const user = request.user as { sub: string, role: string, organizationId: string };
    
    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) return reply.status(404).send({ error: 'Account not found' });

    // Check organization isolation
    if (existing.organizationId !== user.organizationId) {
      return reply.status(403).send({ error: 'Forbidden: Access to other organization denied' });
    }

    /*
    if (body.type === 'BANK' && !body.bankId) {
      return reply.status(400).send({ error: 'Bank ID is required for BANK accounts' });
    }
    if (body.type !== 'BANK') {
      body.bankId = null;
    }
    */

    const updatedAccount = await prisma.account.update({
      where: { id },
      data: {
        name: body.name,
        accountNumber: body.accountNumber || "",
        type: body.type,
        bankId: body.bankId,
        isActive: body.isActive,
        isPersonal: body.isPersonal,
        actualDate: body.actualDate ? new Date(body.actualDate) : null,
        tag: body.tag,
        targetAmount: body.targetAmount,
      },
      include: { bank: true, _count: { select: { transactions: true } } }
    });

    return reply.send({ message: 'Account updated', account: updatedAccount });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const deleteAccountHandler = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
  try {
    const id = request.params.id;
    const user = request.user as { sub: string, role: string, organizationId: string };

    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) return reply.status(404).send({ error: 'Account not found' });

    // Check organization isolation
    if (existing.organizationId !== user.organizationId) {
      return reply.status(403).send({ error: 'Forbidden: Access to other organization denied' });
    }

    await prisma.account.delete({ where: { id } });
    return reply.send({ message: 'Account deleted' });
  } catch (error) {
    request.log.error({ id: request.params.id, error }, 'Delete Account Error');
    return reply.status(500).send({ 
      error: 'Internal Server Error',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
};

export const reassignAccountHandler = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
  try {
    const id = request.params.id;
    const { targetAccountId } = reassignAccountSchema.parse(request.body);
    const user = request.user as { sub: string, role: string, organizationId: string };

    if (id === targetAccountId) {
      return reply.status(400).send({ error: 'Source and target accounts must be different' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const [sourceAcc, targetAcc] = await Promise.all([
        tx.account.findUnique({ where: { id } }),
        tx.account.findUnique({ where: { id: targetAccountId } }),
      ]);

      if (!sourceAcc) return { errorStatus: 404 as const, error: 'Source account not found' };
      if (!targetAcc) return { errorStatus: 404 as const, error: 'Target account not found' };
      if (sourceAcc.organizationId !== user.organizationId || targetAcc.organizationId !== user.organizationId) {
        return { errorStatus: 403 as const, error: 'Forbidden: Access to other organization denied' };
      }

      // Guard: prevent self-transfer loop when a transfer links sourceAcc <-> targetAcc directly
      const selfLoopCount = await tx.transaction.count({
        where: {
          accountId: id,
          organizationId: user.organizationId,
          OR: [
            { linkedTransaction: { accountId: targetAccountId } },
            { linkedFrom: { some: { accountId: targetAccountId } } },
          ],
        },
      });
      if (selfLoopCount > 0) {
        return {
          errorStatus: 400 as const,
          error: `Cannot reassign: ${selfLoopCount} transfer transaction(s) link directly between these two accounts. Edit or delete those transfers first.`,
        };
      }

      const sourceTxs = await tx.transaction.findMany({
        where: { accountId: id, organizationId: user.organizationId },
      });

      for (const t of sourceTxs) {
        await adjustAccountBalance(sourceAcc.id, t.amount, t.typeId, t.direction, true, tx);
        await adjustAccountBalance(targetAcc.id, t.amount, t.typeId, t.direction, false, tx);
      }

      const targetIsLiability = targetAcc.type === 'LIABILITY';
      const targetRecord = targetIsLiability
        ? await tx.liability.findUnique({ where: { accountId: targetAccountId } })
        : await tx.asset.findUnique({ where: { accountId: targetAccountId } });

      const assetId = targetIsLiability ? null : (targetRecord?.id ?? null);
      const liabilityId = targetIsLiability ? (targetRecord?.id ?? null) : null;

      if (sourceTxs.length > 0) {
        await tx.transaction.updateMany({
          where: { accountId: id, organizationId: user.organizationId },
          data: { accountId: targetAccountId, assetId, liabilityId },
        });
      }

      const [loanResult, recordResult] = await Promise.all([
        tx.loan.updateMany({
          where: { accountId: id, organizationId: user.organizationId },
          data: { accountId: targetAccountId, assetId, liabilityId },
        }),
        tx.financialRecord.updateMany({
          where: { accountId: id, organizationId: user.organizationId },
          data: { accountId: targetAccountId },
        }),
      ]);

      return {
        movedTransactions: sourceTxs.length,
        movedLoans: loanResult.count,
        movedFinancialRecords: recordResult.count,
        sourceAccountId: id,
        targetAccountId,
      };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return reply.status(result.errorStatus).send({ error: result.error });
    }

    return reply.send({ message: 'Account transactions reassigned', ...result });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error({ id: request.params.id, error }, 'Reassign Account Error');
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};
