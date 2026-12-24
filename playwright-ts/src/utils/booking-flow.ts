import { expect, Page } from '@playwright/test';
import { env } from '../config/env';
import { DashboardPage } from '../pages/dashboard.page';
import { InterpreterInvitePage } from '../pages/interpreter-invite.page';
import { LoginPage } from '../pages/login.page';
import { generateTwoMonthsFutureDate } from './test-data';

/** Logs in and creates a fresh NDIS interpreter booking; returns the dashboard. */
export async function loginAndCreateBooking(page: Page): Promise<DashboardPage> {
  await page.goto(env.appUrl);
  const dashboardPage = await new LoginPage(page).loginWithDefaultCredentials();
  const bookingPage = await dashboardPage.clickNewBooking();

  await bookingPage.selectClient('Sarvesh', 'Sarvesh newndis - NDIS');
  await bookingPage.selectAccountHolderOptions();
  await bookingPage.clickNext();
  await bookingPage.completeInterpreterBookingFlow(generateTwoMonthsFutureDate());
  // Auslan User page, then Preferences page
  await bookingPage.clickNext();
  await bookingPage.clickNext();
  await bookingPage.acceptTermsAndConditions();
  await bookingPage.clickFinish();
  expect(await bookingPage.isBookingCreatedSuccessfully()).toBe(true);
  return dashboardPage;
}

async function jobNumbers(page: Page): Promise<number[]> {
  const cells = await page.locator('tbody tr td:nth-child(2)').allInnerTexts();
  return cells.map((c) => parseInt(c.trim(), 10)).filter((n) => !Number.isNaN(n));
}

/** Rows whose job cell isn't numeric are skipped above; fail clearly if that leaves nothing. */
async function requireJobNumbers(page: Page): Promise<number[]> {
  const ids = await jobNumbers(page);
  if (!ids.length) {
    throw new Error('No bookings with a numeric job number found for the suite client');
  }
  return ids;
}

/**
 * The list opens sorted by start time, and many suite bookings share a start
 * time, so the first rows can look "newest first" by chance. Always sort by the
 * Job header (it toggles asc/desc and the choice survives in-app navigation)
 * until the list was fetched with sort=job&direction=desc and is descending.
 */
export async function sortJobsDescending(page: Page): Promise<void> {
  const header = page.getByText('Job', { exact: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    const oldRow = await page.locator('tbody tr').first().elementHandle();
    const refreshed = page.waitForResponse(
      (r) => r.url().includes('/api/v1/bookings') && r.url().includes('sort=job') && r.ok(),
    );
    await header.click();
    const response = await refreshed;
    // The table is re-rendered from the response: wait for the old rows to go, then for the new ones.
    if (oldRow) await page.waitForFunction((el) => !el.isConnected, oldRow);
    await page.locator('tbody tr').first().waitFor();
    if (!response.url().includes('direction=desc')) continue;
    const ids = await requireJobNumbers(page);
    if (ids.every((id, i) => i === 0 || ids[i - 1] > id)) return;
  }
  throw new Error('Could not sort bookings by newest job first');
}

/** Opens the newest booking for the suite client (global DSQ so all interpreters list). */
export async function openNewestBooking(page: Page): Promise<InterpreterInvitePage> {
  const dashboardPage = new DashboardPage(page);
  await dashboardPage.prepareClientBookings();
  await sortJobsDescending(page);
  await dashboardPage.selectFirstBooking();
  return new InterpreterInvitePage(page).waitForList();
}
