import { test, expect, Page } from '@playwright/test';
import { CLIENT_NAME } from '../../src/constants';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { DashboardPage } from '../../src/pages/dashboard.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';

function bookingIdFromUrl(page: Page): string {
  const id = page.url().match(/booking-management\/(\d+)\//)?.[1] ?? '';
  expect(id, 'booking id in the URL').not.toBe('');
  return id;
}

/** Opens a booking by job id from the Bookings list and cancels it (No Charge). Logs on failure. */
async function cancelBooking(page: Page, id: string): Promise<void> {
  try {
    await page.locator('#lnkBooking').click();
    const dashboard = new DashboardPage(page);
    await dashboard.prepareClientBookings();
    await dashboard.filterByJobIds(id);
    const details = await dashboard.selectFirstBooking();
    expect(bookingIdFromUrl(page)).toBe(id);
    await details.clickCancelBooking();
  } catch (error) {
    console.error(`Cleanup failed: booking ${id} not cancelled.\n${error}`);
  }
}

// Creates its own booking and duplicates it, so no one else's booking is touched.
// Both bookings are cancelled (No Charge) at the end.
test.describe('Duplicate NDIS Booking', () => {
  test('duplicate an existing NDIS booking successfully', async ({ page }) => {
    const created: string[] = [];
    try {
      await loginAndCreateBooking(page);
      await openNewestBooking(page);
      const original = new BookingDetailsPage(page);
      created.push(bookingIdFromUrl(page));
      const originalDate = await original.getDate();

      const bookingPage = await original.clickDuplicate();
      await bookingPage.clickNextMultipleTimes(6);
      await bookingPage.acceptTermsAndConditions();
      await bookingPage.clickFinish();
      expect(await bookingPage.isBookingCreatedSuccessfully()).toBe(true);

      // The copy is a new job for the same client on the same date.
      await openNewestBooking(page);
      const copyId = bookingIdFromUrl(page);
      expect(copyId, 'the duplicate is a new booking').not.toBe(created[0]);
      created.push(copyId);
      const copy = new BookingDetailsPage(page);
      expect(await copy.getDate()).toBe(originalDate);
      await expect(page.locator("td[data-title='CLIENT']").first()).toContainText(CLIENT_NAME);
    } finally {
      for (const id of created) await cancelBooking(page, id);
    }
  });
});
