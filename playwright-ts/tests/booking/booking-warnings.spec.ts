import { test, expect, Page } from '@playwright/test';
import { env } from '../../src/config/env';
import { BookingPage } from '../../src/pages/booking.page';
import { LoginPage } from '../../src/pages/login.page';
import { generateTwoMonthsFutureDate } from '../../src/utils/test-data';

// Create-booking warnings shown after FINISH, and the online (VRI) appointment step.
// Every warning test clicks BACK, and fails if a booking create request is sent.

async function startBooking(page: Page): Promise<BookingPage> {
  await page.goto(env.appUrl);
  const dashboard = await new LoginPage(page).loginWithDefaultCredentials();
  const booking = await dashboard.clickNewBooking();
  await booking.selectClient('Sarvesh', 'Sarvesh newndis - NDIS');
  await booking.selectAccountHolderOptions();
  await booking.clickNext();
  return booking;
}

/** Records booking create calls so a test can prove nothing was submitted. */
function watchCreates(page: Page): string[] {
  const creates: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/api\/v1\/bookings(\?|$)/.test(r.url())) creates.push(r.url());
  });
  return creates;
}

async function fillToFinish(page: Page, interpreters: number, start: string, end: string): Promise<BookingPage> {
  const booking = await startBooking(page);
  await booking.selectBookingType('btnInterpreter');
  await booking.enterNumberOfInterpreters(interpreters);
  await booking.clickNext();
  await booking.fillAppointmentDate(generateTwoMonthsFutureDate());
  await booking.useProfileAddress();
  await booking.fillStartTime(start);
  await booking.fillEndTime(end);
  await booking.clickNext();
  await booking.selectNatureOfAppointment(0);
  await booking.selectWhatWillBeDiscussed(1);
  await booking.fillNotesForInterpreter('Automation: warning dialog check, not submitted');
  await booking.clickNext();
  await booking.clickNext(); // Auslan User
  await booking.clickNext(); // Preferences
  await expect(page.locator("label[name='tnc']")).toBeVisible();
  await booking.acceptTermsAndConditions();
  return booking;
}

async function expectWarningThenBack(page: Page, booking: BookingPage, title: string): Promise<void> {
  const creates = watchCreates(page);
  await booking.clickFinish();

  const dialog = page.locator('md-dialog-container');
  await expect(dialog.locator('h1')).toHaveText(title);
  await expect(dialog.locator("button[name='noBtn']")).toHaveText('BACK');
  await expect(dialog.locator("button[name='yesBtn']")).toHaveText('CREATE');
  await dialog.locator("button[name='noBtn']").click();

  await expect(dialog).toHaveCount(0);
  // Still on the wizard's last step, ready to FINISH again.
  await expect(page.getByRole('button', { name: 'FINISH' })).toBeVisible();
  await page.waitForTimeout(2000);
  expect(creates, 'BACK must not create a booking').toEqual([]);
}

test.describe('Create booking: warnings after FINISH', () => {
  test('TC01 one interpreter for over 2 hours warns that more professionals may be needed', async ({ page }) => {
    const booking = await fillToFinish(page, 1, '01:30 PM', '04:00 PM');
    await expectWarningThenBack(page, booking, 'Warning: this booking might require more professionals');
  });

  test('TC02 a booking of 12 hours or more shows the Long Booking warning', async ({ page }) => {
    const booking = await fillToFinish(page, 2, '06:00 AM', '06:00 PM');
    await expectWarningThenBack(page, booking, 'Long Booking WARNING');
  });

  test('TC03 a start before 6 AM shows the Non-Standard Hours warning', async ({ page }) => {
    const booking = await fillToFinish(page, 1, '05:00 AM', '05:40 AM');
    await expectWarningThenBack(page, booking, 'NON-STANDARD HOURS WARNING');
  });
});

test.describe('Create booking: online (VRI) appointment step', () => {
  test('TC04 an online booking asks for technical details instead of an address', async ({ page }) => {
    const booking = await startBooking(page);
    await page.locator("button[name='btnVri']").click();
    await booking.selectBookingType('btnInterpreter');
    await booking.enterNumberOfInterpreters(1);
    await booking.clickNext();

    await expect(page.locator("input[name='dpDate']")).toBeVisible();
    await expect(page.getByText(/Online Meeting Platform/).first()).toBeVisible();
    // The address block is [hidden] for online bookings, not removed.
    await expect(page.locator("input[name='searchAddress']")).toBeHidden();
  });

  test('TC05 Next without an online meeting platform is refused', async ({ page }) => {
    const booking = await startBooking(page);
    await page.locator("button[name='btnVri']").click();
    await booking.selectBookingType('btnInterpreter');
    await booking.enterNumberOfInterpreters(1);
    await booking.clickNext();
    await booking.fillAppointmentDate(generateTwoMonthsFutureDate());
    await booking.fillStartTime('01:30 PM');
    await booking.fillEndTime('02:10 PM');

    await page.getByRole('button', { name: /Next/i }).click();

    await booking.expectToast('Please complete all sections on the page.');
    await expect(page.locator("input[name='dpDate']")).toBeVisible();
  });
});
