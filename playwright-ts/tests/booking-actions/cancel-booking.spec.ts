import { test } from '@playwright/test';
import { STATUS_CANCELLED_NO_CHARGE, STATUS_REQUESTED } from '../../src/constants';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';

// Cancels a booking it creates itself, so no one else's booking is touched.
test.describe('Cancel Booking', () => {
  test('cancel a booking and verify Cancelled No Charge status', async ({ page }) => {
    await loginAndCreateBooking(page);
    await openNewestBooking(page);

    const bookingDetailsPage = new BookingDetailsPage(page);
    await bookingDetailsPage.verifyBookingStatus(STATUS_REQUESTED);
    await bookingDetailsPage.clickCancelBooking();
    await bookingDetailsPage.verifyBookingStatus(STATUS_CANCELLED_NO_CHARGE);
  });
});
