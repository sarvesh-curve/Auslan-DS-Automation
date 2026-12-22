import { test, expect, Page } from '@playwright/test';
import {
  MISSING_FIELDS_MSG,
  STATUS_CANCELLED_CHARGEABLE,
  STATUS_IN_PROGRESS,
  STATUS_REQUESTED,
  STATUS_UNABLE_TO_SERVICE,
  transitionedMsg,
} from '../../src/constants';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';

// One fresh booking two months out, taken through the cancel dialogs,
// Cancelled Chargeable, Unable to Service and Undo cancel.
// Undo always sends in_progress, which the API allows without interpreters.
test.describe.serial('Cancel, Unable to Service and Undo', () => {
  let page: Page;
  let details: BookingDetailsPage;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    await openNewestBooking(page);
    details = new BookingDetailsPage(page);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('TC01 "Back to job" closes the confirm and leaves the booking unchanged', async () => {
    await details.verifyBookingStatus(STATUS_REQUESTED);

    await details.openCancelDialog();
    await details.backToJob();

    await details.verifyBookingStatus(STATUS_REQUESTED);
    await expect(details.cancelBookingButton()).toBeVisible();
  });

  // The hint follows the venue state: VIC/TAS/SA/WA use the 48-hour rule,
  // other states 24 hours. The suite books in Clarinda VIC.
  test('TC02 the reason dialog recommends No Charge for a VIC booking more than 48 hours away', async () => {
    await details.openCancelDialog();
    await details.confirmCancelJob();

    await expect(details.dialogMessage()).toHaveText(
      /We recommend to cancel this\s+booking as Cancelled No Charge since the start date is not within 48 hours\./,
    );
  });

  test('TC03 choosing a cancellation type with no reason is refused', async () => {
    await details.clickCancellationType(true);

    await details.expectToast(MISSING_FIELDS_MSG);
    expect(await details.isReasonDialogOpen()).toBe(true);
    await details.verifyBookingStatus(STATUS_REQUESTED);
  });

  test('TC04 Cancelled Chargeable with an "other" reason cancels the booking', async () => {
    await details.chooseCancelReason('other', 'Automation: client asked to cancel');
    await details.submitCancellation(true);

    await details.expectToast(transitionedMsg('Cancelled with Charge'));
    await details.verifyBookingStatus(STATUS_CANCELLED_CHARGEABLE);
    await expect(details.undoCancelButton()).toBeVisible();
    await expect(details.cancelBookingButton()).toHaveCount(0);
  });

  test('TC05 Undo cancel moves a Cancelled Chargeable booking to In Progress', async () => {
    await details.undoCancel();

    await details.expectToast(transitionedMsg(STATUS_IN_PROGRESS));
    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
    await expect(details.undoCancelButton()).toHaveCount(0);
  });

  test('TC06 Unable to Service marks the booking Unable To Service', async () => {
    await details.markUnableToService();

    await details.expectToast(transitionedMsg('Unable to Service'));
    await details.verifyBookingStatus(STATUS_UNABLE_TO_SERVICE);
    await expect(details.undoCancelButton()).toBeVisible();
  });

  test('TC07 Undo cancel moves an Unable To Service booking to In Progress', async () => {
    await details.undoCancel();

    await details.expectToast(transitionedMsg(STATUS_IN_PROGRESS));
    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
  });
});
