export type UserRole = 'USER' | 'ADMIN';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export const EVENT_CATEGORIES = [
  'concert',
  'conference',
  'sports',
  'theatre',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
