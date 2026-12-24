import { test, expect, Page, Request } from '@playwright/test';
import { env, roleCredentials } from '../../src/config/env';
import { MISSING_FIELDS_MSG } from '../../src/constants';
import { DashboardPage } from '../../src/pages/dashboard.page';
import { LoginPage } from '../../src/pages/login.page';
import { UserManagementPage } from '../../src/pages/user-management.page';

/**
 * User Management (#/user-management), product pack 07-user-management-ui.
 *
 * Nothing here creates, edits or deletes a user:
 * - the list checks only read (filters, search, page size),
 * - row actions are only listed, never clicked, and only on our own test interpreter,
 * - the create form is filled with invalid data and submitted only where the app refuses
 *   before calling the API. Every form test fails if the page sends any POST to the API.
 *
 * Each role signs in once and its tests share the page, to stay under the login rate limit.
 */

const COL = { type: 2, status: 6 } as const;

const ADMIN_NEW_USER_MENU = [
  'Organisation',
  'Interpreter',
  'Administrator',
  'Booking Officer',
  'Accountant',
  'NDIS Client',
  'Over65 Client',
];
const BO_NEW_USER_MENU = ['Organisation', 'Interpreter', 'Booking Officer', 'Accountant', 'NDIS Client', 'Over65 Client'];

const TERMS_MSG = 'Kindly accept Terms and Conditions';
const NAME_MSG = 'Minimum 2 characters required.';
const PASSWORD_MSG = 'Password does not meet requirements';
const CONFIRM_MSG = 'Password does not match';
const EMAIL_MSG = 'Email is required';
const MOBILE_LENGTH_MSG = 'Minimum 10 digits required.';
const MOBILE_DIGITS_MSG = 'Enter digits only.';

const VALID_PASSWORD = 'Zq9!kLm2x';

/** Each breaks exactly one rule of the password policy (shared/validators in the web app). */
const BAD_PASSWORDS: [rule: string, password: string][] = [
  ['shorter than 8 characters', 'Zq9!kL'],
  ['no uppercase letter', 'zq9!klm2x'],
  ['no lowercase letter', 'ZQ9!KLM2X'],
  ['no number', 'Zq#!kLmax'],
  ['no special character', 'Zq9tkLm2x'],
  ['a space', 'Zq9! kLm2'],
  ['the word "password"', 'Zq9!Password'],
  ['a 3-character sequence', 'Zq9!abcL2'],
  ['3 repeated characters', 'Zq9!kkkL2'],
];

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto(env.appUrl);
  await new LoginPage(page).login(email, password);
  await expect(page).toHaveURL(/#\/booking-management/, { timeout: 30_000 });
  await expect(page.locator('#lnkProfile')).toBeVisible();
  // The users list is filtered by the header region (QLD/NSW/ALL); our test accounts are in VIC.
  await new DashboardPage(page).selectGlobalDSQService();
}

/** Fails the test if the page sends a POST to the API (a user would have been created). */
function guardAgainstPosts(page: Page): () => void {
  const posts: string[] = [];
  const onRequest = (req: Request): void => {
    if (req.method() === 'POST' && req.url().includes('/api/v1/')) posts.push(req.url());
  };
  page.on('request', onRequest);
  return () => {
    page.off('request', onRequest);
    expect(posts, 'the form must not send anything to the API').toEqual([]);
  };
}

/** Fill a field, then click the heading so the field counts as touched. */
async function fillAndLeave(page: Page, selector: string, value: string): Promise<void> {
  await page.locator(selector).fill(value);
  await page.locator('#page-signup-organisation h1').click();
}

