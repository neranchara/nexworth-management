import { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../lib/prisma';
import { z } from 'zod';
import { adjustAccountBalance } from './transaction.controller.js';
import { resolveReassignDirection } from '../constants/transactionConfig.js';

const categorySchema = z.object({
  name: z.string().min(1),
  typeId: z.string().uuid(),
  isActive: z.boolean().default(true),
});

const reassignCategorySchema = z.object({
  targetCategoryId: z.string().uuid(),
});

export const listCategoriesHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const categories = await prisma.transactionCategory.findMany({
      where: { organizationId: user.organizationId },
      include: {
        type: true,
        _count: { select: { transactions: true } },
      },
      orderBy: { name: 'asc' },
    });

    // ISP Policy: Explicitly enforce UTF-8 for Thai language support
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .send({ categories });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const createCategoryHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const body = categorySchema.parse(request.body);
    const exists = await prisma.transactionCategory.findUnique({
      where: { organizationId_name_typeId: { organizationId: user.organizationId, name: body.name, typeId: body.typeId } }
    });
    if (exists) return reply.status(400).send({ error: 'Category already exists for this type' });

    const newCategory = await prisma.transactionCategory.create({ 
      data: { ...body, organizationId: user.organizationId },
      include: { type: true, _count: { select: { transactions: true } } }
    });
    return reply.status(201).send({ message: 'Category created', category: newCategory });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const updateCategoryHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const { id } = request.params as { id: string };
    const body = categorySchema.parse(request.body);
    
    const existing = await prisma.transactionCategory.findUnique({ where: { id } });
    if (!existing || existing.organizationId !== user.organizationId) {
      return reply.status(404).send({ error: 'Category not found or unauthorized' });
    }

    const updated = await prisma.transactionCategory.update({
      where: { id },
      data: body,
      include: { type: true, _count: { select: { transactions: true } } },
    });
    return reply.send({ message: 'Category updated', category: updated });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const deleteCategoryHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const { id } = request.params as { id: string };
    
    const existing = await prisma.transactionCategory.findUnique({ where: { id } });
    if (!existing || existing.organizationId !== user.organizationId) {
      return reply.status(404).send({ error: 'Category not found or unauthorized' });
    }

    await prisma.transactionCategory.delete({ where: { id } });
    return reply.send({ message: 'Category deleted' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Delete failed' });
  }
};

export const reassignCategoryHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = request.user as { sub: string, organizationId: string };
    const { id } = request.params as { id: string };
    const { targetCategoryId } = reassignCategorySchema.parse(request.body);

    if (id === targetCategoryId) {
      return reply.status(400).send({ error: 'Source and target categories must be different' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const [source, target] = await Promise.all([
        tx.transactionCategory.findUnique({ where: { id }, include: { type: true } }),
        tx.transactionCategory.findUnique({ where: { id: targetCategoryId }, include: { type: true } }),
      ]);

      if (!source || source.organizationId !== user.organizationId) {
        return { errorStatus: 404 as const, error: 'Source category not found or unauthorized' };
      }
      if (!target || target.organizationId !== user.organizationId) {
        return { errorStatus: 404 as const, error: 'Target category not found or unauthorized' };
      }

      const txs = await tx.transaction.findMany({
        where: { categoryId: id, organizationId: user.organizationId },
      });

      const typeChanged = source.typeId !== target.typeId;

      if (typeChanged && txs.length > 0) {
        for (const t of txs) {
          const newDirection = resolveReassignDirection(t, source.type, target.type);
          await adjustAccountBalance(t.accountId, t.amount, t.typeId, t.direction, true, tx);
          await adjustAccountBalance(t.accountId, t.amount, target.typeId, newDirection, false, tx);

          if (newDirection !== t.direction) {
            await tx.transaction.update({
              where: { id: t.id },
              data: { categoryId: targetCategoryId, typeId: target.typeId, direction: newDirection },
            });
          }
        }
      }

      if (txs.length > 0) {
        await tx.transaction.updateMany({
          where: { categoryId: id, organizationId: user.organizationId },
          data: { categoryId: targetCategoryId, typeId: target.typeId },
        });
      }

      return {
        movedCount: txs.length,
        sourceCategoryId: id,
        targetCategoryId,
      };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return reply.status(result.errorStatus).send({ error: result.error });
    }

    return reply.send({ message: 'Category transactions reassigned', ...result });
  } catch (error) {
    if (error instanceof z.ZodError) return reply.status(400).send({ error: error.format() });
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};
