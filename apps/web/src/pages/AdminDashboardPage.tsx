import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Armchair } from 'lucide-react';
import { EVENT_CATEGORIES } from '@etbs/shared';
import { apiRequest, ApiError } from '../services/apiClient';
import type { EventItem, PaginatedResult } from '../types/api';
import { formatDateTime, formatPrice, toLocalDateTimeInputValue } from '../utils/format';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ToastBanner, type ToastMessage } from '../components/Toast';

const eventFormSchema = z.object({
  eventCode: z
    .string()
    .trim()
    .min(2, 'Event code is required')
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, 'Only letters, numbers, hyphens, and underscores allowed'),
  name: z.string().trim().min(2, 'Event name is required').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  venue: z.string().trim().min(2, 'Venue is required').max(200),
  category: z.enum(EVENT_CATEGORIES),
  startDateTime: z.string().min(1, 'Start date & time is required'),
  ticketPrice: z.coerce.number().min(0, 'Ticket price must be nonnegative'),
  totalSeats: z.coerce.number().int('Must be a whole integer').min(1, 'Must be at least 1 seat'),
});

type EventFormValues = z.infer<typeof eventFormSchema>;

export function AdminDashboardPage() {
  const queryClient = useQueryClient();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [addSeatsTarget, setAddSeatsTarget] = useState<EventItem | null>(null);
  const [seatsToAdd, setSeatsToAdd] = useState(10);

  const { data, isLoading } = useQuery({
    queryKey: ['events', 'admin'],
    queryFn: () => apiRequest<PaginatedResult<EventItem>>('/events?limit=50'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: {
      category: 'concert',
      ticketPrice: 500,
      totalSeats: 100,
    },
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ id: String(Date.now()), type, text });
  };

  const createOrUpdateMutation = useMutation({
    mutationFn: async (values: EventFormValues) => {
      const payload = {
        ...values,
        startDateTime: new Date(values.startDateTime).toISOString(),
      };
      if (editingEvent) {
        return apiRequest<EventItem>(`/events/${editingEvent.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      return apiRequest<EventItem>('/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      showToast(
        'success',
        editingEvent ? `Updated event "${saved.name}".` : `Created event "${saved.name}".`
      );
      setEditingEvent(null);
      reset({
        eventCode: '',
        name: '',
        description: '',
        venue: '',
        category: 'concert',
        startDateTime: '',
        ticketPrice: 500,
        totalSeats: 100,
      });
    },
    onError: (err) => {
      showToast('error', err instanceof ApiError ? err.message : 'Failed to save event');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest<{ deleted: boolean }>(`/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      showToast('success', `Deleted event "${deleteTarget?.name}".`);
      setDeleteTarget(null);
    },
    onError: (err) => {
      setDeleteTarget(null);
      showToast('error', err instanceof ApiError ? err.message : 'Failed to delete event');
    },
  });

  const addSeatsMutation = useMutation({
    mutationFn: ({ id, seats }: { id: string; seats: number }) =>
      apiRequest<EventItem>(`/events/${id}/add-seats`, {
        method: 'POST',
        body: JSON.stringify({ seats }),
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      showToast(
        'success',
        `Added seats to "${updated.name}". Total capacity is now ${updated.totalSeats}.`
      );
      setAddSeatsTarget(null);
    },
    onError: (err) => {
      showToast('error', err instanceof ApiError ? err.message : 'Failed to add seats');
    },
  });

  const startEdit = (ev: EventItem) => {
    setEditingEvent(ev);
    reset({
      eventCode: ev.eventCode,
      name: ev.name,
      description: ev.description,
      venue: ev.venue,
      category: (EVENT_CATEGORIES.includes(ev.category as (typeof EVENT_CATEGORIES)[number])
        ? ev.category
        : 'concert') as (typeof EVENT_CATEGORIES)[number],
      startDateTime: toLocalDateTimeInputValue(ev.startDateTime),
      ticketPrice: ev.ticketPrice,
      totalSeats: ev.totalSeats,
    });
  };

  const cancelEdit = () => {
    setEditingEvent(null);
    reset({
      eventCode: '',
      name: '',
      description: '',
      venue: '',
      category: 'concert',
      startDateTime: '',
      ticketPrice: 500,
      totalSeats: 100,
    });
  };

  const events = data?.items ?? [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Admin Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Create, update, and manage upcoming events and seat inventory.
        </p>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {editingEvent ? `Edit Event: ${editingEvent.eventCode}` : 'Create New Event'}
          </h2>
          {editingEvent && (
            <button
              type="button"
              onClick={cancelEdit}
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel editing
            </button>
          )}
        </div>

        <form
          onSubmit={handleSubmit((vals) => createOrUpdateMutation.mutate(vals))}
          className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          noValidate
        >
          <div>
            <label htmlFor="ev-code" className="block text-sm font-medium text-slate-700">
              Event code
            </label>
            <input
              id="ev-code"
              type="text"
              placeholder="CONC-HYD-2027-01"
              {...register('eventCode')}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {errors.eventCode && (
              <p className="mt-1 text-xs text-rose-600">{errors.eventCode.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="ev-name" className="block text-sm font-medium text-slate-700">
              Event name
            </label>
            <input
              id="ev-name"
              type="text"
              placeholder="Symphony Night"
              {...register('name')}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>

          <div>
            <label htmlFor="ev-venue" className="block text-sm font-medium text-slate-700">
              Venue
            </label>
            <input
              id="ev-venue"
              type="text"
              placeholder="Hyderabad"
              {...register('venue')}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {errors.venue && <p className="mt-1 text-xs text-rose-600">{errors.venue.message}</p>}
          </div>

          <div>
            <label htmlFor="ev-category" className="block text-sm font-medium text-slate-700">
              Category
            </label>
            <select
              id="ev-category"
              {...register('category')}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm capitalize"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {errors.category && (
              <p className="mt-1 text-xs text-rose-600">{errors.category.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="ev-start" className="block text-sm font-medium text-slate-700">
              Start date &amp; time
            </label>
            <input
              id="ev-start"
              type="datetime-local"
              {...register('startDateTime')}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {errors.startDateTime && (
              <p className="mt-1 text-xs text-rose-600">{errors.startDateTime.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ev-price" className="block text-sm font-medium text-slate-700">
                Ticket price
              </label>
              <input
                id="ev-price"
                type="number"
                step="0.01"
                min={0}
                {...register('ticketPrice')}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.ticketPrice && (
                <p className="mt-1 text-xs text-rose-600">{errors.ticketPrice.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-seats" className="block text-sm font-medium text-slate-700">
                Total seats
              </label>
              <input
                id="ev-seats"
                type="number"
                min={1}
                step={1}
                {...register('totalSeats')}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.totalSeats && (
                <p className="mt-1 text-xs text-rose-600">{errors.totalSeats.message}</p>
              )}
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="ev-desc" className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="ev-desc"
              rows={2}
              {...register('description')}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting || createOrUpdateMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {editingEvent ? 'Save Changes' : 'Create Event'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Manage Events</h2>
        {isLoading ? (
          <p className="mt-4 text-sm text-slate-500">Loading events...</p>
        ) : events.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No upcoming events configured.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pr-4">Code</th>
                  <th className="py-3 pr-4">Event</th>
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Price</th>
                  <th className="py-3 pr-4">Seats</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600">{ev.eventCode}</td>
                    <td className="py-3 pr-4 font-medium text-slate-900">
                      {ev.name}
                      <span className="block text-xs font-normal text-slate-500">{ev.venue}</span>
                    </td>
                    <td className="py-3 pr-4 text-slate-600">{formatDateTime(ev.startDateTime)}</td>
                    <td className="py-3 pr-4 font-medium text-slate-900">
                      {formatPrice(ev.ticketPrice)}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {ev.availableSeats} / {ev.totalSeats}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSeatsToAdd(10);
                            setAddSeatsTarget(ev);
                          }}
                          title="Add seats"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Armchair className="h-3.5 w-3.5" aria-hidden="true" />
                          + Seats
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(ev)}
                          title="Edit event"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ev)}
                          title="Delete event"
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {addSeatsTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-seats-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h3 id="add-seats-title" className="text-lg font-bold text-slate-900">
              Add Seats to {addSeatsTarget.name}
            </h3>
            <div className="mt-4">
              <label htmlFor="add-seats-input" className="block text-sm font-medium text-slate-700">
                Additional seats
              </label>
              <input
                id="add-seats-input"
                type="number"
                min={1}
                step={1}
                value={seatsToAdd}
                onChange={(e) => setSeatsToAdd(Number(e.target.value))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddSeatsTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!Number.isInteger(seatsToAdd) || seatsToAdd < 1 || addSeatsMutation.isPending}
                onClick={() => addSeatsMutation.mutate({ id: addSeatsTarget.id, seats: seatsToAdd })}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Confirm Add Seats
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this event?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" (${deleteTarget.eventCode})? Events with existing bookings cannot be deleted.`
            : ''
        }
        confirmLabel="Delete event"
        cancelLabel="Cancel"
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
