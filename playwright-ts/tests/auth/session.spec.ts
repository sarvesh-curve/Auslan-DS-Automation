import { test, expect, Page } from '@playwright/test';
import { env } from '../../src/config/env';
import { DashboardPage } from '../../src/pages/dashboard.page';
import { LoginPage } from '../../src/pages/login.page';

// Session behaviour as Administrator. Nothing here changes the account:
// - reset uses an email that is not registered,
// - the screen lock is only unlocked with the right password (failed attempts
//   accumulate on the shared account and 5 lock it for 30 minutes),
// - the change-password form is never submitted.

const RESET_MSG =
  'If the email address matches a valid account, you will receive an email with further instructions';

/**
 * The login URL with a test flag. The app reads flags from everything after the
 * first "?" in the whole URL, so the flag goes after the hash route
 * (#/authenticate/logout?screen-guard-test). It is read once at page load.
 */
function appUrlWithFlag(flag: string): string {
  const url = new URL(env.appUrl);
  return `${url.origin}${url.pathname}#/authenticate/logout?${flag}`;
}

function appRoute(hash: string): string {
  const url = new URL(env.appUrl);
  return `${url.origin}${url.pathname}${hash}`;
}

async function logout(page: Page): Promise<void> {
  await page.locator('#lnkProfile').click();
  await page.locator('#lnkLogout').click();
  await expect(page.locator("button[name='login_user']")).toBeVisible();
}

test.describe('Session', () => {
  test('TC01 reset password shows the same message for an unregistered email', async ({ page }) => {
    await page.goto(env.appUrl);
    await page.locator("[name='lnkResetPass']").click();
    await expect(page).toHaveURL(/#\/reset/);

    await page.locator("input[name='email']").fill(`qa-not-registered-${Date.now()}@example.com`);
    await page.locator("button[name='reset_user']").click();

    await new LoginPage(page).expectToast(RESET_MSG);
  });

  test.describe('screen lock (?screen-guard-test locks after 5 s idle)', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(appUrlWithFlag('screen-guard-test'));
      await new LoginPage(page).loginWithDefaultCredentials();
      await expect(page.locator('#lnkBooking')).toBeVisible();
      // No mouse or key activity from here, so the guard locks the screen.
      await expect(page.getByRole('heading', { name: 'Screen Locked' })).toBeVisible({ timeout: 30_000 });
    });

    test('TC02 the right password unlocks the screen', async ({ page }) => {
      await page.getByPlaceholder('Enter your password').fill(env.testPassword);
      await page.getByRole('button', { name: 'Unlock' }).click();

      await expect(page.getByRole('heading', { name: 'Screen Locked' })).toBeHidden();
      await expect(page.locator('#lnkBooking')).toBeVisible();
    });

    test('TC03 refreshing while locked signs the user out', async ({ page }) => {
      await page.reload();

      await expect(page).toHaveURL(/#\/authenticate/);
      await expect(page.locator("button[name='login_user']")).toBeVisible();
      await expect(page.locator('#lnkBooking')).toHaveCount(0);
    });
  });

  test.describe('return to the requested page after login', () => {
    let bookingId: string;

    test.beforeEach(async ({ page }) => {
      await page.goto(env.appUrl);
      const dashboard: DashboardPage = await new LoginPage(page).loginWithDefaultCredentials();
      await dashboard.prepareClientBookings();
      [bookingId] = await dashboard.jobIds();
      await logout(page);
    });

    test('TC04 a job-detail link opened while signed out is honoured after login', async ({ page }) => {
      await page.goto(appRoute(`#/booking-management/${bookingId}/job-detail`));
      await expect(page).toHaveURL(/#\/authenticate\?returnUrl=/);

      await new LoginPage(page).loginWithDefaultCredentials();

      await expect(page).toHaveURL(new RegExp(`#/booking-management/${bookingId}/job-detail`));
    });

    test('TC05 a booking-job link opened while signed out lands on the bookings list instead', async ({ page }) => {
      await page.goto(appRoute(`#/booking-management/${bookingId}/booking-job`));
      await expect(page).toHaveURL(/#\/authenticate\?returnUrl=/);

      await new LoginPage(page).loginWithDefaultCredentials();

      await expect(page).toHaveURL(/#\/booking-management(\?.*)?$/);
    });
  });

  test.describe('change password form (never submitted)', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(env.appUrl);
      await new LoginPage(page).loginWithDefaultCredentials();
      await expect(page.locator('#lnkBooking')).toBeVisible();
      await page.goto(appRoute('#/user-management/secure_pass'));
      await expect(page.locator('#curr_pass')).toBeVisible();
    });

    test('TC06 SAVE stays disabled when the new password equals the current one', async ({ page }) => {
      await page.locator('#curr_pass').fill(env.testPassword);
      await page.locator('#pass').fill(env.testPassword);
      await page.locator('#certainPassword').fill(env.testPassword);

      await expect(page.locator("button[name='edit_password']")).toBeDisabled();
    });

    test('TC07 a different confirmation shows "Password does not match"', async ({ page }) => {
      await page.locator('#curr_pass').fill(env.testPassword);
      await page.locator('#pass').fill('Qz7!mKp2#tWv');
      await page.locator('#certainPassword').fill('Qz7!mKp2#tWx');
      await page.locator('#certainPassword').blur();

      await expect(page.getByText('Password does not match')).toBeVisible();
      await expect(page.locator("button[name='edit_password']")).toBeDisabled();
    });
  });
});
