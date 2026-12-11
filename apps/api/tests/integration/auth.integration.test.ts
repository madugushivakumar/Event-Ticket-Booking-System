import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';

describe('Auth Integration Tests (PostgreSQL)', () => {
  const app = createApp({
    prisma: testPrisma,
    jwtSecret: 'integration-test-jwt-secret-at-least-32-chars',
    bcryptRounds: 4,
    enableRateLimit: false,
  });

  beforeAll(async () => {
    await testPrisma.$connect();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await resetDatabase();
    await testPrisma.$disconnect();
  });

  it('registers a user, hashes password in DB, and ignores ADMIN role in body', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Bob Builder',
      email: 'BOB@Example.COM',
      password: 'Password123',
      role: 'ADMIN',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('bob@example.com');
    expect(res.body.data.user.role).toBe('USER');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.token).toBeTruthy();

    const dbUser = await testPrisma.user.findUnique({ where: { email: 'bob@example.com' } });
    expect(dbUser).not.toBeNull();
    expect(dbUser?.role).toBe('USER');
    expect(dbUser?.passwordHash).not.toBe('Password123');
  });

  it('rejects duplicate email registration with 409', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password123',
    });

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Bob Two',
      email: 'BOB@example.com',
      password: 'Password123',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.success).toBe(false);
    expect(dup.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('logs in registered user and rejects invalid credentials', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Carol',
      email: 'carol@example.com',
      password: 'Password123',
    });

    const ok = await request(app).post('/api/auth/login').send({
      email: 'CAROL@EXAMPLE.COM',
      password: 'Password123',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.token).toBeTruthy();
    expect(ok.body.data.user.email).toBe('carol@example.com');

    const badPass = await request(app).post('/api/auth/login').send({
      email: 'carol@example.com',
      password: 'WrongPassword1',
    });
    expect(badPass.status).toBe(401);
    expect(badPass.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('health endpoint reports connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('connected');
  });
});
