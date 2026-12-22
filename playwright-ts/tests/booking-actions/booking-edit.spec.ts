import { test, expect, Page } from '@playwright/test';
import { ASSIGNED_MSG, STATUS_ALLOCATED } from '../../src/constants';
import { env } from '../../src/config/env';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { BookingPage } from '../../src/pages/booking.page';
import { InterpreterInvitePage } from '../../src/pages/interpreter-invite.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';
import { testInterpreterNames } from '../../src/utils/test-interpreters';

/** The Time cell of the Job Details table on Booking info, e.g. "01:30 PM - 02:10 PM". */
async function bookingTime(page: Page): Promise<string> {
  const cell = page.locator("td[data-title='TIME'], td[data-title='Time']").first();
  return ((await cell.textContent()) ?? '').replace(/\s+/g, ' ').trim();
}

// Edit wizard on a fresh booking with one interpreter assigned (Allocated).
// The update is never confirmed, so the booking keeps its original details.
// Only our own test interpreters (TEST_INTERPRETER_EMAILS in .env) are assigned.
test.describe.serial('Edit an allocated booking', () => {
  test.skip(!env.testInterpreterEmails.length, 'TEST_INTERPRETER_EMAILS needs at least 1 test interpreter');
  let page: Page;
  let details: BookingDetailsPage;
  let originalTime: string;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    const invitePage: InterpreterInvitePage = await openNewestBooking(page);
    details = new BookingDetailsPage(page);
    await invitePage.setRecommended(true);

    const [interpreter] = await invitePage.availableInterpreters(await testInterpreterNames(page), 1);
    if (!interpreter) throw new Error('No available TEST_INTERPRETER_EMAILS interpreter in the Recommended list');
    await invitePage.assignAndSave([interpreter]);
    await invitePage.expectToast(ASSIGNED_MSG);
    await details.verifyBookingStatus(STATUS_ALLOCATED);
    originalTime = await bookingTime(page);
  });

  test.afterAll(async () => {
    // TC02 ends on the booking-job screen; Cancelled No Charge releases the interpreter.
    // details is unset when beforeAll failed before the booking was opened: nothing to cancel then.
    if (details) {
      await details.clickCancelBooking().catch((error) => {
        console.error(`Cleanup failed: edit-spec booking not cancelled, an interpreter may still be booked.\n${error}`);
      });
    }
    await page?.close();
  });

  test('TC01 the Recurring option is not offered when editing', async () => {
    await details.clickBookingDetails();
    await new BookingPage(page).clickNextTillAppointmentDetailsPage();

    await expect(page.locator("input[name='dpDate']")).toBeVisible();
    await expect(page.locator('#recurring')).toBeHidden();
  });

  test('TC02 changing the start time asks "Important Fields Changed"; Back keeps the booking unchanged', async () => {
    const updates: string[] = [];
    page.on('request', (r) => {
      if (['PUT', 'PATCH'].includes(r.method()) && /\/api\/v1\/bookings\/\d+(\?|$)/.test(r.url())) updates.push(r.url());
    });

    // Start time is one of the "important" fields (with date, nature and address).
    await new BookingPage(page).fillStartTime('01:45 PM');
    await details.navigateToFinishPage();

    const dialog = page.locator('md-dialog-container');
    await expect(dialog.locator('h1')).toHaveText('Important Fields Changed');
    await expect(dialog.locator("button[name='noBtn']")).toHaveText('Back');
    await expect(dialog.locator("button[name='yesBtn']")).toHaveText('Yes');
    await dialog.locator("button[name='noBtn']").click();
    await expect(dialog).toHaveCount(0);

    await page.waitForTimeout(2000);
    expect(updates, 'Back must not send the update').toEqual([]);

    // "Booking info" does not leave the edit form while it has unsaved changes,
    // so reopen the booking from the list to read what was saved.
    await page.locator('#lnkBooking').click();
    await openNewestBooking(page);
    await expect.poll(() => bookingTime(page)).toBe(originalTime);
  });
});
