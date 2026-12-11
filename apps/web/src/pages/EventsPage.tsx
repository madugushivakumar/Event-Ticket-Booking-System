import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Calendar, MapPin, Search, Ticket, Users } from 'lucide-react';
import { EVENT_CATEGORIES } from '@etbs/shared';
import { apiRequest } from '../services/apiClient';
import type { BookingItem, EventItem, PaginatedResult } from '../types/api';
import { formatDateTime, formatPrice } from '../utils/format';
import { useAuth } from '../features/auth/AuthContext';
import { Badge } from '../components/Badge';
import { ToastBanner, type ToastMessage } from '../components/Toast';
import { BookingModal } from '../features/bookings/BookingModal';

interface EventFilters {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPrice: string;
  maxPrice: string;
}

const EMPTY_FILTERS: EventFilters = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
};

export function EventsPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [draftFilters, setDraftFilters] = useState<EventFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<EventFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const hasActiveFilters = Object.values(appliedFilters).some((v) => v.trim() !== '');

  const queryPath = (() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', '9');
    if (hasActiveFilters) {
      if (appliedFilters.name.trim()) params.set('name', appliedFilters.name.trim());
      if (appliedFilters.venue.trim()) params.set('venue', appliedFilters.venue.trim());
      if (appliedFilters.category) params.set('category', appliedFilters.category);
      if (appliedFilters.startDate) params.set('startDate', appliedFilters.startDate);
      if (appliedFilters.endDate) params.set('endDate', appliedFilters.endDate);
      if (appliedFilters.minPrice) params.set('minPrice', appliedFilters.minPrice);
      if (appliedFilters.maxPrice) params.set('maxPrice', appliedFilters.maxPrice);
      return `/events/search?${params.toString()}`;
    }
    return `/events?${params.toString()}`;
  })();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['events', queryPath],
    queryFn: () => apiRequest<PaginatedResult<EventItem>>(queryPath),
  });

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedFilters(draftFilters);
  };

  const handleClearFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleBookClick = (event: EventItem) => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    setSelectedEvent(event);
  };

  const handleBookingSuccess = (booking: BookingItem) => {
    setSelectedEvent(null);
    setToast({
      id: booking.id,
      type: 'success',
      text: `Booking confirmed! Reference: ${booking.bookingReference} (${booking.tickets} ticket${
        booking.tickets > 1 ? 's' : ''
      } for ${booking.event.name}).`,
    });
  };

  const events = data?.items ?? [];
  const meta = data?.meta;

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Upcoming Events</h1>
        <p className="mt-2 text-slate-600">
          Discover concerts, conferences, sports, and live theatre. Reserve seats with instant confirmation.
        </p>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <form
        onSubmit={handleApplyFilters}
        aria-label="Search and filter events"
        className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="filter-name" className="block text-xs font-medium text-slate-700">
              Search event name
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="filter-name"
                type="text"
                placeholder="e.g. Symphony, Summit..."
                value={draftFilters.name}
                onChange={(e) => setDraftFilters((f) => ({ ...f, name: e.target.value }))}
                className="block w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-venue" className="block text-xs font-medium text-slate-700">
              Venue or city
            </label>
            <input
              id="filter-venue"
              type="text"
              placeholder="e.g. Hyderabad, Mumbai..."
              value={draftFilters.venue}
              onChange={(e) => setDraftFilters((f) => ({ ...f, venue: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-700">
              Category
            </label>
            <select
              id="filter-category"
              value={draftFilters.category}
              onChange={(e) => setDraftFilters((f) => ({ ...f, category: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm capitalize focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">All categories</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="filter-min-price" className="block text-xs font-medium text-slate-700">
                Min price
              </label>
              <input
                id="filter-min-price"
                type="number"
                min={0}
                placeholder="0"
                value={draftFilters.minPrice}
                onChange={(e) => setDraftFilters((f) => ({ ...f, minPrice: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label htmlFor="filter-max-price" className="block text-xs font-medium text-slate-700">
                Max price
              </label>
              <input
                id="filter-max-price"
                type="number"
                min={0}
                placeholder="5000"
                value={draftFilters.maxPrice}
                onChange={(e) => setDraftFilters((f) => ({ ...f, maxPrice: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-start-date" className="block text-xs font-medium text-slate-700">
              From date
            </label>
            <input
              id="filter-start-date"
              type="date"
              value={draftFilters.startDate}
              onChange={(e) => setDraftFilters((f) => ({ ...f, startDate: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label htmlFor="filter-end-date" className="block text-xs font-medium text-slate-700">
              To date
            </label>
            <input
              id="filter-end-date"
              type="date"
              value={draftFilters.endDate}
              onChange={(e) => setDraftFilters((f) => ({ ...f, endDate: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="sm:col-span-2 flex items-end justify-end gap-2">
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="submit"
              className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              Apply filters
            </button>
          </div>
        </div>
      </form>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
          Failed to load events: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">No upcoming events found</h2>
          <p className="mt-1 text-sm text-slate-600">
            Try adjusting your search or filter criteria.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {events.map((ev) => {
              const isPast = new Date(ev.startDateTime) <= new Date();
              const isSoldOut = ev.availableSeats <= 0;
              const disabled = isPast || isSoldOut;

              return (
                <article
                  key={ev.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="indigo">
                        <span className="capitalize">{ev.category}</span>
                      </Badge>
                      <span className="font-mono text-xs text-slate-500">{ev.eventCode}</span>
                    </div>

                    <h2 className="mt-3 text-xl font-bold text-slate-900">{ev.name}</h2>
                    {ev.description && (
                      <p className="mt-2 line-clamp-2 text-sm text-slate-600">{ev.description}</p>
                    )}

                    <dl className="mt-4 space-y-2 text-sm text-slate-600">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <dt className="sr-only">Venue</dt>
                        <dd>{ev.venue}</dd>
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <dt className="sr-only">Start date and time</dt>
                        <dd>{formatDateTime(ev.startDateTime)}</dd>
                      </div>
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <dt className="sr-only">Available seats</dt>
                        <dd>
                          {isSoldOut ? (
                            <span className="font-semibold text-rose-600">Sold out</span>
                          ) : (
                            <span>
                              <strong className="text-slate-900">{ev.availableSeats}</strong> /{' '}
                              {ev.totalSeats} seats left
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                    <div>
                      <span className="text-xs text-slate-500">Ticket price</span>
                      <p className="text-lg font-bold text-slate-900">
                        {formatPrice(ev.ticketPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleBookClick(ev)}
                      className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      {isPast ? 'Started' : isSoldOut ? 'Sold Out' : 'Book Tickets'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {meta && meta.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-4">
              <p className="text-sm text-slate-600">
                Page {meta.page} of {meta.totalPages} ({meta.total} events)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <BookingModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
        onSuccess={handleBookingSuccess}
      />
    </div>
  );
}
