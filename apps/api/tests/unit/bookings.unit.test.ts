import { describe, it, expect, vi, beforeEach } from 'vitest';
import { bookTicketsSchema, bookingIdParamsSchema } from '../../src/modules/bookings/bookings.schema.js';
import { BookingsService, calculateTotalPrice } from '../../src/modules/bookings/bookings.service.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../src/common/errors.js';

describe('Booking Validation & Monetary Arithmetic', () => {
  it('accepts valid positive integer ticket counts', () => {
    expect(bookTicketsSchema.safeParse({ tickets: 1 }).success).toBe(true);
    expect(bookTicketsSchema.safeParse({ tickets: 5 }).success).toBe(true);
  });

  it('rejects zero, negative, fractional, string, and NaN ticket counts', () => {
    expect(bookTicketsSchema.safeParse({}).success).toBe(false);
    expect(bookTicketsSchema.safeParse({ tickets: 0 }).success).toBe(false);
    expect(bookTicketsSchema.safeParse({ tickets: -2 }).success).toBe(false);
    expect(bookTicketsSchema.safeParse({ tickets: 1.5 }).success).toBe(false);
    expect(bookTicketsSchema.safeParse({ tickets: '2' }).success).toBe(false);
    expect(bookTicketsSchema.safeParse({ tickets: Number.NaN }).success).toBe(false);
  });

  it('validates booking UUID params', () => {
    expect(bookingIdParamsSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
    expect(
      bookingIdParamsSchema.safeParse({ id: '550e8400-e29b-41d4-a716-446655440000' }).success
    ).toBe(true);
  });

  it('computes decimal-safe totalPrice without floating point drift', () => {
    // 19.99 * 3 in IEEE 754 float is 59.97, while 0.1 + 0.2 or 14.99 * 7 = 104.93000000000001
    expect(calculateTotalPrice('14.99', 7)).toBe('104.93');
    expect(calculateTotalPrice('199.95', 3)).toBe('599.85');
    expect(calculateTotalPrice('0.00', 4)).toBe('0.00');
  });
});

describe('BookingsService', () => {
  const fixedNow = new Date('2027-02-01T12:00:00.000Z');
  const clock = { now: () => fixedNow };

  const mockRepo = {
    bookTicketsAtomically: vi.fn(),
    findUserBookings: vi.fn(),
    cancelBookingAtomically: vi.fn(),
  };

  const service = new BookingsService(mockRepo, clock);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('delegates atomic booking with current clock timestamp', async () => {
    mockRepo.bookTicketsAtomically.mockResolvedValue({
      id: 'b-1',
      bookingReference: 'BKG-1234ABCD',
      userId: 'u-1',
      eventId: 'ev-1',
      tickets: 2,
      unitPriceAtBooking: '500.00',
      totalPrice: '1000.00',
      bookedAt: fixedNow,
      status: 'CONFIRMED',
      event: {
        id: 'ev-1',
        eventCode: 'EV-01',
        name: 'Concert',
        venue: 'Arena',
        category: 'concert',
        startDateTime: new Date('2027-05-01T18:00:00.000Z'),
        availableSeats: 98,
      },
    });

    const result = await service.bookTickets('u-1', 'ev-1', 2);
    expect(mockRepo.bookTicketsAtomically).toHaveBeenCalledWith({
      userId: 'u-1',
      eventId: 'ev-1',
      tickets: 2,
      now: fixedNow,
    });
    expect(result.totalPrice).toBe(1000);
    expect(result.status).toBe('CONFIRMED');
  });

  it('computes canCancel eligibility accurately in my bookings', async () => {
    mockRepo.findUserBookings.mockResolvedValue({
      total: 3,
      items: [
        {
          id: 'b-1',
          bookingReference: 'BKG-1',
          tickets: 1,
          unitPriceAtBooking: '100.00',
          totalPrice: '100.00',
          bookedAt: fixedNow,
          status: 'CONFIRMED',
          event: {
            id: 'ev-future',
            eventCode: 'FUT',
            name: 'Future Event',
            venue: 'Hall',
            category: 'concert',
            startDateTime: new Date('2027-03-01T18:00:00.000Z'),
          },
        },
        {
          id: 'b-2',
          bookingReference: 'BKG-2',
          tickets: 1,
          unitPriceAtBooking: '100.00',
          totalPrice: '100.00',
          bookedAt: fixedNow,
          status: 'CANCELLED',
          event: {
            id: 'ev-future',
            eventCode: 'FUT',
            name: 'Future Event',
            venue: 'Hall',
            category: 'concert',
            startDateTime: new Date('2027-03-01T18:00:00.000Z'),
          },
        },
        {
          id: 'b-3',
          bookingReference: 'BKG-3',
          tickets: 1,
          unitPriceAtBooking: '100.00',
          totalPrice: '100.00',
          bookedAt: fixedNow,
          status: 'CONFIRMED',
          event: {
            id: 'ev-past',
            eventCode: 'PAST',
            name: 'Started Event',
            venue: 'Hall',
            category: 'concert',
            startDateTime: new Date('2027-02-01T11:00:00.000Z'),
          },
        },
      ],
    });

    const res = await service.getMyBookings('u-1', 1, 10);
    expect(res.items[0].canCancel).toBe(true);
    expect(res.items[1].canCancel).toBe(false);
    expect(res.items[2].canCancel).toBe(false);
  });

  it('propagates ownership, not-found, and conflict errors on cancellation', async () => {
    mockRepo.cancelBookingAtomically.mockRejectedValueOnce(new ForbiddenError('Not owner'));
    await expect(service.cancelBooking('u-2', 'b-1')).rejects.toBeInstanceOf(ForbiddenError);

    mockRepo.cancelBookingAtomically.mockRejectedValueOnce(new NotFoundError('Missing'));
    await expect(service.cancelBooking('u-1', 'b-missing')).rejects.toBeInstanceOf(NotFoundError);

    mockRepo.cancelBookingAtomically.mockRejectedValueOnce(new ConflictError('Already cancelled'));
    await expect(service.cancelBooking('u-1', 'b-1')).rejects.toBeInstanceOf(ConflictError);
  });
});
