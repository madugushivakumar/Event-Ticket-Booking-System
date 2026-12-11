import crypto from 'node:crypto';
import { Prisma, type BookingStatus, type PrismaClient } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors.js';

export interface BookingWithEvent {
  id: string;
  bookingReference: string;
  userId?: string;
  eventId?: string;
  tickets: number;
  unitPriceAtBooking: Prisma.Decimal | string;
  totalPrice: Prisma.Decimal | string;
  bookedAt: Date;
  status: BookingStatus;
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

export interface BookTicketsParams {
  userId: string;
  eventId: string;
  tickets: number;
  now: Date;
}

export interface CancelBookingParams {
  userId: string;
  bookingId: string;
  now: Date;
}

export interface BookingsRepository {
  bookTicketsAtomically(params: BookTicketsParams): Promise<BookingWithEvent>;
  findUserBookings(
    userId: string,
    page: number,
    limit: number
  ): Promise<{ items: BookingWithEvent[]; total: number }>;
  cancelBookingAtomically(params: CancelBookingParams): Promise<BookingWithEvent>;
}

interface LockedEventRow {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  start_date_time: Date;
  ticket_price: Prisma.Decimal;
  total_seats: number;
  available_seats: number;
}

interface LockedBookingRow {
  id: string;
  user_id: string;
  event_id: string;
  tickets: number;
  status: BookingStatus;
}

function generateBookingReference(): string {
  return `BKG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export class PrismaBookingsRepository implements BookingsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async bookTicketsAtomically(params: BookTicketsParams): Promise<BookingWithEvent> {
    return this.prisma.$transaction(async (tx) => {
      // Acquire row-level exclusive lock on the event to prevent concurrent overselling.
      const rows = await tx.$queryRaw<LockedEventRow[]>`
        SELECT id, event_code, name, venue, category, start_date_time, ticket_price, total_seats, available_seats
        FROM events
        WHERE id = ${params.eventId}::uuid
        FOR UPDATE
      `;

      const event = rows[0];
      if (!event) {
        throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
      }

      if (event.start_date_time <= params.now) {
        throw new ConflictError(
          'Cannot book tickets for an event that has already started',
          'EVENT_ALREADY_STARTED'
        );
      }

      if (event.available_seats <= 0) {
        throw new ConflictError('Event is sold out', 'EVENT_SOLD_OUT');
      }

      if (event.available_seats < params.tickets) {
        throw new ConflictError(
          `Only ${event.available_seats} seat(s) remaining`,
          'INSUFFICIENT_SEATS'
        );
      }

      const unitPrice = new Prisma.Decimal(event.ticket_price);
      const totalPrice = unitPrice.mul(params.tickets);

      const updatedEvent = await tx.event.update({
        where: { id: event.id },
        data: {
          availableSeats: { decrement: params.tickets },
        },
        select: {
          id: true,
          eventCode: true,
          name: true,
          venue: true,
          category: true,
          startDateTime: true,
          availableSeats: true,
        },
      });

      const booking = await tx.booking.create({
        data: {
          bookingReference: generateBookingReference(),
          userId: params.userId,
          eventId: event.id,
          tickets: params.tickets,
          unitPriceAtBooking: unitPrice,
          totalPrice,
          bookedAt: params.now,
          status: 'CONFIRMED',
        },
      });

      return {
        id: booking.id,
        bookingReference: booking.bookingReference,
        userId: booking.userId,
        eventId: booking.eventId,
        tickets: booking.tickets,
        unitPriceAtBooking: booking.unitPriceAtBooking,
        totalPrice: booking.totalPrice,
        bookedAt: booking.bookedAt,
        status: booking.status,
        event: updatedEvent,
      };
    });
  }

  async findUserBookings(
    userId: string,
    page: number,
    limit: number
  ): Promise<{ items: BookingWithEvent[]; total: number }> {
    const where = { userId };
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          event: {
            select: {
              id: true,
              eventCode: true,
              name: true,
              venue: true,
              category: true,
              startDateTime: true,
            },
          },
        },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return { items, total };
  }

  async cancelBookingAtomically(params: CancelBookingParams): Promise<BookingWithEvent> {
    return this.prisma.$transaction(async (tx) => {
      // Lock the booking row first so concurrent cancellation requests serialize cleanly.
      const bookingRows = await tx.$queryRaw<LockedBookingRow[]>`
        SELECT id, user_id, event_id, tickets, status
        FROM bookings
        WHERE id = ${params.bookingId}::uuid
        FOR UPDATE
      `;

      const lockedBooking = bookingRows[0];
      if (!lockedBooking) {
        throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
      }

      if (lockedBooking.user_id !== params.userId) {
        throw new ForbiddenError('You are not authorized to cancel this booking', 'NOT_BOOKING_OWNER');
      }

      if (lockedBooking.status === 'CANCELLED') {
        throw new ConflictError('Booking is already cancelled', 'ALREADY_CANCELLED');
      }

      const eventRows = await tx.$queryRaw<LockedEventRow[]>`
        SELECT id, event_code, name, venue, category, start_date_time, ticket_price, total_seats, available_seats
        FROM events
        WHERE id = ${lockedBooking.event_id}::uuid
        FOR UPDATE
      `;

      const lockedEvent = eventRows[0];
      if (!lockedEvent) {
        throw new NotFoundError('Associated event not found', 'EVENT_NOT_FOUND');
      }

      if (lockedEvent.start_date_time <= params.now) {
        throw new ConflictError(
          'Cannot cancel a booking after the event has started',
          'EVENT_ALREADY_STARTED'
        );
      }

      if (lockedEvent.available_seats + lockedBooking.tickets > lockedEvent.total_seats) {
        throw new ConflictError(
          'Seat restoration would exceed event total capacity',
          'CAPACITY_INVARIANT_VIOLATION'
        );
      }

      const updatedBooking = await tx.booking.update({
        where: { id: lockedBooking.id },
        data: { status: 'CANCELLED' },
      });

      const updatedEvent = await tx.event.update({
        where: { id: lockedEvent.id },
        data: { availableSeats: { increment: lockedBooking.tickets } },
        select: {
          id: true,
          eventCode: true,
          name: true,
          venue: true,
          category: true,
          startDateTime: true,
          availableSeats: true,
        },
      });

      return {
        id: updatedBooking.id,
        bookingReference: updatedBooking.bookingReference,
        userId: updatedBooking.userId,
        eventId: updatedBooking.eventId,
        tickets: updatedBooking.tickets,
        unitPriceAtBooking: updatedBooking.unitPriceAtBooking,
        totalPrice: updatedBooking.totalPrice,
        bookedAt: updatedBooking.bookedAt,
        status: updatedBooking.status,
        event: updatedEvent,
      };
    });
  }
}
