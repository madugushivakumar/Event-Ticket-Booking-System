import { describe, it, expect, vi, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { registerSchema, loginSchema } from '../../src/modules/auth/auth.schema.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { authenticate, requireRole } from '../../src/middleware/auth.js';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../src/common/errors.js';
import type { Request, Response, NextFunction } from 'express';

describe('Auth Validation Schemas', () => {
  it('normalizes email and accepts valid registration input', () => {
    const result = registerSchema.safeParse({
      name: '  Alice Johnson  ',
      email: '  Alice.Johnson@Example.COM ',
      password: 'Password123',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Alice Johnson');
      expect(result.data.email).toBe('alice.johnson@example.com');
    }
  });

  it('rejects invalid email formats', () => {
    const result = registerSchema.safeParse({
      name: 'Alice',
      email: 'not-an-email',
      password: 'Password123',
    });
    expect(result.success).toBe(false);
  });

  it('enforces password policy (min 8 chars, upper, lower, digit)', () => {
    expect(
      registerSchema.safeParse({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'short',
      }).success
    ).toBe(false);

    expect(
      registerSchema.safeParse({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'alllowercase1',
      }).success
    ).toBe(false);

    expect(
      registerSchema.safeParse({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'NoDigitsHere',
      }).success
    ).toBe(false);
  });

  it('strips/ignores role field from registration payload to prevent privilege escalation', () => {
    const result = registerSchema.safeParse({
      name: 'Mallory',
      email: 'mallory@example.com',
      password: 'Password123',
      role: 'ADMIN',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect('role' in result.data).toBe(false);
    }
  });

  it('validates and normalizes login input', () => {
    const result = loginSchema.safeParse({
      email: ' USER@Example.com ',
      password: 'Password123',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('user@example.com');
    }
  });
});

describe('AuthService', () => {
  const mockRepo = {
    findByEmail: vi.fn(),
    createUser: vi.fn(),
    findById: vi.fn(),
  };

  const authService = new AuthService(mockRepo, {
    jwtSecret: 'test-secret-at-least-32-characters-long',
    jwtExpiresIn: '1h',
    bcryptRounds: 4,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers a new user with USER role and hashed password (never returning hash)', async () => {
    mockRepo.findByEmail.mockResolvedValue(null);
    mockRepo.createUser.mockImplementation(async (data) => ({
      id: 'user-1',
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    }));

    const res = await authService.register({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123',
    });

    expect(mockRepo.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Alice',
        email: 'alice@example.com',
        role: 'USER',
      })
    );
    const createdArg = mockRepo.createUser.mock.calls[0][0];
    expect(createdArg.passwordHash).not.toBe('Password123');
    expect(createdArg.passwordHash.startsWith('$2')).toBe(true);
    expect(res.user).toEqual({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      role: 'USER',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });
    expect('passwordHash' in res.user).toBe(false);
  });

  it('rejects duplicate email registration with ConflictError', async () => {
    mockRepo.findByEmail.mockResolvedValue({ id: 'existing-1', email: 'alice@example.com' });

    await expect(
      authService.register({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123',
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('logs in valid user and issues signed JWT with sub and role', async () => {
    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.hash('Password123', 4);
    mockRepo.findByEmail.mockResolvedValue({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash,
      role: 'USER',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await authService.login({
      email: 'alice@example.com',
      password: 'Password123',
    });

    expect(result.token).toBeTruthy();
    const decoded = jwt.verify(result.token, 'test-secret-at-least-32-characters-long') as jwt.JwtPayload;
    expect(decoded.sub).toBe('user-1');
    expect(decoded.role).toBe('USER');
    expect('passwordHash' in result.user).toBe(false);
  });

  it('rejects non-existent email and wrong password with identical generic UnauthorizedError', async () => {
    mockRepo.findByEmail.mockResolvedValue(null);
    let err1: unknown;
    try {
      await authService.login({ email: 'nobody@example.com', password: 'Password123' });
    } catch (e) {
      err1 = e;
    }

    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.hash('CorrectPass1', 4);
    mockRepo.findByEmail.mockResolvedValue({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash,
      role: 'USER',
    });
    let err2: unknown;
    try {
      await authService.login({ email: 'alice@example.com', password: 'WrongPassword1' });
    } catch (e) {
      err2 = e;
    }

    expect(err1).toBeInstanceOf(UnauthorizedError);
    expect(err2).toBeInstanceOf(UnauthorizedError);
    expect((err1 as UnauthorizedError).message).toBe((err2 as UnauthorizedError).message);
  });
});

describe('Auth & Role Middleware', () => {
  const secret = 'test-secret-at-least-32-characters-long';

  function createMockRes() {
    return {} as Response;
  }

  it('rejects missing Authorization header', () => {
    const mw = authenticate(secret);
    const req = { headers: {} } as Request;
    const next = vi.fn() as unknown as NextFunction;
    mw(req, createMockRes(), next);
    expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
  });

  it('rejects malformed or expired JWT tokens', () => {
    const mw = authenticate(secret);
    const next1 = vi.fn() as unknown as NextFunction;
    mw({ headers: { authorization: 'Basic abc' } } as Request, createMockRes(), next1);
    expect(next1).toHaveBeenCalledWith(expect.any(UnauthorizedError));

    const expiredToken = jwt.sign({ sub: 'u1', role: 'USER' }, secret, { expiresIn: -10 });
    const next2 = vi.fn() as unknown as NextFunction;
    mw({ headers: { authorization: `Bearer ${expiredToken}` } } as Request, createMockRes(), next2);
    expect(next2).toHaveBeenCalledWith(expect.any(UnauthorizedError));
  });

  it('attaches user to req on valid JWT', () => {
    const mw = authenticate(secret);
    const token = jwt.sign({ sub: 'u1', role: 'ADMIN', email: 'a@b.com' }, secret, { expiresIn: '1h' });
    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    const next = vi.fn() as unknown as NextFunction;
    mw(req, createMockRes(), next);
    expect(next).toHaveBeenCalledWith();
    expect(req.user).toEqual({ id: 'u1', role: 'ADMIN', email: 'a@b.com' });
  });

  it('enforces role authorization separately from authentication', () => {
    const adminOnly = requireRole('ADMIN');
    const nextUnauth = vi.fn() as unknown as NextFunction;
    adminOnly({} as Request, createMockRes(), nextUnauth);
    expect(nextUnauth).toHaveBeenCalledWith(expect.any(UnauthorizedError));

    const nextUser = vi.fn() as unknown as NextFunction;
    adminOnly({ user: { id: 'u1', role: 'USER', email: 'u@b.com' } } as Request, createMockRes(), nextUser);
    expect(nextUser).toHaveBeenCalledWith(expect.any(ForbiddenError));

    const nextInvalidRole = vi.fn() as unknown as NextFunction;
    adminOnly(
      { user: { id: 'u1', role: 'SUPERADMIN' as unknown as 'USER', email: 'u@b.com' } } as Request,
      createMockRes(),
      nextInvalidRole
    );
    expect(nextInvalidRole).toHaveBeenCalledWith(expect.any(ForbiddenError));

    const nextAdmin = vi.fn() as unknown as NextFunction;
    adminOnly({ user: { id: 'a1', role: 'ADMIN', email: 'a@b.com' } } as Request, createMockRes(), nextAdmin);
    expect(nextAdmin).toHaveBeenCalledWith();
  });
});
