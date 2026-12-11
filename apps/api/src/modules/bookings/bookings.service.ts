import { Prisma } from '@prisma/client';
import type { BookingStatus } from '@etbs/shared';
import type { Clock } from '../../common/clock.js';
import type { BookingsRepository, BookingWithEvent } from './bookings.repository.js';

export function calculateTotalPrice(unitPrice: string | number | Prisma.Decimal, tickets: number): string {
  return new Prisma.Decimal(unitPrice).mul(tickets).toFixed(2);
}

export interface BookingDto {
  id: string;
  bookingReference: string;
  tickets: number;
  unitPriceAtBooking: number;
  totalPrice: number;
  bookedAt: Date;
  status: BookingStatus;
  canCancel: boolean;
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: string;
    startDateTime: Date;
    availableSeats?: number;
  };
}

function toBookingDto(record: BookingWithEvent, now: Date): BookingDto {
  const canCancel = record.status === 'CONFIRMED' && record.event.startDateTime > now;
  return {
    id: record.id,
    bookingReference: record.bookingReference,
    tickets: record.tickets,
    unitPriceAtBooking: Number(record.unitPriceAtBooking),
    totalPrice: Number(record.totalPrice),
    bookedAt: record.bookedAt,
    status: record.status,
    canCancel,
    event: record.event,
  };
}

export class BookingsService {
  constructor(
    private readonly repo: BookingsRepository,
    private readonly clock: Clock
  ) {}

  async bookTickets(userId: string, eventId: string, tickets: number): Promise<BookingDto> {
    const now = this.clock.now();
    const booking = await this.repo.bookTicketsAtomically({
      userId,
      eventId,
      tickets,
      now,
    });
    return toBookingDto(booking, now);
  }

  async getMyBookings(userId: string, page: number, limit: number) {
    const now = this.clock.now();
    const { items, total } = await this.repo.findUserBookings(userId, page, limit);
    return {
      items: items.map((item) => toBookingDto(item, now)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async cancelBooking(userId: string, bookingId: string): Promise<BookingDto> {
    const now = this.clock.now();
    const cancelled = await this.repo.cancelBookingAtomically({
      userId,
      bookingId,
      now,
    });
    return toBookingDto(cancelled, now);
  }
}
