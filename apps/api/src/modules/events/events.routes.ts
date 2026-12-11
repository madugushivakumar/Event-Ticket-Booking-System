import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  addSeatsSchema,
  createEventSchema,
  eventIdParamsSchema,
  paginationQuerySchema,
  searchEventsQuerySchema,
  updateEventSchema,
} from './events.schema.js';
import type { EventsController } from './events.controller.js';

export function createEventsRouter(controller: EventsController, jwtSecret: string): Router {
  const router = Router();
  const requireAuth = authenticate(jwtSecret);
  const requireAdmin = requireRole('ADMIN');

  router.get('/', validateRequest({ query: paginationQuerySchema }), controller.list);
  router.get('/search', validateRequest({ query: searchEventsQuerySchema }), controller.search);

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateRequest({ body: createEventSchema }),
    controller.create
  );

  router.put(
    '/:id',
    requireAuth,
    requireAdmin,
    validateRequest({ params: eventIdParamsSchema, body: updateEventSchema }),
    controller.update
  );

  router.delete(
    '/:id',
    requireAuth,
    requireAdmin,
    validateRequest({ params: eventIdParamsSchema }),
    controller.remove
  );

  router.post(
    '/:id/add-seats',
    requireAuth,
    requireAdmin,
    validateRequest({ params: eventIdParamsSchema, body: addSeatsSchema }),
    controller.addSeats
  );

  return router;
}
