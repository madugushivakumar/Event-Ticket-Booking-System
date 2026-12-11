import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validateRequest } from '../../middleware/validate.js';
import { loginSchema, registerSchema } from './auth.schema.js';
import type { AuthController } from './auth.controller.js';

export function createAuthRouter(controller: AuthController, enableRateLimit = true): Router {
  const router = Router();

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => !enableRateLimit,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication attempts, please try again later',
      },
    },
  });

  router.post('/register', authLimiter, validateRequest({ body: registerSchema }), controller.register);
  router.post('/login', authLimiter, validateRequest({ body: loginSchema }), controller.login);

  return router;
}
