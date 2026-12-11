import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { PrismaClient } from '@prisma/client';
import { logger } from './config/logger.js';
import { openApiSpec } from './config/openapi.js';
import { systemClock, type Clock } from './common/clock.js';
import { authenticate } from './middleware/auth.js';
import { validateRequest } from './middleware/validate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { PrismaAuthRepository } from './modules/auth/auth.repository.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { PrismaEventsRepository } from './modules/events/events.repository.js';
import { EventsService } from './modules/events/events.service.js';
import { EventsController } from './modules/events/events.controller.js';
import { createEventsRouter } from './modules/events/events.routes.js';
import { eventIdParamsSchema } from './modules/events/events.schema.js';
import { PrismaBookingsRepository } from './modules/bookings/bookings.repository.js';
import { BookingsService } from './modules/bookings/bookings.service.js';
import { BookingsController } from './modules/bookings/bookings.controller.js';
import { createBookingsRouter } from './modules/bookings/bookings.routes.js';
import { bookTicketsSchema } from './modules/bookings/bookings.schema.js';

export interface AppDependencies {
  prisma: PrismaClient;
  jwtSecret: string;
  jwtExpiresIn?: string;
  bcryptRounds?: number;
  corsOrigin?: string;
  clock?: Clock;
  enableRateLimit?: boolean;
}

export function createApp(deps: AppDependencies) {
  const app = express();
  const clock = deps.clock ?? systemClock;
  void clock;

  app.use(helmet());
  app.use(
    cors({
      origin: deps.corsOrigin ?? 'http://localhost:5173',
      credentials: false,
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: process.env.NODE_ENV !== 'test',
    })
  );

  app.get('/api/health', async (_req, res) => {
    try {
      await deps.prisma.$queryRaw`SELECT 1`;
      res.status(200).json({
        success: true,
        data: { status: 'ok', database: 'connected' },
      });
    } catch {
      res.status(503).json({
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Database connection failed' },
      });
    }
  });

  const authRepo = new PrismaAuthRepository(deps.prisma);
  const authService = new AuthService(authRepo, {
    jwtSecret: deps.jwtSecret,
    jwtExpiresIn: deps.jwtExpiresIn ?? '1d',
    bcryptRounds: deps.bcryptRounds ?? 10,
  });
  const authController = new AuthController(authService);
  app.use('/api/auth', createAuthRouter(authController, deps.enableRateLimit ?? true));

  const eventsRepo = new PrismaEventsRepository(deps.prisma);
  const eventsService = new EventsService(eventsRepo, clock);
  const eventsController = new EventsController(eventsService);
  app.use('/api/events', createEventsRouter(eventsController, deps.jwtSecret));

  const bookingsRepo = new PrismaBookingsRepository(deps.prisma);
  const bookingsService = new BookingsService(bookingsRepo, clock);
  const bookingsController = new BookingsController(bookingsService);

  app.post(
    '/api/events/:id/book',
    authenticate(deps.jwtSecret),
    validateRequest({ params: eventIdParamsSchema, body: bookTicketsSchema }),
    bookingsController.book
  );
  app.use('/api/bookings', createBookingsRouter(bookingsController, deps.jwtSecret));

  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
    });
  });

  app.use(errorHandler);

  return app;
}
