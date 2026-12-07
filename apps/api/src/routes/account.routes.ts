import { FastifyInstance } from 'fastify';
import {
  listAccountsHandler,
  createAccountHandler,
  updateAccountHandler,
  deleteAccountHandler,
  reassignAccountHandler
} from '../controllers/account.controller.js';
import {
  scanReconciliationHandler,
  repairReconciliationHandler,
} from '../controllers/reconciliation.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/rbac.middleware.js';

export default async function accountRoutes(server: FastifyInstance) {
  // All routes require authentication
  server.addHook('preHandler', authenticate);

  server.get('/accounts', listAccountsHandler);
  server.get('/accounts/reconcile', { preHandler: [requireRole(['Admin', 'Owner'])] }, scanReconciliationHandler);
  server.post('/accounts/reconcile', { preHandler: [requireRole(['Admin', 'Owner'])] }, repairReconciliationHandler);
  server.post('/accounts', createAccountHandler);
  server.put<{ Params: { id: string } }>('/accounts/:id', updateAccountHandler);
  server.delete<{ Params: { id: string } }>('/accounts/:id', deleteAccountHandler);
  server.post<{ Params: { id: string } }>('/accounts/:id/reassign', reassignAccountHandler);
}
