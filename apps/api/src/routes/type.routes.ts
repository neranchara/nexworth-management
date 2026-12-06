import { FastifyInstance } from 'fastify';
import { 
  listTypesHandler, 
  createTypeHandler, 
  updateTypeHandler, 
  deleteTypeHandler,
  reassignTypeHandler
} from '../controllers/type.controller.js';

export default async function typeRoutes(server: FastifyInstance) {
  server.addHook('preHandler', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.send(err);
    }
  });

  server.get('/types', listTypesHandler);
  server.post('/types', createTypeHandler);
  server.put('/types/:id', updateTypeHandler);
  server.delete('/types/:id', deleteTypeHandler);
  server.post('/types/:id/reassign', reassignTypeHandler);
}
