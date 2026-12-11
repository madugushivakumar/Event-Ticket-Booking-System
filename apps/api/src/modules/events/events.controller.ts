import type { NextFunction, Request, Response } from 'express';
import type { EventsService } from './events.service.js';
import type { CreateEventInput, SearchEventsQuery, UpdateEventInput } from './events.schema.js';

export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const event = await this.eventsService.createEvent(req.body as CreateEventInput);
      res.status(201).json({ success: true, data: event });
    } catch (err) {
      next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 12);
      const result = await this.eventsService.listUpcomingEvents(page, limit);
      res.status(200).json({ success: true, data: result.items, meta: result.meta });
    } catch (err) {
      next(err);
    }
  };

  search = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.eventsService.searchUpcomingEvents(
        req.query as unknown as SearchEventsQuery
      );
      res.status(200).json({ success: true, data: result.items, meta: result.meta });
    } catch (err) {
      next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const event = await this.eventsService.updateEvent(
        String(req.params.id),
        req.body as UpdateEventInput
      );
      res.status(200).json({ success: true, data: event });
    } catch (err) {
      next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.eventsService.deleteEvent(String(req.params.id));
      res.status(200).json({ success: true, data: { deleted: true } });
    } catch (err) {
      next(err);
    }
  };

  addSeats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { seats } = req.body as { seats: number };
      const event = await this.eventsService.addSeats(String(req.params.id), seats);
      res.status(200).json({ success: true, data: event });
    } catch (err) {
      next(err);
    }
  };
}
