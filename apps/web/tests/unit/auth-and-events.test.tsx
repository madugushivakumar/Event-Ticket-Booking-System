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

function renderApp(initialEntries: string[] = ['/']) {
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

describe('Frontend Auth & Events Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('validates registration form client-side and submits valid registration', async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient.apiRequest).mockResolvedValueOnce({
      user: { id: 'u1', name: 'Alice', email: 'alice@example.com', role: 'USER', createdAt: '' },
      token: 'jwt-token',
    });
    vi.mocked(apiClient.apiRequest).mockResolvedValueOnce({
      items: [],
      meta: { page: 1, limit: 12, total: 0, totalPages: 1 },
    });

    renderApp(['/register']);

    await user.type(screen.getByLabelText(/full name/i), 'A');
    await user.type(screen.getByLabelText(/email/i), 'bad-email');
    await user.type(screen.getByLabelText(/password/i), 'weak');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/at least 2 characters/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/full name/i));
    await user.type(screen.getByLabelText(/full name/i), 'Alice Johnson');
    await user.clear(screen.getByLabelText(/email/i));
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.clear(screen.getByLabelText(/password/i));
    await user.type(screen.getByLabelText(/password/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(apiClient.apiRequest).toHaveBeenCalledWith(
        '/auth/register',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('renders events, disables sold-out and past events, and triggers backend search filters', async () => {
    const user = userEvent.setup();
    const futureIso = '2028-06-15T18:00:00.000Z';
    const pastIso = '2020-01-01T10:00:00.000Z';

    vi.mocked(apiClient.apiRequest).mockResolvedValue({
      items: [
        {
          id: 'ev-1',
          eventCode: 'EV-OPEN',
          name: 'Open Music Concert',
          description: 'Live music',
          venue: 'Hyderabad',
          category: 'concert',
          startDateTime: futureIso,
          ticketPrice: 1500,
          totalSeats: 100,
          availableSeats: 25,
        },
        {
          id: 'ev-2',
          eventCode: 'EV-SOLD',
          name: 'Sold Out Show',
          description: 'Full house',
          venue: 'Mumbai',
          category: 'theatre',
          startDateTime: futureIso,
          ticketPrice: 900,
          totalSeats: 50,
          availableSeats: 0,
        },
        {
          id: 'ev-3',
          eventCode: 'EV-PAST',
          name: 'Past Conference',
          description: 'Already started',
          venue: 'Delhi',
          category: 'conference',
          startDateTime: pastIso,
          ticketPrice: 500,
          totalSeats: 50,
          availableSeats: 10,
        },
      ],
      meta: { page: 1, limit: 12, total: 3, totalPages: 1 },
    });

    renderApp(['/']);

    expect(await screen.findByText('Open Music Concert')).toBeInTheDocument();
    expect(screen.getByText('Sold Out Show')).toBeInTheDocument();
    expect(screen.getByText('Past Conference')).toBeInTheDocument();

    const bookButtons = screen.getAllByRole('button', { name: /book|sold out|started/i });
    expect(bookButtons[0]).toBeEnabled();
    expect(bookButtons[1]).toBeDisabled();
    expect(bookButtons[2]).toBeDisabled();

    await user.type(screen.getByLabelText(/search event name/i), 'music');
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    await waitFor(() => {
      const calls = vi.mocked(apiClient.apiRequest).mock.calls;
      expect(calls.some((c) => c[0].includes('/events/search?') && c[0].includes('name=music'))).toBe(
        true
      );
    });
  });
});
