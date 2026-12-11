import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { createApp } from '../../src/app.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';

describe('Bookings & Concurrency Integration Tests (PostgreSQL)', () => {
  let currentTime = new Date('2027-01-15T10:00:00.000Z');
  const app = createApp({
    prisma: testPrisma,
    jwtSecret: 'integration-test-jwt-secret-at-least-32-chars',
    bcryptRounds: 4,
    enableRateLimit: false,
    clock: { now: () => currentTime },
  });

  let adminToken = '';
  let user1Token = '';
  let user2Token = '';

  beforeAll(async () => {
    await testPrisma.$connect();
  });

  beforeEach(async () => {
    currentTime = new Date('2027-01-15T10:00:00.000Z');
    await resetDatabase();

    const hash = await bcrypt.hash('Password123', 4);
    await testPrisma.user.create({
      data: { name: 'Admin', email: 'admin@test.local', passwordHash: hash, role: 'ADMIN' },
    });
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'Password123' });
    adminToken = adminRes.body.data.token;

    const u1 = await request(app).post('/api/auth/register').send({
      name: 'User One',
      email: 'u1@test.local',
      password: 'Password123',
    });
    user1Token = u1.body.data.token;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'User Two',
      email: 'u2@test.local',
      password: 'Password123',
    });
    user2Token = u2.body.data.token;
  });

  afterAll(async () => {
    await resetDatabase();
    await testPrisma.$disconnect();
  });

  it('books tickets, preserves historical price after event update, and isolates user bookings', async () => {
    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'BOOK-01',
        name: 'Indie Concert',
        venue: 'Hyderabad',
        category: 'concert',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: 500.25,
        totalSeats: 10,
      });
    const eventId = ev.body.data.id;

    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ tickets: 3 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.tickets).toBe(3);
    expect(bookRes.body.data.unitPriceAtBooking).toBe(500.25);
    expect(bookRes.body.data.totalPrice).toBe(1500.75);
    expect(bookRes.body.data.status).toBe('CONFIRMED');
    expect(bookRes.body.data.event.availableSeats).toBe(7);

    // Admin changes event price later; historical booking price must remain 500.25 / 1500.75
    await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: 999.0 });

    const u1Bookings = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(u1Bookings.status).toBe(200);
    expect(u1Bookings.body.data).toHaveLength(1);
    expect(u1Bookings.body.data[0].totalPrice).toBe(1500.75);

    const u2Bookings = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${user2Token}`);
    expect(u2Bookings.status).toBe(200);
    expect(u2Bookings.body.data).toHaveLength(0);
  });

  it('prevents overselling under concurrent booking requests for the last seats', async () => {
    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CONC-RACE-01',
        name: 'Limited Show',
        venue: 'Arena',
        category: 'concert',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: 100,
        totalSeats: 3,
      });
    const eventId = ev.body.data.id;

    // Fire 10 simultaneous 1-ticket booking requests for only 3 available seats
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        request(app)
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${idx % 2 === 0 ? user1Token : user2Token}`)
          .send({ tickets: 1 })
      )
    );

    const succeeded = responses.filter((r) => r.status === 201);
    const conflicted = responses.filter((r) => r.status === 409);
    expect(succeeded).toHaveLength(3);
    expect(conflicted).toHaveLength(7);

    const dbEvent = await testPrisma.event.findUnique({ where: { id: eventId } });
    expect(dbEvent?.availableSeats).toBe(0);
  });

  it('enforces cancellation ownership, timing, single seat restoration, and history preservation', async () => {
    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CANC-01',
        name: 'Cancel Test',
        venue: 'Hall',
        category: 'theatre',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: 250,
        totalSeats: 10,
      });
    const eventId = ev.body.data.id;

    const booked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ tickets: 4 });
    const bookingId = booked.body.data.id;

    // Different user cannot cancel
    const wrongOwner = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${user2Token}`);
    expect(wrongOwner.status).toBe(403);

    // Concurrent cancellations: only 1 succeeds and restores seats exactly once
    const cancelResponses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${user1Token}`)
      )
    );
    const okCancels = cancelResponses.filter((r) => r.status === 200);
    const conflictCancels = cancelResponses.filter((r) => r.status === 409);
    expect(okCancels).toHaveLength(1);
    expect(conflictCancels).toHaveLength(4);

    const dbEvent = await testPrisma.event.findUnique({ where: { id: eventId } });
    expect(dbEvent?.availableSeats).toBe(10);

    // Booking history is preserved with CANCELLED status
    const history = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].status).toBe('CANCELLED');
    expect(history.body.data[0].canCancel).toBe(false);
  });

  it('rejects booking and cancellation after event start time', async () => {
    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'TIME-01',
        name: 'Timed Event',
        venue: 'Hall',
        category: 'conference',
        startDateTime: '2027-02-01T12:00:00.000Z',
        ticketPrice: 300,
        totalSeats: 20,
      });
    const eventId = ev.body.data.id;

    const booked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ tickets: 2 });
    const bookingId = booked.body.data.id;

    // Advance clock past event startDateTime
    currentTime = new Date('2027-02-01T12:05:00.000Z');

    const lateBook = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ tickets: 1 });
    expect(lateBook.status).toBe(409);

    const lateCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(lateCancel.status).toBe(409);
  });

  it('rejects sold-out, insufficient-seat, and nonexistent booking/event requests cleanly', async () => {
    const missingId = '550e8400-e29b-41d4-a716-446655440099';

    const missingBook = await request(app)
      .post(`/api/events/${missingId}/book`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ tickets: 1 });
    expect(missingBook.status).toBe(404);

    const missingCancel = await request(app)
      .post(`/api/bookings/${missingId}/cancel`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(missingCancel.status).toBe(404);

    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EDGE-BKG-01',
        name: 'Small Venue',
        venue: 'Hall',
        category: 'theatre',
        startDateTime: '2027-06-01T18:00:00.000Z',
        ticketPrice: 200,
        totalSeats: 2,
      });
    const eventId = ev.body.data.id;

    const tooMany = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ tickets: 3 });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe('INSUFFICIENT_SEATS');

    const okBook = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ tickets: 2 });
    expect(okBook.status).toBe(201);

    const soldOut = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ tickets: 1 });
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error.code).toBe('EVENT_SOLD_OUT');
  });

  it('rolls back seat decrement if booking insert fails inside transaction', async () => {
    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'ROLLBACK-01',
        name: 'Rollback Test',
        venue: 'Hall',
        category: 'concert',
        startDateTime: '2027-06-01T18:00:00.000Z',
        ticketPrice: 100,
        totalSeats: 10,
      });
    const eventId = ev.body.data.id;

    // Attempting to book with a nonexistent userId triggers FK violation on booking.create
    // after event.update has decremented availableSeats inside the same transaction.
    await expect(
      request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 2 })
    ).resolves.toMatchObject({ status: 201 });

    // Now test repository rollback directly with a nonexistent userId
    const { PrismaBookingsRepository } = await import(
      '../../src/modules/bookings/bookings.repository.js'
    );
    const repo = new PrismaBookingsRepository(testPrisma);
    await expect(
      repo.bookTicketsAtomically({
        userId: '550e8400-e29b-41d4-a716-446655440099',
        eventId,
        tickets: 3,
        now: currentTime,
      })
    ).rejects.toThrow();

    const dbEvent = await testPrisma.event.findUnique({ where: { id: eventId } });
    expect(dbEvent?.availableSeats).toBe(8);
  });
});
