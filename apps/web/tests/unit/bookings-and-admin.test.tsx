import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../../src/App';
import * as apiClient from '../../src/services/apiClient';

vi.mock('../../src/services/apiClient', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/apiClient')>(
    '../../src/services/apiClient'
  );
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

function renderWithAuth(
  role: 'USER' | 'ADMIN',
  initialEntries: string[]
) {
  sessionStorage.setItem('etbs_token', 'fake-jwt-token');
  sessionStorage.setItem(
    'etbs_user',
    JSON.stringify({
      id: role === 'ADMIN' ? 'admin-1' : 'user-1',
      name: role === 'ADMIN' ? 'Admin' : 'Regular User',
      email: role === 'ADMIN' ? 'admin@test.local' : 'user@test.local',
      role,
      createdAt: '2027-01-01T00:00:00.000Z',
    })
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Frontend Bookings & Admin Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('hides Admin navigation for USER role and shows it for ADMIN role', async () => {
    vi.mocked(apiClient.apiRequest).mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 12, total: 0, totalPages: 1 },
    });

    const { unmount } = renderWithAuth('USER', ['/']);
    expect(await screen.findByText(/no upcoming events/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /admin/i })).not.toBeInTheDocument();
    unmount();

    renderWithAuth('ADMIN', ['/']);
    expect(await screen.findByRole('link', { name: /admin/i })).toBeInTheDocument();
  });

  it('renders My Bookings with cancel button only on eligible bookings and executes cancellation', async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient.apiRequest)
      .mockResolvedValueOnce({
        items: [
          {
            id: 'bkg-1',
            bookingReference: 'BKG-AAA111',
            tickets: 2,
            unitPriceAtBooking: 500,
            totalPrice: 1000,
            bookedAt: '2027-01-10T10:00:00.000Z',
            status: 'CONFIRMED',
            canCancel: true,
            event: {
              id: 'ev-1',
              eventCode: 'EV-1',
              name: 'Symphony Night',
              venue: 'Hyderabad',
              category: 'concert',
              startDateTime: '2028-05-01T18:00:00.000Z',
            },
          },
          {
            id: 'bkg-2',
            bookingReference: 'BKG-BBB222',
            tickets: 1,
            unitPriceAtBooking: 300,
            totalPrice: 300,
            bookedAt: '2027-01-05T10:00:00.000Z',
            status: 'CANCELLED',
            canCancel: false,
            event: {
              id: 'ev-2',
              eventCode: 'EV-2',
              name: 'Cancelled Show',
              venue: 'Delhi',
              category: 'theatre',
              startDateTime: '2028-06-01T18:00:00.000Z',
            },
          },
        ],
        meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
      })
      .mockResolvedValue({ items: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } });

    renderWithAuth('USER', ['/bookings']);

    expect(await screen.findByText('BKG-AAA111')).toBeInTheDocument();
    expect(screen.getByText('BKG-BBB222')).toBeInTheDocument();

    const cancelButtons = screen.getAllByRole('button', { name: /cancel booking/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]);
    const confirmBtn = await screen.findByRole('button', { name: /confirm cancellation/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(apiClient.apiRequest).toHaveBeenCalledWith(
        '/bookings/bkg-1/cancel',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('allows ADMIN to submit Create Event form', async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient.apiRequest).mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 12, total: 0, totalPages: 1 },
    });

    renderWithAuth('ADMIN', ['/admin']);

    await user.type(screen.getByLabelText(/event code/i), 'ADM-2028-01');
    await user.type(screen.getByLabelText(/event name/i), 'Tech Expo 2028');
    await user.type(screen.getByLabelText(/venue/i), 'Bengaluru');
    await user.selectOptions(screen.getByLabelText(/category/i), 'conference');
    await user.type(screen.getByLabelText(/start date & time/i), '2028-07-15T10:00');
    await user.clear(screen.getByLabelText(/ticket price/i));
    await user.type(screen.getByLabelText(/ticket price/i), '1200');
    await user.clear(screen.getByLabelText(/total seats/i));
    await user.type(screen.getByLabelText(/total seats/i), '150');

    await user.click(screen.getByRole('button', { name: /create event/i }));

    await waitFor(() => {
      expect(apiClient.apiRequest).toHaveBeenCalledWith(
        '/events',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });
});
