import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, MapPin, Ticket } from 'lucide-react';
import { apiRequest, ApiError } from '../services/apiClient';
import type { BookingItem, PaginatedResult } from '../types/api';
import { formatDateTime, formatPrice } from '../utils/format';
import { Badge } from '../components/Badge';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ToastBanner, type ToastMessage } from '../components/Toast';

export function MyBookingsPage() {
  const queryClient = useQueryClient();
  const [confirmBooking, setConfirmBooking] = useState<BookingItem | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['my-bookings'],
    queryFn: () => apiRequest<PaginatedResult<BookingItem>>('/bookings/me'),
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId: string) =>
      apiRequest<BookingItem>(`/bookings/${bookingId}/cancel`, { method: 'POST' }),
    onSuccess: (cancelled) => {
      setConfirmBooking(null);
      void queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      setToast({
        id: cancelled.id,
        type: 'success',
        text: `Booking ${cancelled.bookingReference} cancelled and ${cancelled.tickets} seat(s) restored.`,
      });
    },
    onError: (err) => {
      setConfirmBooking(null);
      setToast({
        id: String(Date.now()),
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to cancel booking',
      });
    },
  });

  const bookings = data?.items ?? [];

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">My Bookings</h1>
        <p className="mt-2 text-slate-600">
          View your confirmed and cancelled ticket reservations.
        </p>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {isLoading ? (
        <div className="space-y-4" aria-busy="true">
          {[1, 2].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
          Failed to load bookings: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">No bookings yet</h2>
          <p className="mt-1 text-sm text-slate-600">
            Browse upcoming events to reserve your first tickets.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => (
            <article
              key={b.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-brand-700">
                    {b.bookingReference}
                  </span>
                  <Badge variant={b.status === 'CONFIRMED' ? 'emerald' : 'slate'}>
                    {b.status}
                  </Badge>
                </div>
                <h2 className="text-lg font-bold text-slate-900">{b.event.name}</h2>
                <div className="flex flex-wrap gap-4 text-sm text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {b.event.venue}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {formatDateTime(b.event.startDateTime)}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Booked on {formatDateTime(b.bookedAt)} &bull; {b.tickets} ticket
                  {b.tickets > 1 ? 's' : ''} at {formatPrice(b.unitPriceAtBooking)} each
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                <div className="text-right">
                  <span className="text-xs text-slate-500">Total paid</span>
                  <p className="text-lg font-bold text-slate-900">{formatPrice(b.totalPrice)}</p>
                </div>
                {b.canCancel && (
                  <button
                    type="button"
                    onClick={() => setConfirmBooking(b)}
                    className="rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  >
                    Cancel booking
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmBooking)}
        title="Cancel this booking?"
        description={
          confirmBooking
            ? `Cancel ${confirmBooking.bookingReference} (${confirmBooking.tickets} ticket(s) for ${confirmBooking.event.name})? Seats will be released immediately.`
            : ''
        }
        confirmLabel="Confirm cancellation"
        isLoading={cancelMutation.isPending}
        onCancel={() => setConfirmBooking(null)}
        onConfirm={() => {
          if (confirmBooking) cancelMutation.mutate(confirmBooking.id);
        }}
      />
    </div>
  );
}
