import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X, Ticket } from 'lucide-react';
import { apiRequest, ApiError } from '../../services/apiClient';
import type { BookingItem, EventItem } from '../../types/api';
import { formatDateTime, formatPrice } from '../../utils/format';

interface BookingModalProps {
  event: EventItem | null;
  onClose: () => void;
  onSuccess: (booking: BookingItem) => void;
}

export function BookingModal({ event, onClose, onSuccess }: BookingModalProps) {
  const [tickets, setTickets] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (payload: { eventId: string; count: number }) =>
      apiRequest<BookingItem>(`/events/${payload.eventId}/book`, {
        method: 'POST',
        body: JSON.stringify({ tickets: payload.count }),
      }),
    onSuccess: (booking) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      onSuccess(booking);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Booking failed. Please try again.');
    },
  });

  if (!event) return null;

  const maxAllowed = Math.min(event.availableSeats, 100);
  const validCount = Number.isInteger(tickets) && tickets >= 1 && tickets <= maxAllowed;
  const totalAmount = Math.round(event.ticketPrice * 100 * (validCount ? tickets : 0)) / 100;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!validCount) {
      setErrorMsg(`Please select between 1 and ${maxAllowed} tickets.`);
      return;
    }
    mutation.mutate({ eventId: event.id, count: tickets });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">
              {event.eventCode}
            </p>
            <h2 id="booking-modal-title" className="mt-1 text-xl font-bold text-slate-900">
              {event.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {event.venue} &bull; {formatDateTime(event.startDateTime)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="ticket-qty" className="block text-sm font-medium text-slate-700">
              Number of tickets ({event.availableSeats} available)
            </label>
            <input
              id="ticket-qty"
              type="number"
              min={1}
              max={maxAllowed}
              step={1}
              value={tickets}
              onChange={(e) => setTickets(Number(e.target.value))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="rounded-xl bg-slate-50 p-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Unit ticket price</span>
              <span>{formatPrice(event.ticketPrice)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Quantity</span>
              <span>{validCount ? tickets : 0}</span>
            </div>
            <div className="border-t border-slate-200 pt-2 flex justify-between font-bold text-slate-900 text-base">
              <span>Total</span>
              <span>{formatPrice(totalAmount)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!validCount || mutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-50"
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              {mutation.isPending ? 'Confirming...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
