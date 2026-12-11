import { describe, it, expect, vi, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import type { Request, Response, NextFunction } from 'express';
import { loadEnv } from '../../src/config/env.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { authenticate } from '../../src/middleware/auth.js';
import { BadRequestError, UnauthorizedError } from '../../src/common/errors.js';

describe('Environment Configuration Loader', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('loads valid environment variables', () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/db';
    process.env.JWT_SECRET = 'a-very-secure-secret-key-at-least-32-chars';
    const env = loadEnv();
    expect(env.PORT).toBe(4000);
    expect(env.JWT_SECRET).toBe('a-very-secure-secret-key-at-least-32-chars');
  });

  it('throws on missing or short JWT_SECRET', () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/db';
    process.env.JWT_SECRET = 'short';
    expect(() => loadEnv()).toThrow(/Invalid environment configuration/i);
  });
});

describe('Central Error Handler', () => {
  function createMockRes() {
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    return res as unknown as Response & {
      status: ReturnType<typeof vi.fn>;
      json: ReturnType<typeof vi.fn>;
    };
  }

  const req = { path: '/api/test', method: 'POST' } as Request;
  const next = vi.fn() as unknown as NextFunction;

  it('handles AppError with statusCode and code', () => {
    const res = createMockRes();
    errorHandler(new BadRequestError('Invalid payload', 'BAD_INPUT', { field: 'x' }), req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: { code: 'BAD_INPUT', message: 'Invalid payload', details: { field: 'x' } },
    });
  });

  it('handles ZodError with 400 VALIDATION_ERROR', () => {
    const res = createMockRes();
    const parsed = z.object({ count: z.number() }).safeParse({ count: 'abc' });
    if (!parsed.success) {
      errorHandler(parsed.error, req, res, next);
    }
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
      })
    );
  });

  it('maps Prisma P2002 to 409 CONFLICT and P2025 to 404 NOT_FOUND', () => {
    const res1 = createMockRes();
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '6.0.0',
    });
    errorHandler(p2002, req, res1, next);
    expect(res1.status).toHaveBeenCalledWith(409);

    const res2 = createMockRes();
    const p2025 = new Prisma.PrismaClientKnownRequestError('Not found', {
      code: 'P2025',
      clientVersion: '6.0.0',
    });
    errorHandler(p2025, req, res2, next);
    expect(res2.status).toHaveBeenCalledWith(404);
  });

  it('handles unexpected errors with 500 without leaking stack traces', () => {
    const res = createMockRes();
    errorHandler(new Error('Database password secret leaked'), req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
      },
    });
  });
});

describe('JWT Edge Cases in authenticate middleware', () => {
  const secret = 'test-secret-at-least-32-characters-long';

  it('rejects empty Bearer token, wrong signing secret, and invalid role claim', () => {
    const mw = authenticate(secret);
    const res = {} as Response;

    const nextEmpty = vi.fn() as unknown as NextFunction;
    mw({ headers: { authorization: 'Bearer   ' } } as Request, res, nextEmpty);
    expect(nextEmpty).toHaveBeenCalledWith(expect.any(UnauthorizedError));

    const wrongSecretToken = jwt.sign({ sub: 'u1', role: 'USER' }, 'different-secret-key-at-least-32-chars');
    const nextWrong = vi.fn() as unknown as NextFunction;
    mw({ headers: { authorization: `Bearer ${wrongSecretToken}` } } as Request, res, nextWrong);
    expect(nextWrong).toHaveBeenCalledWith(expect.any(UnauthorizedError));

    const invalidRoleToken = jwt.sign({ sub: 'u1', role: 'SUPERADMIN' }, secret);
    const nextInvalidRole = vi.fn() as unknown as NextFunction;
    mw({ headers: { authorization: `Bearer ${invalidRoleToken}` } } as Request, res, nextInvalidRole);
    expect(nextInvalidRole).toHaveBeenCalledWith(expect.any(UnauthorizedError));
  });
});
