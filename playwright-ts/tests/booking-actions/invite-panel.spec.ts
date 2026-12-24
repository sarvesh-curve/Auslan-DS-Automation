import { test, expect, Page } from '@playwright/test';
import { INVITED_MSG } from '../../src/constants';
import { env } from '../../src/config/env';
import { BookingDetailsPage } from '../../src/pages/booking-details.page';
import { InterpreterInvitePage } from '../../src/pages/interpreter-invite.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';
import { testInterpreterNames } from '../../src/utils/test-interpreters';

/**
 * Invite Interpreters panel controls not covered by the lifecycle spec (product pack 05):
 * Calculate Distance and the booking History table.
 * One fresh booking; only our own test interpreters (TEST_INTERPRETER_EMAILS) are ticked or invited.
 * The booking is cancelled (No Charge) afterwards.
 */

const CALC_BTN = "button[name='calculateDistanceBtn']";
const ALERT_TITLE = 'Calculate Distance Alert';
const ALERT_MSG = 'The Distance will be calculated only for Interpreters with valid Address.';
const DONE_TITLE = 'Calculate Distance Confirmation';
const DONE_MSG = 'Calculating distance for the selected interpreters has been completed';

test.describe.serial('Invite panel: Calculate Distance and History', () => {
  test.skip(env.testInterpreterEmails.length < 2, 'TEST_INTERPRETER_EMAILS needs at least 2 test interpreters');

  let page: Page;
  let invitePage: InterpreterInvitePage;
  let details: BookingDetailsPage;
  let measured: string;
  let invitee: string;

  const dialog = () => page.locator('md-dialog-container');

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    invitePage = await openNewestBooking(page);
    details = new BookingDetailsPage(page);
    await invitePage.setRecommended(true);

    const pool = await testInterpreterNames(page);
    const listed = await invitePage.listedFrom(pool);
    test.skip(listed.length < 2, `Needs 2 TEST_INTERPRETER_EMAILS interpreters in the Recommended list, found ${listed.length}`);
    const picked = await invitePage.availableInterpreters(pool, 2);
    if (picked.length < 2) {
      throw new Error(`Need 2 available test interpreters in the Recommended list, found ${picked.length}: ${picked.join(', ')}`);
    }
    [measured, invitee] = picked;
  });

  test.afterAll(async () => {
    if (details) {
      await details.clickCancelBooking().catch((error) => {
        console.error(`Cleanup failed: invite-panel booking not cancelled.\n${error}`);
      });
    }
    await page?.close();
  });

  test('TC01 History starts with the booking being created', async () => {
    await expect(page.locator('#changes-history thead')).toContainText('Date and Time');
    const created = invitePage.historyRows().filter({ hasText: 'Booking' }).filter({ hasText: 'Created by' });
    await expect(created.first()).toBeVisible();
  });

  test('TC02 Calculate Distance does nothing until an interpreter is ticked', async () => {
    await expect(page.locator(CALC_BTN)).toHaveClass(/half-opacity/);
    await page.locator(CALC_BTN).click();
    await page.waitForTimeout(1500);
    await expect(dialog()).toHaveCount(0);
  });

  test('TC03 Calculate Distance warns, calculates, and fills the Km column', async () => {
    await invitePage.selectInterpreters([measured]);
    await expect(page.locator(CALC_BTN)).toHaveClass(/full-opacity/);
    await page.locator(CALC_BTN).click();

    await expect(dialog()).toContainText(ALERT_TITLE);
    await expect(dialog()).toContainText(ALERT_MSG);
    const calculated = page.waitForResponse((r) => r.url().includes('calculate_distance') && r.request().method() !== 'GET');
    await dialog().getByRole('button', { name: 'Ok' }).click();
    expect((await calculated).status()).toBe(200);

    await expect(dialog()).toContainText(DONE_TITLE);
    await expect(dialog()).toContainText(DONE_MSG);
    await dialog().getByRole('button', { name: 'Ok' }).click();
    await expect(dialog()).toHaveCount(0);

    // The list is refetched and the selection cleared.
    await invitePage.waitForList();
    await expect.poll(() => invitePage.distance(measured)).toMatch(/^\d+(\.\d+)?$/);
    expect(await invitePage.isSaveEnabled()).toBe(false);
  });

  test('TC04 an invite adds an "Invitation - <name>" row with State Invited to History', async () => {
    await invitePage.inviteAndSave([invitee]);
    await invitePage.expectToast(INVITED_MSG);
    await page.reload();
    const row = invitePage.historyRows().filter({ hasText: `Invitation - ${invitee}` });
    await expect(row.first()).toBeVisible({ timeout: 30_000 });
    await expect(row.first()).toContainText('Created by');
    await expect(row.first()).toContainText('State: Invited');
  });
});
