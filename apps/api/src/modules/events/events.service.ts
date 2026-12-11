import type { Event } from '@prisma/client';
import type { Clock } from '../../common/clock.js';
import { ConflictError, NotFoundError } from '../../common/errors.js';
import type { EventsRepository } from './events.repository.js';
import type { CreateEventInput, SearchEventsQuery, UpdateEventInput } from './events.schema.js';

export interface EventDto {
  id: string;
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  category: string;
  startDateTime: Date;
  ticketPrice: number;
  totalSeats: number;
  availableSeats: number;
  createdAt: Date;
  updatedAt: Date;
}

function toEventDto(event: Event): EventDto {
  return {
    id: event.id,
    eventCode: event.eventCode,
    name: event.name,
    description: event.description,
    venue: event.venue,
    category: event.category,
    startDateTime: event.startDateTime,
    ticketPrice: Number(event.ticketPrice),
    totalSeats: event.totalSeats,
    availableSeats: event.availableSeats,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
}

export class EventsService {
  constructor(
    private readonly repo: EventsRepository,
    private readonly clock: Clock
  ) {}

  async createEvent(input: CreateEventInput): Promise<EventDto> {
    const existing = await this.repo.findByEventCode(input.eventCode);
    if (existing) {
      throw new ConflictError('An event with this event code already exists', 'DUPLICATE_EVENT_CODE');
    }

    const created = await this.repo.create({
      ...input,
      availableSeats: input.totalSeats,
    });
    return toEventDto(created);
  }

  async listUpcomingEvents(page: number, limit: number) {
    const { items, total } = await this.repo.findUpcoming(this.clock.now(), page, limit);
    return {
      items: items.map(toEventDto),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async searchUpcomingEvents(query: SearchEventsQuery) {
    const { items, total } = await this.repo.searchUpcoming({
      now: this.clock.now(),
      name: query.name,
      venue: query.venue,
      category: query.category,
      startDate: query.startDate,
      endDate: query.endDate,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      page: query.page,
      limit: query.limit,
    });

    return {
      items: items.map(toEventDto),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async updateEvent(id: string, input: UpdateEventInput): Promise<EventDto> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
    }

    if (input.eventCode && input.eventCode !== existing.eventCode) {
      const codeOwner = await this.repo.findByEventCode(input.eventCode);
      if (codeOwner && codeOwner.id !== id) {
        throw new ConflictError('An event with this event code already exists', 'DUPLICATE_EVENT_CODE');
      }
    }

    let nextAvailableSeats: number | undefined;
    if (input.totalSeats !== undefined) {
      const bookedSeats = existing.totalSeats - existing.availableSeats;
      if (input.totalSeats < bookedSeats) {
        throw new ConflictError(
          `Cannot reduce total seats below already booked seats (${bookedSeats})`,
          'CAPACITY_BELOW_BOOKED'
        );
      }
      nextAvailableSeats = input.totalSeats - bookedSeats;
    }

    const updated = await this.repo.update(id, {
      ...input,
      ...(nextAvailableSeats !== undefined ? { availableSeats: nextAvailableSeats } : {}),
    });

    return toEventDto(updated);
  }

  async deleteEvent(id: string): Promise<void> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
    }

    const counts = await this.repo.countBookingsForEvent(id);
    if (counts.confirmed > 0) {
      throw new ConflictError(
        'Cannot delete an event with confirmed bookings',
        'EVENT_HAS_CONFIRMED_BOOKINGS'
      );
    }
    if (counts.total > 0) {
      throw new ConflictError(
        'Cannot delete an event with historical booking records',
        'EVENT_HAS_BOOKING_HISTORY'
      );
    }

    await this.repo.delete(id);
  }

  async addSeats(id: string, seats: number): Promise<EventDto> {
    const updated = await this.repo.addSeats(id, seats);
    if (!updated) {
      throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
    }
    return toEventDto(updated);
  }
}