test.describe('User Management: Administrator', () => {
  const creds = roleCredentials('ADMIN') ?? { email: env.testEmail, password: env.testPassword };
  const interpreterEmail = env.testInterpreterEmails[0];

  let page: Page;
  let users: UserManagementPage;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await signIn(page, creds.email, creds.password);
    users = new UserManagementPage(page);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test.describe('list', () => {
    test.beforeEach(async () => {
      await users.open();
      await users.resetFilters();
    });

    test('TC01 shows the columns and 10 users per page by default', async () => {
      const headers = (await page.locator('section.users thead th > span').allInnerTexts()).map((t) => t.trim());
      expect(headers).toEqual(['First Name', 'Last Name', 'Type', 'Organisation', 'Email', 'Mobile', 'Status', 'Actions']);
      await expect(users.displayText()).toHaveText(/Displaying 1 - 10 of \d+ Users/);
      await expect(users.rows()).toHaveCount(10);
    });

    test('TC02 page size 20 shows 20 rows', async () => {
      await users.setPageSize('20');
      await expect(users.displayText()).toHaveText(/Displaying 1 - 20 of \d+ Users/);
      await expect(users.rows()).toHaveCount(20);
      // The choice is kept in localStorage; put it back for the other tests.
      await users.setPageSize('10');
    });

    test('TC03 Type filter lists every user type, and Interpreter shows only interpreters', async () => {
      expect(await users.headerDropdownOptions('user-type')).toEqual([
        'All',
        'Accountant',
        'Administrator',
        'Booking Officer',
        'Individual Client',
        'Over65 Client',
        'NDIS Client',
        'Interpreter',
        'Organisational Representative',
      ]);
      await users.filterByType('Interpreter');
      const types = await users.columnTexts(COL.type);
      expect(types.length).toBeGreaterThan(0);
      expect(new Set(types)).toEqual(new Set(['Interpreter']));
    });

    test('TC04 Status filter Disabled shows only disabled users', async () => {
      expect(await users.headerDropdownOptions('user-status')).toEqual(['All', 'Active', 'Disabled', 'Unverified']);
      await users.filterByStatus('Disabled');
      const statuses = await users.columnTexts(COL.status);
      expect(statuses.length).toBeGreaterThan(0);
      expect(new Set(statuses)).toEqual(new Set(['Disabled']));
    });

    test('TC05 search finds our test interpreter', async () => {
      test.skip(!interpreterEmail, 'TEST_INTERPRETER_EMAILS not set');
      // Search by the part of the email after "+" (or the whole local part): see TC05b for why not the full email.
      await users.searchByEmail(interpreterEmail);
      await expect(users.row(interpreterEmail)).toHaveCount(1);
      await expect(users.row(interpreterEmail).locator(`td:nth-child(${COL.type + 1})`)).toHaveText('Interpreter');
    });

    test('TC05b search by a full email that contains "+" finds the user', async () => {
      test.skip(!interpreterEmail?.includes('+'), 'needs a TEST_INTERPRETER_EMAILS address with "+"');
      // Known defect (no ticket yet): the app puts the search text in the URL without encoding "+",
      // so the API reads it as a space and finds nothing. Seen on canary 2026-12-24.
      test.fail();
      await users.search(interpreterEmail);
      await expect(users.row(interpreterEmail)).toHaveCount(1, { timeout: 5_000 });
    });

    test('TC05c search finds the Administrator account (the Booking Officer must not, see BO03)', async () => {
      const adminEmail = roleCredentials('ADMIN')?.email ?? env.testEmail;
      await users.searchByEmail(adminEmail);
      await expect(users.row(adminEmail)).toHaveCount(1);
    });

    test('TC06 an interpreter row offers Edit, Skill Matrix, Disable/Activate, Reset password and Delete', async () => {
      test.skip(!interpreterEmail, 'TEST_INTERPRETER_EMAILS not set');
      await users.searchByEmail(interpreterEmail);
      const actions = await users.rowActions(interpreterEmail);
      const toggle = (await users.status(interpreterEmail)) === 'Disabled' ? 'Activate' : 'Disable';
      expect(actions).toEqual(['Edit', 'Skill Matrix', toggle, 'Reset password', 'Delete']);
      // Only Org Rep rows can be duplicated.
      expect(actions).not.toContain('Duplicate');
    });
  });

  test.describe('New User', () => {
    test('TC07 the menu offers every type an Administrator can create', async () => {
      await users.open();
      expect(await users.newUserMenuItems()).toEqual(ADMIN_NEW_USER_MENU);
    });

    test('TC08 "Booking Officer" opens the Create Booking Officer form', async () => {
      await users.open();
      await users.openNewUserForm('Booking Officer');
      await expect(page).toHaveURL(/#\/init\?selectedRole=BOOKINGOFFICER/);
      await expect(page.locator('#page-signup-organisation h1')).toHaveText(/CREATE\s+BOOKING OFFICER/);
    });
  });

  test.describe('create form validation (nothing is saved)', () => {
    let assertNoPosts: () => void;

    test.beforeEach(async () => {
      await users.open();
      await users.openNewUserForm('Booking Officer');
      assertNoPosts = guardAgainstPosts(page);
    });

    test.afterEach(async () => {
      assertNoPosts();
    });

    test('TC09 Create without accepting the terms is refused', async () => {
      // On the staff Create form the terms box starts ticked (seen on canary); untick it first.
      const terms = page.locator("md-checkbox[name='tnc']");
      await expect(terms).toHaveClass(/(md|mat)-checkbox-checked/);
      await terms.click();
      await expect(terms).not.toHaveClass(/(md|mat)-checkbox-checked/);
      await page.locator("button[name='register_user']").click();
      await users.expectToast(TERMS_MSG);
    });

    test('TC10 Create with an empty form is refused and marks the required fields', async () => {
      await expect(page.locator("md-checkbox[name='tnc']")).toHaveClass(/(md|mat)-checkbox-checked/);
      await page.locator("button[name='register_user']").click();
      await users.expectToast(MISSING_FIELDS_MSG);
      await expect(page.getByText(NAME_MSG)).toHaveCount(2);
      await expect(page.getByText(EMAIL_MSG)).toBeVisible();
      await expect(page.getByText(MOBILE_LENGTH_MSG)).toBeVisible();
      await expect(page).toHaveURL(/#\/init/);
    });

    test('TC11 a one-letter first name shows the minimum length message', async () => {
      await fillAndLeave(page, "input[name='first_name']", 'A');
      await expect(page.getByText(NAME_MSG)).toBeVisible();
    });

    test('TC12 a malformed email is flagged', async () => {
      await fillAndLeave(page, "input[name='email']", 'not-an-email');
      await expect(page.getByText(EMAIL_MSG)).toBeVisible();
    });

    test('TC13 mobile: letters and short numbers are flagged', async () => {
      await fillAndLeave(page, "input[name='mobile']", 'abcdefghij');
      await expect(page.getByText(MOBILE_DIGITS_MSG)).toBeVisible();
      await fillAndLeave(page, "input[name='mobile']", '0400123');
      await expect(page.getByText(MOBILE_LENGTH_MSG).first()).toBeVisible();
    });

    test('TC14 a password that meets every rule is accepted', async () => {
      await fillAndLeave(page, "input[name='password']", VALID_PASSWORD);
      await expect(page.getByText(PASSWORD_MSG)).toHaveCount(0);
    });

    for (const [rule, password] of BAD_PASSWORDS) {
      test(`TC15 a password with ${rule} is rejected`, async () => {
        await fillAndLeave(page, "input[name='password']", password);
        await expect(page.getByText(PASSWORD_MSG)).toBeVisible();
      });
    }

    test('TC16 a different confirm password shows "Password does not match"', async () => {
      await fillAndLeave(page, "input[name='password']", VALID_PASSWORD);
      await fillAndLeave(page, "input[name='certainPassword']", `${VALID_PASSWORD}x`);
      await expect(page.getByText(CONFIRM_MSG)).toBeVisible();
    });
  });
});

test.describe('User Management: Booking Officer', () => {
  const creds = roleCredentials('BOOKING_OFFICER');
  test.skip(!creds, 'BOOKING_OFFICER_EMAIL / BOOKING_OFFICER_PASSWORD not set');

  let page: Page;
  let users: UserManagementPage;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await signIn(page, creds!.email, creds!.password);
    users = new UserManagementPage(page);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test.beforeEach(async () => {
    await users.open();
    await users.resetFilters();
  });

  // DCD-252 is about the API letting a Booking Officer create or take over admins;
  // this only checks the UI does not offer it.
  test('BO01 New User does not offer Administrator', async () => {
    expect(await users.newUserMenuItems()).toEqual(BO_NEW_USER_MENU);
  });

  test('BO02 the Type filter has no Administrator option', async () => {
    const options = await users.headerDropdownOptions('user-type');
    expect(options).not.toContain('Administrator');
    expect(options).toContain('Booking Officer');
  });

  test('BO03 searching for an Administrator account lists no row', async () => {
    const adminEmail = roleCredentials('ADMIN')?.email ?? env.testEmail;
    // TC05c shows the same search finds this account for an Administrator, so no row here means hidden.
    await users.searchByEmail(adminEmail);
    await expect(users.row(adminEmail)).toHaveCount(0);
  });
});
