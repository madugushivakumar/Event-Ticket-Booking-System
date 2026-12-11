import { z } from 'zod';
import { EVENT_CATEGORIES } from '@etbs/shared';

const categorySchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((val): val is (typeof EVENT_CATEGORIES)[number] =>
    (EVENT_CATEGORIES as readonly string[]).includes(val),
    { message: `Category must be one of: ${EVENT_CATEGORIES.join(', ')}` }
  );

const positiveIntSchema = z
  .number({ invalid_type_error: 'Must be a number' })
  .finite('Must be a finite number')
  .int('Must be an integer')
  .min(1, 'Must be at least 1')
  .max(1_000_000, 'Value exceeds maximum allowed capacity');

const nonNegativePriceSchema = z
  .number({ invalid_type_error: 'Ticket price must be a number' })
  .finite('Ticket price must be finite')
  .min(0, 'Ticket price must be nonnegative')
  .max(10_000_000, 'Ticket price exceeds maximum allowed')
  .refine((n) => Math.round(n * 100) === n * 100, {
    message: 'Ticket price can have at most 2 decimal places',
  });

const dateTimeSchema = z
  .string()
  .datetime({ offset: true, message: 'startDateTime must be a valid ISO 8601 datetime' })
  .or(z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date/time'))
  .transform((val) => new Date(val));

export const eventIdParamsSchema = z.object({
  id: z.string().uuid('Invalid event ID format'),
});

export const createEventSchema = z
  .object({
    eventCode: z
      .string()
      .trim()
      .min(2, 'Event code must be at least 2 characters')
      .max(64, 'Event code must be at most 64 characters')
      .regex(/^[A-Za-z0-9_-]+$/, 'Event code may only contain letters, numbers, hyphens, and underscores'),
    name: z.string().trim().min(2, 'Event name is required').max(200),
    description: z.string().trim().max(2000).optional().default(''),
    venue: z.string().trim().min(2, 'Venue is required').max(200),
    category: categorySchema,
    startDateTime: dateTimeSchema,
    ticketPrice: nonNegativePriceSchema,
    totalSeats: positiveIntSchema,
  })
  .strip();

export const updateEventSchema = z
  .object({
    eventCode: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    name: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    venue: z.string().trim().min(2).max(200).optional(),
    category: categorySchema.optional(),
    startDateTime: dateTimeSchema.optional(),
    ticketPrice: nonNegativePriceSchema.optional(),
    totalSeats: positiveIntSchema.optional(),
  })
  .strip()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const addSeatsSchema = z
  .object({
    seats: positiveIntSchema,
  })
  .strip();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

function parseDateFilter(val: string, isEndOfDay: boolean): Date {
  // If YYYY-MM-DD, interpret as UTC start or end of day
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return new Date(isEndOfDay ? `${val}T23:59:59.999Z` : `${val}T00:00:00.000Z`);
  }
  return new Date(val);
}

export const searchEventsQuerySchema = paginationQuerySchema
  .extend({
    name: z.string().trim().min(1).max(200).optional(),
    venue: z.string().trim().min(1).max(200).optional(),
    category: categorySchema.optional(),
    startDate: z
      .string()
      .trim()
      .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid startDate')
      .transform((s) => parseDateFilter(s, false))
      .optional(),
    endDate: z
      .string()
      .trim()
      .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid endDate')
      .transform((s) => parseDateFilter(s, true))
      .optional(),
    minPrice: z.coerce.number().finite().min(0, 'minPrice must be nonnegative').optional(),
    maxPrice: z.coerce.number().finite().min(0, 'maxPrice must be nonnegative').optional(),
  })
  .refine(
    (q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice,
    { message: 'minPrice cannot be greater than maxPrice', path: ['minPrice'] }
  )
  .refine(
    (q) => q.startDate === undefined || q.endDate === undefined || q.startDate <= q.endDate,
    { message: 'startDate cannot be after endDate', path: ['startDate'] }
  );

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type SearchEventsQuery = z.infer<typeof searchEventsQuerySchema>;
