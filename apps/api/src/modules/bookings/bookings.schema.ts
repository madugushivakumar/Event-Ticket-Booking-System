import { z } from 'zod';

export const bookTicketsSchema = z
  .object({
    tickets: z
      .number({ required_error: 'Ticket count is required', invalid_type_error: 'Tickets must be a number' })
      .finite('Tickets must be a finite number')
      .int('Tickets must be a whole integer')
      .min(1, 'At least 1 ticket must be booked')
      .max(100, 'Cannot book more than 100 tickets in a single request'),
  })
  .strip();

export const bookingIdParamsSchema = z.object({
  id: z.string().uuid('Invalid booking ID format'),
});

export const bookingsPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
