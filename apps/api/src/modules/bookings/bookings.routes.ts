import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { bookingIdParamsSchema, bookingsPaginationSchema } from './bookings.schema.js';
import type { BookingsController } from './bookings.controller.js';

export function createBookingsRouter(controller: BookingsController, jwtSecret: string): Router {
  const router = Router();
  const requireAuth = authenticate(jwtSecret);

  router.get(
    '/me',
    requireAuth,
    validateRequest({ query: bookingsPaginationSchema }),
    controller.myBookings
  );

  router.post(
    '/:id/cancel',
    requireAuth,
    validateRequest({ params: bookingIdParamsSchema }),
    controller.cancel
  );

  return router;
}
