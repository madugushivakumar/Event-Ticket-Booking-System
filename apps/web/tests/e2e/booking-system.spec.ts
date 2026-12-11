import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const screenshotsDir = path.resolve(__dirname, '../../../../screenshots');

test.describe('Event Ticket Booking System — Full E2E Journeys', () => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const userEmail = `e2e.user.${uniqueSuffix}@example.com`;
  const otherEmail = `e2e.other.${uniqueSuffix}@example.com`;
  const password = 'Password123';
  const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@eventbook.local';
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'ChangeMeAdmin123!';
  const createdEventCode = `E2E-EV-${uniqueSuffix}`;

  test('User registration, browsing, search/filter, booking, cancellation, and cross-user isolation', async ({
    page,
    request,
  }) => {
    // 1. Register page + screenshot
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /create your account/i })).toBeVisible();
    await page.getByLabel(/full name/i).fill('E2E Test User');
    await page.getByLabel(/email address/i).fill(userEmail);
    await page.getByLabel(/password/i).fill(password);
    await page.screenshot({ path: path.join(screenshotsDir, '01-register-page.png'), fullPage: true });
    await page.getByRole('button', { name: /create account/i }).click();

    // Redirected to Events Dashboard
    await expect(page.getByRole('heading', { name: /upcoming events/i })).toBeVisible();
    await expect(page.getByText('Symphony Under the Stars')).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '02-events-dashboard.png'), fullPage: true });

    // Ordinary user cannot see Admin link or access /admin
    await expect(page.getByRole('link', { name: /admin dashboard/i })).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).toHaveURL('/');

    // 2. Search and filter events + screenshot
    await page.getByLabel(/search event name/i).fill('Symphony');
    await page.getByLabel(/category/i).selectOption('concert');
    await page.getByRole('button', { name: /apply filters/i }).click();
    await expect(page.getByText('Symphony Under the Stars')).toBeVisible();
    await expect(page.getByText('Premier T20 Night Clash')).toHaveCount(0);
    await page.screenshot({ path: path.join(screenshotsDir, '03-events-search.png'), fullPage: true });

    // 3. Book 2 tickets + screenshot
    await page.getByRole('button', { name: /book tickets/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel(/number of tickets/i).fill('2');
    await page.screenshot({ path: path.join(screenshotsDir, '04-booking-modal.png'), fullPage: true });
    await page.getByRole('button', { name: /confirm booking/i }).click();

    await expect(page.getByText(/booking confirmed!/i)).toBeVisible();
    await expect(page.getByText('198 / 200 seats left')).toBeVisible();

    // 4. View My Bookings + screenshot
    await page.getByRole('link', { name: /my bookings/i }).click();
    await expect(page.getByRole('heading', { name: /my bookings/i })).toBeVisible();
    await expect(page.getByText('CONFIRMED', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '05-my-bookings.png'), fullPage: true });

    // Verify a different user cannot cancel this booking via API
    const otherReg = await request.post('http://127.0.0.1:4000/api/auth/register', {
      data: { name: 'Other User', email: otherEmail, password },
    });
    expect(otherReg.status()).toBe(201);
    const otherToken = (await otherReg.json()).data.token as string;

    const myBookingsRes = await request.get('http://127.0.0.1:4000/api/bookings/me', {
      headers: {
        Authorization: `Bearer ${await page.evaluate(() => sessionStorage.getItem('etbs_token'))}`,
      },
    });
    const bookingId = (await myBookingsRes.json()).data[0].id as string;

    const crossCancel = await request.post(`http://127.0.0.1:4000/api/bookings/${bookingId}/cancel`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    expect(crossCancel.status()).toBe(403);

    // 5. Cancel own eligible booking & verify seat restoration
    await page.getByRole('button', { name: /cancel booking/i }).click();
    await page.getByRole('button', { name: /confirm cancellation/i }).click();
    await expect(page.getByText('CANCELLED', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: /events/i }).first().click();
    await expect(page.getByText('200 / 200 seats left')).toBeVisible();

    // Log out
    await page.getByRole('button', { name: /log out/i }).click();
  });

  test('Admin login, create/update/add-seats/delete event, and duplicate event code rejection', async ({
    page,
  }) => {
    // 1. Login page + screenshot
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await page.getByLabel(/email address/i).fill(adminEmail);
    await page.getByLabel(/password/i).fill(adminPassword);
    await page.screenshot({ path: path.join(screenshotsDir, '06-login-page.png'), fullPage: true });
    await page.getByRole('button', { name: /sign in/i }).click();

    // Navigate to Admin Dashboard
    await expect(page.getByRole('link', { name: /admin dashboard/i })).toBeVisible();
    await page.getByRole('link', { name: /admin dashboard/i }).click();
    await expect(page.getByRole('heading', { name: /admin dashboard/i })).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '07-admin-dashboard.png'), fullPage: true });

    // 2. Create Event
    await page.getByLabel(/event code/i).fill(createdEventCode);
    await page.getByLabel(/event name/i).fill('E2E Jazz Gala');
    await page.getByLabel(/venue/i).fill('Hyderabad Convention');
    await page.getByLabel(/category/i).selectOption('concert');
    await page.getByLabel(/start date & time/i).fill('2027-09-20T19:00');
    await page.getByLabel(/ticket price/i).fill('1250');
    await page.getByLabel(/total seats/i).fill('80');
    await page.screenshot({ path: path.join(screenshotsDir, '08-admin-event-form.png'), fullPage: true });
    await page.getByRole('button', { name: /create event/i }).click();

    await expect(page.getByText(/created event "e2e jazz gala"/i)).toBeVisible();

    // 3. Reject duplicate event code
    await page.getByLabel(/event code/i).fill(createdEventCode);
    await page.getByLabel(/event name/i).fill('Duplicate Attempt');
    await page.getByLabel(/venue/i).fill('Mumbai');
    await page.getByLabel(/start date & time/i).fill('2027-10-01T19:00');
    await page.getByRole('button', { name: /create event/i }).click();
    await expect(page.getByText(/already exists/i)).toBeVisible();

    // 4. Add seats to created event
    const row = page.locator('tr', { hasText: createdEventCode });
    await row.getByRole('button', { name: /\+ seats/i }).click();
    await page.getByLabel(/additional seats/i).fill('20');
    await page.getByRole('button', { name: /confirm add seats/i }).click();
    await expect(page.getByText(/total capacity is now 100/i)).toBeVisible();

    // 5. Update event
    await row.getByRole('button', { name: /edit/i }).click();
    await page.getByLabel(/event name/i).fill('E2E Jazz Gala Updated');
    await page.getByRole('button', { name: /save changes/i }).click();
    await expect(page.getByText(/updated event "e2e jazz gala updated"/i)).toBeVisible();

    // 6. Delete event without confirmed bookings
    const updatedRow = page.locator('tr', { hasText: createdEventCode });
    await updatedRow.getByRole('button', { name: /delete/i }).click();
    await page.getByRole('button', { name: /delete event/i }).click();
    await expect(page.getByText(/deleted event/i)).toBeVisible();
  });

  test('Sold-out booking prevention and responsive layout (320px mobile & 768px tablet)', async ({
    page,
    request,
  }) => {
    // Admin creates a 1-seat event via API for sold-out test
    const adminLogin = await request.post('http://127.0.0.1:4000/api/auth/login', {
      data: { email: adminEmail, password: adminPassword },
    });
    const adminToken = (await adminLogin.json()).data.token as string;
    const oneSeatCode = `E2E-LAST-${uniqueSuffix}`;

    const created = await request.post('http://127.0.0.1:4000/api/events', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        eventCode: oneSeatCode,
        name: 'Last Seat Showcase',
        venue: 'Intimate Studio',
        category: 'theatre',
        startDateTime: '2027-11-15T18:00:00.000Z',
        ticketPrice: 500,
        totalSeats: 1,
      },
    });
    expect(created.status()).toBe(201);
    const eventId = (await created.json()).data.id as string;

    // Book the single seat via API so it becomes sold out
    const bookRes = await request.post(`http://127.0.0.1:4000/api/events/${eventId}/book`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { tickets: 1 },
    });
    expect(bookRes.status()).toBe(201);

    // Verify UI shows Sold Out and disables the button
    await page.goto('/');
    await page.getByLabel(/search event name/i).fill('Last Seat Showcase');
    await page.getByRole('button', { name: /apply filters/i }).click();
    const card = page.locator('article', { hasText: 'Last Seat Showcase' });
    await expect(card).toBeVisible();
    await expect(card.getByRole('button', { name: /sold out/i })).toBeDisabled();

    // Verify responsive layout at 320px mobile and 768px tablet has no horizontal overflow
    await page.setViewportSize({ width: 320, height: 568 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(mobileOverflow).toBe(false);

    await page.setViewportSize({ width: 768, height: 1024 });
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(tabletOverflow).toBe(false);
  });
});
