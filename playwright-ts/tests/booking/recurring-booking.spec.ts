import { test, expect } from '@playwright/test';
import { env } from '../../src/config/env';
import { LoginPage } from '../../src/pages/login.page';
import { sortJobsDescending } from '../../src/utils/booking-flow';
import {
  generateTwoMonthsFifteenDaysFutureDate,
  generateTwoMonthsFutureDate,
} from '../../src/utils/test-data';

// Recurring defaults to Weekly (web booking.entity.ts). A start date and an end date 15 days
// later give occurrences on day 0, 7 and 14: three bookings sharing one link id.
const EXPECTED_OCCURRENCES = 3;

test.describe('Recurring Booking', () => {
  test('create a recurring NDIS booking and verify linked bookings', async ({
    page,
  }) => {
    await page.goto(env.appUrl);

    const loginPage = new LoginPage(page);
    const dashboardPage = await loginPage.loginWithDefaultCredentials();
    const bookingPage = await dashboardPage.clickNewBooking();

    await bookingPage.selectClient('Sarvesh', 'Sarvesh newndis - NDIS');
    await bookingPage.selectAccountHolderOptions();
    await bookingPage.clickNext();

    await bookingPage.selectBookingType('btnInterpreter');
    await bookingPage.enterNumberOfInterpreters(1);
    await bookingPage.clickNext();

    const appointmentDate = generateTwoMonthsFutureDate();
    await bookingPage.fillAppointmentDate(appointmentDate);
    await bookingPage.useProfileAddress();
    await bookingPage.fillStartTime('01:30 PM');
    await bookingPage.fillEndTime('02:10 PM');
    await bookingPage.selectRecurringBtn();
    await bookingPage.enterRecurringEndDate(generateTwoMonthsFifteenDaysFutureDate());
    await bookingPage.clickNext();

    await bookingPage.selectNatureOfAppointment(0);
    await bookingPage.selectWhatWillBeDiscussed(1);
    await bookingPage.fillNotesForInterpreter('No notes for interpreter');
    await bookingPage.clickNext();
    await bookingPage.clickNext();
    await bookingPage.clickNext();

    await bookingPage.acceptTermsAndConditions();
    await bookingPage.clickFinish();

    expect(await bookingPage.isBookingCreatedSuccessfully()).toBe(true);

    // The newest job is the last occurrence of this series; its link id groups the series.
    await dashboardPage.prepareClientBookings();
    await sortJobsDescending(page);
    const link = page.locator('tbody tr').first().locator('td.bookingID span.linkId a');
    await expect(link, 'the new booking has a link id').toHaveCount(1);
    const linkId = (await link.innerText()).trim();

    const filtered = page.waitForResponse(
      (r) => decodeURIComponent(r.url()).includes(`filter[booking_ids]=${linkId}`) && r.ok(),
    );
    await link.click();
    await filtered;

    await expect
      .poll(async () => (await dashboardPage.columnValues('Job')).length)
      .toBe(EXPECTED_OCCURRENCES);
    const jobs = await dashboardPage.columnValues('Job');
    expect(jobs.every((job) => job.includes(linkId)), `every row carries link id ${linkId}`).toBe(true);
    // Each occurrence is on its own day.
    const dates = await dashboardPage.columnValues('Date');
    expect(new Set(dates).size).toBe(EXPECTED_OCCURRENCES);
  });
});
