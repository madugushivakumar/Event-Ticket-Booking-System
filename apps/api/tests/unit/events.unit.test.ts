import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createEventSchema,
  updateEventSchema,
  addSeatsSchema,
  searchEventsQuerySchema,
} from '../../src/modules/events/events.schema.js';
import { EventsService } from '../../src/modules/events/events.service.js';
import { ConflictError, NotFoundError } from '../../src/common/errors.js';

describe('Event Validation Schemas', () => {
  it('accepts valid event creation payload', () => {
    const res = createEventSchema.safeParse({
      eventCode: 'CONC-2027-01',
      name: 'Jazz Night',
      description: 'Live jazz',
      venue: 'Hyderabad',
      category: 'CONCERT',
      startDateTime: '2027-05-01T18:00:00.000Z',
      ticketPrice: 1200.5,
      totalSeats: 100,
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.category).toBe('concert');
    }
  });

  it('rejects negative ticket price, zero/fractional totalSeats, and invalid category', () => {
    expect(
      createEventSchema.safeParse({
        eventCode: 'E1',
        name: 'Test',
        venue: 'Hall',
        category: 'concert',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: -10,
        totalSeats: 10,
      }).success
    ).toBe(false);

    expect(
      createEventSchema.safeParse({
        eventCode: 'E1',
        name: 'Test',
        venue: 'Hall',
        category: 'concert',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: 100,
        totalSeats: 0,
      }).success
    ).toBe(false);

    expect(
      createEventSchema.safeParse({
        eventCode: 'E1',
        name: 'Test',
        venue: 'Hall',
        category: 'concert',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: 100,
        totalSeats: 10.5,
      }).success
    ).toBe(false);

    expect(
      createEventSchema.safeParse({
        eventCode: 'E1',
        name: 'Test',
        venue: 'Hall',
        category: 'hackathon',
        startDateTime: '2027-05-01T18:00:00.000Z',
        ticketPrice: 100,
        totalSeats: 10,
      }).success
    ).toBe(false);
  });

  it('strictly validates add-seats integer >= 1 and rejects strings/floats/negatives', () => {
    expect(addSeatsSchema.safeParse({ seats: 50 }).success).toBe(true);
    expect(addSeatsSchema.safeParse({ seats: 0 }).success).toBe(false);
    expect(addSeatsSchema.safeParse({ seats: -5 }).success).toBe(false);
    expect(addSeatsSchema.safeParse({ seats: 2.5 }).success).toBe(false);
    expect(addSeatsSchema.safeParse({ seats: '50' }).success).toBe(false);
    expect(addSeatsSchema.safeParse({ seats: Number.NaN }).success).toBe(false);
  });

  it('rejects minPrice > maxPrice and startDate > endDate in search query', () => {
    expect(
      searchEventsQuerySchema.safeParse({ minPrice: '2000', maxPrice: '1000' }).success
    ).toBe(false);

    expect(
      searchEventsQuerySchema.safeParse({ startDate: '2027-12-31', endDate: '2027-01-01' }).success
    ).toBe(false);

    const valid = searchEventsQuerySchema.safeParse({
      name: 'music',
      venue: 'hyderabad',
      category: 'concert',
      minPrice: '500',
      maxPrice: '3000',
      page: '1',
      limit: '10',
    });
    expect(valid.success).toBe(true);
  });

  it('allows partial updates in updateEventSchema', () => {
    const res = updateEventSchema.safeParse({ name: 'Updated Name', ticketPrice: 1500 });
    expect(res.success).toBe(true);
  });
});

describe('EventsService', () => {
  const fixedNow = new Date('2027-01-01T00:00:00.000Z');
  const clock = { now: () => fixedNow };

  const mockRepo = {
    create: vi.fn(),
    findById: vi.fn(),
    findByEventCode: vi.fn(),
    findUpcoming: vi.fn(),
    searchUpcoming: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    addSeats: vi.fn(),
    countBookingsForEvent: vi.fn(),
  };

  const service = new EventsService(mockRepo, clock);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates an event with availableSeats initialized to totalSeats', async () => {
    mockRepo.findByEventCode.mockResolvedValue(null);
    mockRepo.create.mockImplementation(async (data) => ({
      id: 'ev-1',
      ...data,
      description: data.description ?? '',
      createdAt: fixedNow,
      updatedAt: fixedNow,
    }));

    const created = await service.createEvent({
      eventCode: 'EV-001',
      name: 'Rock Concert',
      description: 'Loud music',
      venue: 'Stadium',
      category: 'concert',
      startDateTime: new Date('2027-06-01T18:00:00.000Z'),
      ticketPrice: 999.99,
      totalSeats: 100,
    });

    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totalSeats: 100,
        availableSeats: 100,
      })
    );
    expect(created.availableSeats).toBe(100);
  });

  it('rejects duplicate event code on creation', async () => {
    mockRepo.findByEventCode.mockResolvedValue({ id: 'existing', eventCode: 'EV-001' });

    await expect(
      service.createEvent({
        eventCode: 'EV-001',
        name: 'Rock Concert',
        description: '',
        venue: 'Stadium',
        category: 'concert',
        startDateTime: new Date('2027-06-01T18:00:00.000Z'),
        ticketPrice: 500,
        totalSeats: 50,
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('prevents reducing totalSeats below already booked tickets on update', async () => {
    mockRepo.findById.mockResolvedValue({
      id: 'ev-1',
      eventCode: 'EV-001',
      totalSeats: 100,
      availableSeats: 60, // 40 tickets already booked
    });

    await expect(
      service.updateEvent('ev-1', { totalSeats: 30 })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('adjusts availableSeats proportionally when totalSeats increases on update', async () => {
    mockRepo.findById.mockResolvedValue({
      id: 'ev-1',
      eventCode: 'EV-001',
      totalSeats: 100,
      availableSeats: 60, // 40 booked
    });
    mockRepo.update.mockImplementation(async (_id, data) => ({
      id: 'ev-1',
      eventCode: 'EV-001',
      totalSeats: data.totalSeats,
      availableSeats: data.availableSeats,
    }));

    const updated = await service.updateEvent('ev-1', { totalSeats: 150 });
    expect(mockRepo.update).toHaveBeenCalledWith(
      'ev-1',
      expect.objectContaining({ totalSeats: 150, availableSeats: 110 })
    );
    expect(updated.availableSeats).toBe(110);
  });

  it('prevents deleting an event that has bookings', async () => {
    mockRepo.findById.mockResolvedValue({ id: 'ev-1', eventCode: 'EV-001' });
    mockRepo.countBookingsForEvent.mockResolvedValue({ confirmed: 2, total: 2 });

    await expect(service.deleteEvent('ev-1')).rejects.toBeInstanceOf(ConflictError);
    expect(mockRepo.delete).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when adding seats to nonexistent event', async () => {
    mockRepo.addSeats.mockResolvedValue(null);
    await expect(service.addSeats('missing-id', 25)).rejects.toBeInstanceOf(NotFoundError);
  });
});
