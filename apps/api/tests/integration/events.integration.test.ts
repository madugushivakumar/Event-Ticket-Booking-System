import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { createApp } from '../../src/app.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';

describe('Events Integration Tests (PostgreSQL)', () => {
  const fixedNow = new Date('2027-01-15T10:00:00.000Z');
  const app = createApp({
    prisma: testPrisma,
    jwtSecret: 'integration-test-jwt-secret-at-least-32-chars',
    bcryptRounds: 4,
    enableRateLimit: false,
    clock: { now: () => fixedNow },
  });

  let adminToken = '';
  let userToken = '';

  beforeAll(async () => {
    await testPrisma.$connect();
  });

  beforeEach(async () => {
    await resetDatabase();

    const hash = await bcrypt.hash('Password123', 4);
    await testPrisma.user.create({
      data: {
        name: 'Admin User',
        email: 'admin@test.local',
        passwordHash: hash,
        role: 'ADMIN',
      },
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'Password123' });
    adminToken = adminLogin.body.data.token;

    const userReg = await request(app).post('/api/auth/register').send({
      name: 'Regular User',
      email: 'user@test.local',
      password: 'Password123',
    });
    userToken = userReg.body.data.token;
  });

  afterAll(async () => {
    await resetDatabase();
    await testPrisma.$disconnect();
  });

  it('enforces ADMIN-only authorization for create, update, delete, and add-seats', async () => {
    const payload = {
      eventCode: 'AUTH-TEST-01',
      name: 'Auth Test Event',
      venue: 'Hyderabad',
      category: 'concert',
      startDateTime: '2027-05-01T18:00:00.000Z',
      ticketPrice: 1000,
      totalSeats: 100,
    };

    const anonCreate = await request(app).post('/api/events').send(payload);
    expect(anonCreate.status).toBe(401);

    const userCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send(payload);
    expect(userCreate.status).toBe(403);

    const adminCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    expect(adminCreate.status).toBe(201);

    const eventId = adminCreate.body.data.id;

    const userUpdate = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Hacked' });
    expect(userUpdate.status).toBe(403);

    const userAddSeats = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ seats: 10 });
    expect(userAddSeats.status).toBe(403);

    const userDelete = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(userDelete.status).toBe(403);
  });

  it('enforces unique event codes and allows retaining own event code on update', async () => {
    const res1 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'UNIQ-01',
        name: 'Event One',
        venue: 'Delhi',
        category: 'conference',
        startDateTime: '2027-06-01T10:00:00.000Z',
        ticketPrice: 1500,
        totalSeats: 50,
      });
    expect(res1.status).toBe(201);

    const dup = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'UNIQ-01',
        name: 'Event Two',
        venue: 'Mumbai',
        category: 'conference',
        startDateTime: '2027-07-01T10:00:00.000Z',
        ticketPrice: 1500,
        totalSeats: 50,
      });
    expect(dup.status).toBe(409);

    const selfUpdate = await request(app)
      .put(`/api/events/${res1.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'UNIQ-01', name: 'Event One Updated' });
    expect(selfUpdate.status).toBe(200);
    expect(selfUpdate.body.data.name).toBe('Event One Updated');
  });

  it('excludes past events from GET /api/events and supports combined search filters', async () => {
    await testPrisma.event.createMany({
      data: [
        {
          eventCode: 'PAST-01',
          name: 'Past Music Show',
          venue: 'Hyderabad',
          category: 'concert',
          startDateTime: new Date('2026-12-01T18:00:00.000Z'),
          ticketPrice: '500.00',
          totalSeats: 100,
          availableSeats: 100,
        },
        {
          eventCode: 'FUT-01',
          name: 'Hyderabad Music Fest',
          venue: 'Hyderabad Arena',
          category: 'concert',
          startDateTime: new Date('2027-05-10T18:00:00.000Z'),
          ticketPrice: '1200.00',
          totalSeats: 200,
          availableSeats: 200,
        },
        {
          eventCode: 'FUT-02',
          name: 'Tech Conference',
          venue: 'Bengaluru',
          category: 'conference',
          startDateTime: new Date('2027-08-15T09:00:00.000Z'),
          ticketPrice: '4500.00',
          totalSeats: 300,
          availableSeats: 300,
        },
      ],
    });

    const listRes = await request(app).get('/api/events');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.data.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'FUT-01',
      'FUT-02',
    ]);

    const searchRes = await request(app).get(
      '/api/events/search?name=music&venue=hyderabad&category=concert&startDate=2027-01-01&endDate=2027-12-31&minPrice=500&maxPrice=3000'
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].eventCode).toBe('FUT-01');

    const badSearch = await request(app).get('/api/events/search?minPrice=3000&maxPrice=500');
    expect(badSearch.status).toBe(400);
  });

  it('adds seats atomically and deletes events without bookings', async () => {
    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SEAT-01',
        name: 'Theatre Play',
        venue: 'Delhi',
        category: 'theatre',
        startDateTime: '2027-06-01T18:00:00.000Z',
        ticketPrice: 750,
        totalSeats: 40,
      });
    const id = created.body.data.id;

    const addRes = await request(app)
      .post(`/api/events/${id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 25 });
    expect(addRes.status).toBe(200);
    expect(addRes.body.data.totalSeats).toBe(65);
    expect(addRes.body.data.availableSeats).toBe(65);

    const invalidAdd = await request(app)
      .post(`/api/events/${id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 2.5 });
    expect(invalidAdd.status).toBe(400);

    const delRes = await request(app)
      .delete(`/api/events/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);
  });

  it('returns 404 for nonexistent events and protects events with confirmed or cancelled bookings', async () => {
    const missingId = '550e8400-e29b-41d4-a716-446655440099';

    const missingUpdate = await request(app)
      .put(`/api/events/${missingId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Ghost' });
    expect(missingUpdate.status).toBe(404);

    const missingDelete = await request(app)
      .delete(`/api/events/${missingId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missingDelete.status).toBe(404);

    const missingAdd = await request(app)
      .post(`/api/events/${missingId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 5 });
    expect(missingAdd.status).toBe(404);

    // Create two events to test duplicate code on update and booking-protected delete
    const evA = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EV-A',
        name: 'Event A',
        venue: 'Delhi',
        category: 'concert',
        startDateTime: '2027-06-01T18:00:00.000Z',
        ticketPrice: 500,
        totalSeats: 10,
      });
    const evB = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EV-B',
        name: 'Event B',
        venue: 'Delhi',
        category: 'concert',
        startDateTime: '2027-06-02T18:00:00.000Z',
        ticketPrice: 500,
        totalSeats: 10,
      });

    const dupUpdate = await request(app)
      .put(`/api/events/${evB.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'EV-A' });
    expect(dupUpdate.status).toBe(409);

    // Book 4 seats on Event A
    const bookRes = await request(app)
      .post(`/api/events/${evA.body.data.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 4 });
    expect(bookRes.status).toBe(201);

    // Cannot reduce totalSeats below 4 booked seats
    const shrinkRes = await request(app)
      .put(`/api/events/${evA.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ totalSeats: 3 });
    expect(shrinkRes.status).toBe(409);
    expect(shrinkRes.body.error.code).toBe('CAPACITY_BELOW_BOOKED');

    // Cannot delete with confirmed booking
    const delConfirmed = await request(app)
      .delete(`/api/events/${evA.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delConfirmed.status).toBe(409);
    expect(delConfirmed.body.error.code).toBe('EVENT_HAS_CONFIRMED_BOOKINGS');

    // Cancel booking, then verify deletion is still rejected to preserve historical booking records
    await request(app)
      .post(`/api/bookings/${bookRes.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    const delHistory = await request(app)
      .delete(`/api/events/${evA.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delHistory.status).toBe(409);
    expect(delHistory.body.error.code).toBe('EVENT_HAS_BOOKING_HISTORY');
  });
});
