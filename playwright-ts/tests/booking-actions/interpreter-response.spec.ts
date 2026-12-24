import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import { INVITED_MSG, STATUS_ALLOCATED, STATUS_IN_PROGRESS } from '../../src/constants';
import { env } from '../../src/config/env';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { InterpreterInvitePage } from '../../src/pages/interpreter-invite.page';
import { LoginPage } from '../../src/pages/login.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';
import { testInterpreterNames } from '../../src/utils/test-interpreters';

/**
 * Interpreters answering an invitation on job-detail (product pack 04 "Invitation flows",
 * 05 "Interpreter responses").
 *
 * Staff invite two of our own test interpreters (TEST_INTERPRETER_EMAILS) to one fresh booking
 * that needs one interpreter. Each then signs in with TEST_INTERPRETER_PASSWORD: one declines,
 * the other accepts, which fills the slot. The booking is cancelled (No Charge) afterwards.
 */

const STATUS_CHIP = '.job-status span';
const QUESTION = 'DO YOU WANT TO DO THIS JOB?';
const ACCEPT_BTN = 'button.button-accept';
const DECLINE_BTN = 'button.button-decline';

interface Interpreter {
  name: string;
  email: string;
  context?: BrowserContext;
  page?: Page;
}

/** Signs an interpreter in (own browser context, so the staff session stays) and opens the job. */
async function openJobAsInterpreter(browser: Browser, who: Interpreter, bookingId: string): Promise<Page> {
  who.context = await browser.newContext();
  const page = await who.context.newPage();
  await page.goto(env.appUrl);
  await new LoginPage(page).login(who.email, process.env.TEST_INTERPRETER_PASSWORD!);
  await expect(page).toHaveURL(/#\/booking-management/, { timeout: 30_000 });
  const url = new URL(env.appUrl);
  await page.goto(`${url.origin}${url.pathname}#/booking-management/${bookingId}/job-detail`);
  await expect(page.locator(STATUS_CHIP)).toBeVisible();
  who.page = page;
  return page;
}

/** The dialog the green tick / red cross opens ("Accept Booking" / "Decline Booking"). */
function dialog(page: Page) {
  return page.locator('md-dialog-container');
}

test.describe.serial('Interpreter accepts or declines an invitation', () => {
  test.skip(env.testInterpreterEmails.length < 2, 'TEST_INTERPRETER_EMAILS needs at least 2 test interpreters');
  test.skip(!process.env.TEST_INTERPRETER_PASSWORD, 'TEST_INTERPRETER_PASSWORD not set');

  let staff: Page;
  let invitePage: InterpreterInvitePage;
  let details: BookingDetailsPage;
  let bookingId: string;
  let decliner: Interpreter;
  let accepter: Interpreter;

  /** Staff view after the interpreters answered: reopen the booking so the list is refetched. */
  async function reopenAsStaff(): Promise<void> {
    await staff.locator('#lnkBooking').click();
    await expect(staff).toHaveURL(/#\/booking-management/);
    invitePage = await openNewestBooking(staff);
    expect(staff.url()).toContain(`/${bookingId}/`);
    await invitePage.setRecommended(false);
  }

  test.beforeAll(async ({ browser }) => {
    staff = await browser.newPage();
    await loginAndCreateBooking(staff);
    invitePage = await openNewestBooking(staff);
    details = new BookingDetailsPage(staff);
    bookingId = staff.url().match(/booking-management\/(\d+)\//)?.[1] ?? '';
    expect(bookingId, 'booking id in the URL').not.toBe('');
    await invitePage.setRecommended(true);

    const pool = await testInterpreterNames(staff);
    const listed = await invitePage.listedFrom(pool);
    test.skip(listed.length < 2, `Needs 2 TEST_INTERPRETER_EMAILS interpreters in the Recommended list, found ${listed.length}`);
    const picked = await invitePage.availableInterpreters(pool, 2);
    if (picked.length < 2) {
      throw new Error(`Need 2 available test interpreters in the Recommended list, found ${picked.length}: ${picked.join(', ')}`);
    }
    // pool is in TEST_INTERPRETER_EMAILS order, so the same index gives the email.
    const byName = (name: string): Interpreter => ({ name, email: env.testInterpreterEmails[pool.indexOf(name)] });
    [decliner, accepter] = picked.map(byName);

    await invitePage.inviteAndSave([decliner.name, accepter.name]);
    await invitePage.expectToast(INVITED_MSG);
    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
  });

  test.afterAll(async () => {
    await decliner?.context?.close();
    await accepter?.context?.close();
    // Cancelled No Charge archives the allocations, so the interpreter is not left booked
    // in the time slot every suite booking uses.
    if (details) {
      await reopenAsStaff()
        .then(() => details.clickCancelBooking())
        .catch((error) => console.error(`Cleanup failed: booking ${bookingId} not cancelled.\n${error}`));
    }
    await staff?.close();
  });

  test('TC01 an invited interpreter is asked "Do you want to do this job?"', async ({ browser }) => {
    const page = await openJobAsInterpreter(browser, decliner, bookingId);
    await expect(page.locator(STATUS_CHIP)).toHaveText('IN PROGRESS - Invited');
    await expect(page.getByText(QUESTION)).toBeVisible();
    await expect(page.locator(ACCEPT_BTN)).toBeVisible();
    await expect(page.locator(DECLINE_BTN)).toBeVisible();
  });

  test('TC02 "Back to job" on the Accept dialog changes nothing', async () => {
    const page = decliner.page!;
    let answered = false;
    page.on('request', (r) => {
      if (r.method() === 'PUT' && /\/interpreter\/\d+\/(accept|reject|tentative)/.test(r.url())) answered = true;
    });
    await page.locator(ACCEPT_BTN).click();
    await expect(dialog(page)).toContainText('Accept Booking');
    await expect(dialog(page)).toContainText('Do you want to accept the invitation?');
    await dialog(page).getByRole('button', { name: 'Back to job' }).click();
    await expect(dialog(page)).toHaveCount(0);

    await page.reload();
    await expect(page.locator(STATUS_CHIP)).toHaveText('IN PROGRESS - Invited');
    expect(answered, 'no accept/decline was sent').toBe(false);
  });

  test('TC03 declining marks the interpreter Declined', async () => {
    const page = decliner.page!;
    await page.locator(DECLINE_BTN).click();
    await expect(dialog(page)).toContainText('Decline Booking');
    await expect(dialog(page)).toContainText('Do you want to decline the invitation?');
    const sent = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/reject'));
    await dialog(page).getByRole('button', { name: 'Decline', exact: true }).click();
    expect((await sent).ok()).toBe(true);

    await page.reload();
    await expect(page.locator(STATUS_CHIP)).toHaveText('IN PROGRESS - Rejected');

    await reopenAsStaff();
    await expect.poll(() => invitePage.statusIcon(decliner.name)).toBe('declined.svg');
    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
  });

  test('TC04 accepting fills the only slot and the booking becomes Allocated', async ({ browser }) => {
    const page = await openJobAsInterpreter(browser, accepter, bookingId);
    await expect(page.locator(STATUS_CHIP)).toHaveText('IN PROGRESS - Invited');
    await page.locator(ACCEPT_BTN).click();
    await expect(dialog(page)).toContainText('Accept Booking');
    const sent = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/accept'));
    await dialog(page).getByRole('button', { name: 'Accept', exact: true }).click();
    expect((await sent).ok()).toBe(true);

    await page.reload();
    await expect(page.locator(STATUS_CHIP)).toHaveText('ALLOCATED');
    // Accept / decline are only offered while the booking is In Progress.
    await expect(page.getByText(QUESTION)).toHaveCount(0);

    await reopenAsStaff();
    await details.verifyBookingStatus(STATUS_ALLOCATED);
    await expect.poll(() => invitePage.statusIcon(accepter.name)).toBe('accepted.svg');
    await expect(invitePage.slots()).toContainText(accepter.name);
  });
});
