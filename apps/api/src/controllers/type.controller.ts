import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../lib/prisma';
import { z } from 'zod';
import { adjustAccountBalance } from './transaction.controller.js';
import { resolveReassignDirection } from '../constants/transactionConfig.js';

const typeSchema = z.object({
  name: z.string().min(1),
  behavior: z.string(), // Relaxed from nativeEnum to allow new enum values without re-generate
  isActive: z.boolean().default(true),
});

const reassignTypeSchema = z.object({
  targetTypeId: z.string().uuid(),
});

export const listTypesHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const types = await prisma.transactionType.findMany({
      where: { organizationId: user.organizationId },
      include: { _count: { select: { categories: true, transactions: true } } },
      orderBy: { name: 'asc' },
    });
    return reply.send({ types });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const createTypeHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const body = typeSchema.parse(request.body);

    const exists = await prisma.transactionType.findUnique({
      where: { organizationId_name: { organizationId: user.organizationId, name: body.name } }
    });
    if (exists) return reply.status(400).send({ error: 'Type already exists' });

    const newType = await prisma.transactionType.create({ 
      data: { 
        ...body, 
        behavior: body.behavior as any,
        organizationId: user.organizationId 
      },
      include: { _count: { select: { categories: true, transactions: true } } },
    });
    return reply.status(201).send({ message: 'Type created', type: newType });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const updateTypeHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const { id } = request.params as { id: string };
    const body = typeSchema.parse(request.body);
    
    const existing = await prisma.transactionType.findUnique({ where: { id } });
    if (!existing || existing.organizationId !== user.organizationId) {
      return reply.status(404).send({ error: 'Type not found or unauthorized' });
    }

    const updated = await prisma.transactionType.update({
      where: { id },
      data: {
        ...body,
        behavior: body.behavior as any
      },
      include: { _count: { select: { categories: true, transactions: true } } },
    });
    return reply.send({ message: 'Type updated', type: updated });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const deleteTypeHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const { id } = request.params as { id: string };
    
    const existing = await prisma.transactionType.findUnique({ where: { id } });
    if (!existing || existing.organizationId !== user.organizationId) {
      return reply.status(404).send({ error: 'Type not found or unauthorized' });
    }

    // Check if any categories use this type
    const used = await prisma.transactionCategory.findFirst({ where: { typeId: id } });
    if (used) return reply.status(400).send({ error: 'Cannot delete type that is in use by categories' });

    await prisma.transactionType.delete({ where: { id } });
    return reply.send({ message: 'Type deleted' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Delete failed' });
  }
};

export const reassignTypeHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const { id } = request.params as { id: string };
    const { targetTypeId } = reassignTypeSchema.parse(request.body);

    if (id === targetTypeId) {
      return reply.status(400).send({ error: 'Source and target types must be different' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const [source, target] = await Promise.all([
        tx.transactionType.findUnique({ where: { id } }),
        tx.transactionType.findUnique({ where: { id: targetTypeId } }),
      ]);

      if (!source || source.organizationId !== user.organizationId) {
        return { errorStatus: 404 as const, error: 'Source type not found or unauthorized' };
      }
      if (!target || target.organizationId !== user.organizationId) {
        return { errorStatus: 404 as const, error: 'Target type not found or unauthorized' };
      }

      const [sourceTransactions, sourceCategories, targetCategories] = await Promise.all([
        tx.transaction.findMany({ where: { typeId: id, organizationId: user.organizationId } }),
        tx.transactionCategory.findMany({ where: { typeId: id, organizationId: user.organizationId } }),
        tx.transactionCategory.findMany({ where: { typeId: targetTypeId, organizationId: user.organizationId } }),
      ]);

      // 1. Rebalance accounts & update transaction directions if behavior/direction changed
      for (const t of sourceTransactions) {
        const newDirection = resolveReassignDirection(t, source, target);
        await adjustAccountBalance(t.accountId, t.amount, t.typeId, t.direction, true, tx);
        await adjustAccountBalance(t.accountId, t.amount, targetTypeId, newDirection, false, tx);

        if (newDirection !== t.direction) {
          await tx.transaction.update({
            where: { id: t.id },
            data: { typeId: targetTypeId, direction: newDirection },
          });
        }
      }

      if (sourceTransactions.length > 0) {
        await tx.transaction.updateMany({
          where: { typeId: id, organizationId: user.organizationId },
          data: { typeId: targetTypeId },
        });
      }

      // 2. Move categories while safely avoiding @@unique([organizationId, name, typeId]) collisions
      const targetCatByName = new Map(targetCategories.map(c => [c.name, c]));
      let movedCategories = 0;
      let mergedCategories = 0;

      for (const srcCat of sourceCategories) {
        const existingTargetCat = targetCatByName.get(srcCat.name);
        if (existingTargetCat) {
          await tx.transaction.updateMany({
            where: { categoryId: srcCat.id, organizationId: user.organizationId },
            data: { categoryId: existingTargetCat.id, typeId: targetTypeId },
          });
          if (!srcCat.systemKey) {
            await tx.transactionCategory.delete({ where: { id: srcCat.id } });
            mergedCategories++;
          } else {
            const renamed = `${srcCat.name} (${source.name})`;
            await tx.transactionCategory.update({
              where: { id: srcCat.id },
              data: { name: renamed, typeId: targetTypeId },
            });
            movedCategories++;
          }
        } else {
          await tx.transactionCategory.update({
            where: { id: srcCat.id },
            data: { typeId: targetTypeId },
          });
          targetCatByName.set(srcCat.name, { ...srcCat, typeId: targetTypeId });
          movedCategories++;
        }
      }

      return {
        movedCategories,
        mergedCategories,
        movedTransactions: sourceTransactions.length,
        sourceTypeId: id,
        targetTypeId,
      };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return reply.status(result.errorStatus).send({ error: result.error });
    }

    return reply.send({ message: 'Type items reassigned', ...result });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};
