import { Prisma, type Event, type PrismaClient } from '@prisma/client';

export interface CreateEventRecord {
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  category: string;
  startDateTime: Date;
  ticketPrice: number;
  totalSeats: number;
  availableSeats: number;
}

export interface UpdateEventRecord {
  eventCode?: string;
  name?: string;
  description?: string;
  venue?: string;
  category?: string;
  startDateTime?: Date;
  ticketPrice?: number;
  totalSeats?: number;
  availableSeats?: number;
}

export interface SearchEventFilter {
  now: Date;
  name?: string;
  venue?: string;
  category?: string;
  startDate?: Date;
  endDate?: Date;
  minPrice?: number;
  maxPrice?: number;
  page: number;
  limit: number;
}

export interface PaginatedEvents {
  items: Event[];
  total: number;
}

export interface EventsRepository {
  create(data: CreateEventRecord): Promise<Event>;
  findById(id: string): Promise<Event | null>;
  findByEventCode(eventCode: string): Promise<Event | null>;
  findUpcoming(now: Date, page: number, limit: number): Promise<PaginatedEvents>;
  searchUpcoming(filter: SearchEventFilter): Promise<PaginatedEvents>;
  update(id: string, data: UpdateEventRecord): Promise<Event>;
  delete(id: string): Promise<void>;
  addSeats(id: string, seats: number): Promise<Event | null>;
  countBookingsForEvent(id: string): Promise<{ confirmed: number; total: number }>;
}

export class PrismaEventsRepository implements EventsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: CreateEventRecord): Promise<Event> {
    return this.prisma.event.create({
      data: {
        ...data,
        ticketPrice: new Prisma.Decimal(data.ticketPrice.toFixed(2)),
      },
    });
  }

  findById(id: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { id } });
  }

  findByEventCode(eventCode: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { eventCode } });
  }

  async findUpcoming(now: Date, page: number, limit: number): Promise<PaginatedEvents> {
    const where: Prisma.EventWhereInput = { startDateTime: { gt: now } };
    const [items, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        orderBy: [{ startDateTime: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.event.count({ where }),
    ]);
    return { items, total };
  }

  async searchUpcoming(filter: SearchEventFilter): Promise<PaginatedEvents> {
    const effectiveStart =
      filter.startDate && filter.startDate > filter.now ? filter.startDate : filter.now;

    const startCondition: Prisma.DateTimeFilter =
      filter.startDate && filter.startDate > filter.now
        ? { gte: effectiveStart }
        : { gt: filter.now };

    if (filter.endDate) {
      startCondition.lte = filter.endDate;
    }

    const priceCondition: Prisma.DecimalFilter | undefined =
      filter.minPrice !== undefined || filter.maxPrice !== undefined
        ? {
            ...(filter.minPrice !== undefined
              ? { gte: new Prisma.Decimal(filter.minPrice.toFixed(2)) }
              : {}),
            ...(filter.maxPrice !== undefined
              ? { lte: new Prisma.Decimal(filter.maxPrice.toFixed(2)) }
              : {}),
          }
        : undefined;

    const where: Prisma.EventWhereInput = {
      startDateTime: startCondition,
      ...(filter.name ? { name: { contains: filter.name, mode: 'insensitive' } } : {}),
      ...(filter.venue ? { venue: { contains: filter.venue, mode: 'insensitive' } } : {}),
      ...(filter.category ? { category: filter.category } : {}),
      ...(priceCondition ? { ticketPrice: priceCondition } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        orderBy: [{ startDateTime: 'asc' }, { id: 'asc' }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
      }),
      this.prisma.event.count({ where }),
    ]);

    return { items, total };
  }

  update(id: string, data: UpdateEventRecord): Promise<Event> {
    const { ticketPrice, ...rest } = data;
    return this.prisma.event.update({
      where: { id },
      data: {
        ...rest,
        ...(ticketPrice !== undefined
          ? { ticketPrice: new Prisma.Decimal(ticketPrice.toFixed(2)) }
          : {}),
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.event.delete({ where: { id } });
  }

  async addSeats(id: string, seats: number): Promise<Event | null> {
    try {
      return await this.prisma.event.update({
        where: { id },
        data: {
          totalSeats: { increment: seats },
          availableSeats: { increment: seats },
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        return null;
      }
      throw err;
    }
  }

  async countBookingsForEvent(id: string): Promise<{ confirmed: number; total: number }> {
    const [confirmed, total] = await Promise.all([
      this.prisma.booking.count({ where: { eventId: id, status: 'CONFIRMED' } }),
      this.prisma.booking.count({ where: { eventId: id } }),
    ]);
    return { confirmed, total };
  }
}
