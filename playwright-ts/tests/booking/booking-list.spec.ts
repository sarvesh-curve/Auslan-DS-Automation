import { test, expect } from '@playwright/test';
import { env } from '../../src/config/env';
import { STATUS_REQUESTED } from '../../src/constants';
import { DashboardPage } from '../../src/pages/dashboard.page';
import { LoginPage } from '../../src/pages/login.page';

// Bookings list as Administrator. Read-only: nothing is created or changed.
// Most tests narrow the list to the suite client first (global DSQ, client name).

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test.describe('Bookings list', () => {
  let dashboard: DashboardPage;

  test('TC01 opens with Date From = today, sorted by start time ascending', async ({ page }) => {
    await page.goto(env.appUrl);
    const firstLoad = page.waitForRequest((r) => r.url().includes('/api/v1/bookings?'));
    dashboard = await new LoginPage(page).loginWithDefaultCredentials();
    const url = decodeURIComponent((await firstLoad).url());

    expect(url).toContain(`filter[date_from]=${localToday()}`);
    expect(url).toContain('sort=start_time');
    expect(url).toContain('direction=asc');
    await expect(page.locator("input[name='date_from']")).toHaveValue(localToday());
  });

  test.describe('filters and paging', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(env.appUrl);
      dashboard = await new LoginPage(page).loginWithDefaultCredentials();
      await dashboard.prepareClientBookings();
    });

    test('TC02 filtering by job number shows only that booking', async () => {
      const [first] = await dashboard.jobIds();
      await dashboard.filterByJobIds(first);

      await expect.poll(() => dashboard.jobIds()).toEqual([first]);
    });

    test('TC03 filtering by state Requested shows only Requested bookings', async () => {
      await dashboard.selectBookingStatus(STATUS_REQUESTED);

      await expect
        .poll(async () => {
          const states = await dashboard.columnValues('State');
          return states.length > 0 && states.every((s) => /^requested$/i.test(s));
        })
        .toBe(true);
    });

    test('TC04 filtering by method On Site shows only On Site bookings', async () => {
      await dashboard.filterByMethod('On Site');

      const methods = await dashboard.columnValues('Method');
      expect(methods.length).toBeGreaterThan(0);
      expect(methods.every((m) => m === 'On Site')).toBe(true);
    });

    test('TC05 clicking a link id shows only bookings with that link id', async ({ page }) => {
      const hasLinked = (await page.locator('td.bookingID span.linkId a').count()) > 0;
      test.skip(!hasLinked, 'No linked booking on the first page for the suite client');

      // Not clickFirstBookingLinkId(): it expects the "Displaying" text, which is
      // hidden when the linked group is small.
      const link = page.locator('td.bookingID span.linkId a').first();
      const linkId = (await link.innerText()).trim();
      const refreshed = page.waitForResponse(
        (r) => decodeURIComponent(r.url()).includes(`filter[booking_ids]=${linkId}`) && r.ok(),
      );
      await link.click();
      await refreshed;

      await expect
        .poll(async () => {
          const jobs = await dashboard.columnValues('Job');
          return jobs.length > 0 && jobs.every((j) => j.includes(linkId));
        })
        .toBe(true);
    });

    test('TC06 page size 20 shows up to 20 rows and updates the "Displaying" text', async ({ page }) => {
      const sizeButton = page.locator('.pagination .dropup .dropbtn');
      test.skip(!(await sizeButton.isVisible()), 'Page-size control is hidden (too few bookings)');

      await dashboard.setPageSize('20');

      const rows = await page.locator('tbody tr').count();
      expect(rows).toBeGreaterThan(0);
      expect(rows).toBeLessThanOrEqual(20);
      const text = ((await dashboard.displayText().textContent()) ?? '').replace(/\s+/g, ' ').trim();
      const match = text.match(/^Displaying 1 - (\d+) of (\d+) Bookings?$/);
      expect(match, `unexpected text "${text}"`).not.toBeNull();
      const [shown, total] = [Number(match![1]), Number(match![2])];
      expect(shown).toBe(rows);
      expect(shown).toBe(Math.min(20, total));
    });

    test('TC07 an Administrator opening a Requested booking lands on the booking-job screen', async ({ page }) => {
      await dashboard.selectBookingStatus(STATUS_REQUESTED);
      await expect
        .poll(async () => (await dashboard.columnValues('State')).every((s) => /^requested$/i.test(s)))
        .toBe(true);

      await dashboard.selectFirstBooking();

      await expect(page).toHaveURL(/#\/booking-management\/\d+\/booking-job/);
    });
  });
});
