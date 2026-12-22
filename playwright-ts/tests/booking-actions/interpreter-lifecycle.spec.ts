import { test, expect, Page } from '@playwright/test';
import {
  ASSIGNED_MSG,
  DECLINED_MSG,
  INVITED_MSG,
  STATUS_ALLOCATED,
  STATUS_IN_PROGRESS,
  STATUS_REQUESTED,
  UNASSIGNED_MSG,
} from '../../src/constants';
import { env } from '../../src/config/env';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { InterpreterInvitePage } from '../../src/pages/interpreter-invite.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';
import { testInterpreterNames } from '../../src/utils/test-interpreters';

// One fresh booking needing one Auslan interpreter, taken through
// invite -> decline -> assign -> unassign. Staged actions are sent on Save.
// Only our own test interpreters (TEST_INTERPRETER_EMAILS in .env) are invited or assigned.
test.describe.serial('Interpreter lifecycle on a booking', () => {
  test.skip(env.testInterpreterEmails.length < 3, 'TEST_INTERPRETER_EMAILS needs at least 3 test interpreters');
  let page: Page;
  let invitePage: InterpreterInvitePage;
  let details: BookingDetailsPage;
  let invitee: string;
  let assignee: string;
  let extra: string;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    invitePage = await openNewestBooking(page);
    details = new BookingDetailsPage(page);
    await invitePage.setRecommended(true);

    const pool = await testInterpreterNames(page);
    // Skip (not fail) while our accounts are not set up: unverified or disabled ones are not listed.
    const listed = await invitePage.listedFrom(pool);
    test.skip(
      listed.length < 3,
      `Needs 3 TEST_INTERPRETER_EMAILS interpreters in the Recommended list, found ${listed.length}`,
    );
    // Listed but greyed out or already related to this booking is a real problem: fail.
    const picked = await invitePage.availableInterpreters(pool, 3);
    if (picked.length < 3) {
      throw new Error(
        `Need 3 available TEST_INTERPRETER_EMAILS interpreters in the Recommended list, found ${picked.length}: ${picked.join(', ')}`,
      );
    }
    [invitee, assignee, extra] = picked;
  });

  test.afterAll(async () => {
    // Cancelled No Charge unassigns everyone, so a failed run does not leave an
    // interpreter "booked" for the shared time slot the suite uses.
    // details is unset when beforeAll failed before the booking was opened: nothing to cancel then.
    if (details) {
      await details.clickCancelBooking().catch((error) => {
        console.error(`Cleanup failed: lifecycle booking not cancelled, an interpreter may still be booked.\n${error}`);
      });
    }
    await page?.close();
  });

  test('TC01 Save stays disabled until an action is staged', async () => {
    await details.verifyBookingStatus(STATUS_REQUESTED);
    expect(await invitePage.isSaveEnabled()).toBe(false);
  });

  test('TC02 invite then Save moves the booking to In Progress', async () => {
    await invitePage.inviteAndSave([invitee]);
    await invitePage.expectToast(INVITED_MSG);

    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
    await expect.poll(() => invitePage.statusIcon(invitee)).toBe('invited.svg');
  });

  test('TC03 declining the invited interpreter marks them Declined', async () => {
    await invitePage.declineAndSave([invitee]);
    await invitePage.expectToast(DECLINED_MSG);

    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
    await expect.poll(() => invitePage.statusIcon(invitee)).toBe('declined.svg');
  });

  test('TC04 assigning fills the only slot and moves the booking to Allocated', async () => {
    await invitePage.assignAndSave([assignee]);
    await invitePage.expectToast(ASSIGNED_MSG);

    await details.verifyBookingStatus(STATUS_ALLOCATED);
    await expect.poll(() => invitePage.statusIcon(assignee)).toBe('accepted.svg');
    await expect(invitePage.slots()).toContainText(assignee);
    await expect(page.locator("button[name='unassingBtn_1']:visible")).toBeVisible();
  });

  test('TC05 with no open slot, ticking another interpreter offers Auto Invite, not Assign', async () => {
    await invitePage.selectInterpreters([extra]);

    await expect.poll(() => invitePage.isAutoInviteVisible()).toBe(true);
    expect(await invitePage.isAssignVisible()).toBe(false);

    await invitePage.selectInterpreters([extra]); // untick so nothing stays staged
  });

  test('TC06 unassigning frees the slot and moves the booking back to In Progress', async () => {
    await invitePage.unassignSlotAndSave(1);
    await invitePage.expectToast(UNASSIGNED_MSG);

    await details.verifyBookingStatus(STATUS_IN_PROGRESS);
    // The slot block only renders while someone is accepted; it goes once the
    // booking is refetched (seen to take over 15 s on canary).
    await expect(invitePage.slots()).toHaveCount(0, { timeout: 45_000 });
    await expect.poll(() => invitePage.statusIcon(assignee)).toBe('');
  });
});
