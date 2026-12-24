import { test, expect } from '@playwright/test';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';
import { generateFutureDate, generateTwoMonthsFutureDate } from '../../src/utils/test-data';

const MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

/** "Tue Feb 23rd 27"-style Date cell to dd/MM/yyyy. */
function toDdMmYyyy(cell: string): string {
  const match = cell.replace(/(\d+)(st|nd|rd|th)/, '$1').trim().match(/\w+\s+(\w+)\s+(\d+)\s+(\d+)/);
  expect(match, `unexpected Date cell "${cell}"`).toBeTruthy();
  const pad = (n: number) => String(n).padStart(2, '0');
  let year = Number(match![3]);
  if (year < 100) year += 2000;
  return `${pad(Number(match![2]))}/${pad(MONTHS[match![1]] + 1)}/${year}`;
}

// Creates its own booking (so no one else's booking is edited), moves it three days later,
// then cancels it (No Charge).
test.describe('Update Appointment Date', () => {
  test('update appointment date for an existing booking', async ({ page }) => {
    const originalDate = generateTwoMonthsFutureDate();
    const newDate = generateFutureDate(2, 3);

    await loginAndCreateBooking(page);
    await openNewestBooking(page);
    const details = new BookingDetailsPage(page);
    const bookingId = page.url().match(/booking-management\/(\d+)\//)?.[1] ?? '';
    expect(bookingId, 'booking id in the URL').not.toBe('');

    try {
      expect(toDdMmYyyy(await details.getDate())).toBe(originalDate);

      await details.clickBookingDetails();
      await details.updateAppointmentDate(newDate);
      await details.navigateToFinishPage();

      expect((await details.getJobNumber()).trim()).toContain(bookingId);
      await expect.poll(async () => toDdMmYyyy(await details.getDate())).toBe(newDate);
    } finally {
      await details.clickCancelBooking().catch((error) => {
        console.error(`Cleanup failed: booking ${bookingId} not cancelled.\n${error}`);
      });
    }
  });
});
