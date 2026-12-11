import type { NextFunction, Request, Response } from 'express';
import type { BookingsService } from './bookings.service.js';

export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  book = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { tickets } = req.body as { tickets: number };
      const booking = await this.bookingsService.bookTickets(
        req.user!.id,
        String(req.params.id),
        tickets
      );
      res.status(201).json({ success: true, data: booking });
    } catch (err) {
      next(err);
    }
  };

  myBookings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const result = await this.bookingsService.getMyBookings(req.user!.id, page, limit);
      res.status(200).json({ success: true, data: result.items, meta: result.meta });
    } catch (err) {
      next(err);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const booking = await this.bookingsService.cancelBooking(
        req.user!.id,
        String(req.params.id)
      );
      res.status(200).json({ success: true, data: booking });
    } catch (err) {
      next(err);
    }
  };
}
