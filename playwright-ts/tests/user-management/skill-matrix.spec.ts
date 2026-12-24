import { test, expect, Locator, Page } from '@playwright/test';
import { env, roleCredentials } from '../../src/config/env';
import { DashboardPage } from '../../src/pages/dashboard.page';
import { LoginPage } from '../../src/pages/login.page';
import { UserManagementPage } from '../../src/pages/user-management.page';

/**
 * Skill Matrix (#/user-management/<id>/skills), product pack 07 "Skill matrix", on the first
 * TEST_INTERPRETER_EMAILS account. Nothing is saved: changes are only staged, then dropped with
 * Cancel (which reloads the page). The test fails if the page sends a PUT.
 *
 * It also checks the setup the interpreter specs rely on: level 3 on every Aged Care assignment
 * type (suite bookings are Aged Care), without which the account is not Recommended.
 */

const LEVELS = ['1', '2', '3', 'n/a'];

test.describe.serial('Skill Matrix (nothing saved)', () => {
  const email = env.testInterpreterEmails[0];
  test.skip(!email, 'TEST_INTERPRETER_EMAILS not set');
  const creds = roleCredentials('ADMIN') ?? { email: env.testEmail, password: env.testPassword };

  let page: Page;
  const puts: string[] = [];

  const saveBtn = (): Locator => page.locator('#page-skill-matrix #submenu button', { hasText: 'Save' });
  const cancelBtn = (): Locator => page.locator('#page-skill-matrix #submenu button', { hasText: 'Cancel' });
  /** Assignment-type rows (the first body row holds the 1 / 2 / 3 / n/a labels). */
  const typeRows = (): Locator => page.locator('#page-skill-matrix main section > table tbody tr').filter({ has: page.locator('md-checkbox') });
  const levelOf = async (row: Locator): Promise<string | undefined> => {
    const checked = await row
      .locator('md-checkbox')
      .evaluateAll((boxes) => boxes.map((b) => /(md|mat)-checkbox-checked/.test(b.className)));
    const i = checked.indexOf(true);
    return i < 0 ? undefined : LEVELS[i];
  };

  async function openAgedCare(): Promise<void> {
    await page.locator('#page-skill-matrix aside nav a', { hasText: /^\s*Aged Care\s*$/ }).click();
    await expect(page.locator('#page-skill-matrix aside nav a.active')).toHaveText(/Aged Care/);
    await expect(typeRows().first()).toBeVisible();
  }

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().includes('/api/v1/')) puts.push(r.url());
    });
    await page.goto(env.appUrl);
    await new LoginPage(page).login(creds.email, creds.password);
    await expect(page.locator('#lnkProfile')).toBeVisible({ timeout: 30_000 });
    await new DashboardPage(page).selectGlobalDSQService();

    const users = new UserManagementPage(page);
    await users.open();
    await users.searchByEmail(email);
    await users.clickRowAction(email, 'Skill Matrix');
    await expect(page).toHaveURL(/#\/user-management\/\d+\/skills/);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test.afterEach(() => {
    expect(puts, 'nothing may be saved').toEqual([]);
  });

  test('TC01 opens with the interpreter\'s name and Save disabled', async () => {
    await expect(page.locator('#page-skill-matrix h1')).toHaveText(/^SKILL MATRIX \S+/);
    await expect(saveBtn()).toBeDisabled();
  });

  test('TC02 the test interpreter has level 3 on every Aged Care assignment type', async () => {
    await openAgedCare();
    const rows = await typeRows().all();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const name = (await row.locator('td').first().innerText()).trim();
      expect(await levelOf(row), `level for "${name}"`).toBe('3');
    }
  });

  test('TC03 changing a level enables Save, and Cancel discards it', async () => {
    await openAgedCare();
    const row = typeRows().first();
    const before = await levelOf(row);
    const other = before === '2' ? '1' : '2';
    await row.locator('md-checkbox').nth(LEVELS.indexOf(other)).click();
    await expect(saveBtn()).toBeEnabled();

    await cancelBtn().click(); // reloads the page
    await expect(saveBtn()).toBeDisabled({ timeout: 30_000 });
    await openAgedCare();
    // The reload refetches the interpreter; wait for the levels to render before comparing.
    await expect.poll(() => levelOf(typeRows().first()), { timeout: 30_000 }).toBe(before);
  });
});
