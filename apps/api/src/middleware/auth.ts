import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@etbs/shared';
import { ForbiddenError, UnauthorizedError } from '../common/errors.js';

const VALID_ROLES: ReadonlySet<string> = new Set<UserRole>(['USER', 'ADMIN']);

export function authenticate(jwtSecret: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(new UnauthorizedError('Missing or malformed authorization token'));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Missing authorization token'));
      return;
    }

    try {
      const payload = jwt.verify(token, jwtSecret) as jwt.JwtPayload;
      if (!payload.sub || typeof payload.role !== 'string' || !VALID_ROLES.has(payload.role)) {
        next(new UnauthorizedError('Invalid token claims'));
        return;
      }

      req.user = {
        id: payload.sub,
        role: payload.role as UserRole,
        email: typeof payload.email === 'string' ? payload.email : '',
      };
      next();
    } catch {
      next(new UnauthorizedError('Invalid or expired authorization token'));
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!VALID_ROLES.has(req.user.role) || !allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError('You do not have permission to perform this action'));
      return;
    }

    next();
  };
}
