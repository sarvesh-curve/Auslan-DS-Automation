import { test, expect, Page } from '@playwright/test';
import { env, roleCredentials, RoleKey } from '../../src/config/env';
import { LONG_WAIT } from '../../src/constants';
import { LoginPage } from '../../src/pages/login.page';

/**
 * Role-based access (product pack: 02-auth-and-access permission matrix, 03-navigation).
 * Each role needs its own login (see .env.example); roles without credentials are skipped.
 * Each role signs in once and its tests share that page, so a full run makes one login per role
 * instead of one per test (which could hit the login rate limit).
 * "Blocked" means the screen's own content never renders. The app shows no redirect or message when
 * its route guard refuses, so the final URL is not asserted.
 *
 * Not asserted, because the product pack is unverified or contradicts itself:
 * - Reports for Booking Officer
 * - User Management for Organisational Representative
 */

const BASE = env.appUrl.split('#')[0];
const NEW_BOOKING = '#lnkNewBooking';
const PROFILE_DROPDOWN = '#lnkProfile';

/** Route plus an element that only that screen renders. */
const SCREENS = {
  createBooking: { route: 'booking-management/create-booking', marker: 'h4:has-text("NEW BOOKING")' },
  userManagement: { route: 'user-management', marker: '#user-type' },
  reports: { route: 'reports', marker: "select[name='exportType']" },
};
type Screen = (typeof SCREENS)[keyof typeof SCREENS];

interface RoleRules {
  role: RoleKey;
  label: string;
  canCreateBooking: boolean;
  /** undefined = not asserted */
  canOpenUserManagement?: boolean;
  canOpenReports?: boolean;
}

const ROLES: RoleRules[] = [
  { role: 'ADMIN', label: 'Administrator', canCreateBooking: true, canOpenUserManagement: true, canOpenReports: true },
  { role: 'BOOKING_OFFICER', label: 'Booking Officer', canCreateBooking: true, canOpenUserManagement: true },
  { role: 'INTERPRETER', label: 'Interpreter', canCreateBooking: false, canOpenUserManagement: false, canOpenReports: false },
  { role: 'ORG_REP', label: 'Organisational Representative', canCreateBooking: true, canOpenReports: false },
  { role: 'CLIENT', label: 'Client', canCreateBooking: true, canOpenUserManagement: false, canOpenReports: false },
];

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto(env.appUrl);
  await new LoginPage(page).login(email, password);
  // Login passes through #/dashboard first. Wait for the landing page and header, so later checks
  // neither race that redirect nor pass because the header has not rendered yet.
  await expect(page).toHaveURL(/#\/booking-management/, { timeout: 30_000 });
  await expect(page.locator(PROFILE_DROPDOWN)).toBeVisible();
}

async function expectScreen(page: Page, screen: Screen, allowed: boolean): Promise<void> {
  await page.goto(`${BASE}#/${screen.route}`);
  const marker = page.locator(screen.marker);
  if (allowed) {
    await expect(marker).toBeVisible();
    return;
  }
  // A refused route gives no signal to wait for, so allow time for the screen to (wrongly) render.
  await page.waitForTimeout(LONG_WAIT);
  await expect(marker).toHaveCount(0);
  // Still signed in: the screen is missing because of the role, not because the session ended.
  await expect(page.locator(PROFILE_DROPDOWN)).toBeVisible();
}

for (const rules of ROLES) {
  test.describe(`Role access: ${rules.label}`, () => {
    const creds = roleCredentials(rules.role);
    test.skip(!creds, `${rules.role}_EMAIL / ${rules.role}_PASSWORD not set`);

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      page = await browser.newPage();
      await signIn(page, creds!.email, creds!.password);
    });

    test.afterAll(async () => {
      await page?.close();
    });

    test(`"+ New Booking" is ${rules.canCreateBooking ? 'shown' : 'hidden'}`, async () => {
      await page.goto(`${BASE}#/booking-management`);
      await expect(page.locator(PROFILE_DROPDOWN)).toBeVisible();
      await expect(page.locator(NEW_BOOKING)).toHaveCount(rules.canCreateBooking ? 1 : 0);
    });

    test(`Create booking is ${rules.canCreateBooking ? 'reachable' : 'blocked'} by URL`, async () => {
      await expectScreen(page, SCREENS.createBooking, rules.canCreateBooking);
    });

    if (rules.canOpenUserManagement !== undefined) {
      test(`User Management is ${rules.canOpenUserManagement ? 'reachable' : 'blocked'}`, async () => {
        await expectScreen(page, SCREENS.userManagement, rules.canOpenUserManagement!);
      });
    }

    if (rules.canOpenReports !== undefined) {
      test(`Reports is ${rules.canOpenReports ? 'reachable' : 'blocked'}`, async () => {
        await expectScreen(page, SCREENS.reports, rules.canOpenReports!);
      });
    }
  });
}
