import { test, expect } from '@playwright/test';
import { env } from '../../src/config/env';
import { LoginPage } from '../../src/pages/login.page';

test.describe('Login', () => {
  test('user can login successfully with valid credentials', async ({ page }) => {
    await page.goto(env.appUrl);

    await new LoginPage(page).loginWithDefaultCredentials();

    // Every role lands on the Bookings list (#/dashboard only redirects there).
    await expect(page).toHaveURL(/#\/booking-management/, { timeout: 30_000 });
    await expect(page.locator('#lnkProfile')).toBeVisible();
    await expect(page.locator("button[name='login_user']")).toHaveCount(0);
  });
});
