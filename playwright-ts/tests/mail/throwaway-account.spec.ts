import { test, expect, Browser, Page } from '@playwright/test';
import { ACCOUNT_CREATED_MSG, ADDRESS, ADDRESS_SUGGESTION } from '../../src/constants';
import { env } from '../../src/config/env';
import { LoginPage } from '../../src/pages/login.page';
import { SignupPage } from '../../src/pages/signup.page';
import { UserManagementPage } from '../../src/pages/user-management.page';
import { AgentMail, agentmailConfigured, Inbox } from '../../src/utils/agentmail';

// One-time setup of the suite's throwaway account: an NDIS client whose email
// is the AgentMail inbox. Each step is skipped when already done, so re-runs
// are safe. Only this account is created or changed.
const throwawayPassword = process.env.THROWAWAY_PASSWORD ?? env.signupPassword;

// Canary was not delivering email on 2026-12-22, so the steps that wait for one would fail every
// run. Set CANARY_EMAIL_WORKS=true once delivery is fixed to run them again.
const EMAIL_DELIVERY = process.env.CANARY_EMAIL_WORKS === 'true';
const NO_EMAIL_REASON = 'Canary is not delivering email; set CANARY_EMAIL_WORKS=true once it is';

async function freshPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

test.describe.serial('Throwaway account (AgentMail)', () => {
  test.skip(!agentmailConfigured(), 'AGENTMAIL_API_KEY is not set');
  // Emails are queued by the app (max 25 a minute), so allow for slow delivery.
  test.setTimeout(12 * 60_000);

  let mail: AgentMail;
  let inbox: Inbox;
  let admin: Page;
  let users: UserManagementPage;

  test.beforeAll(async ({ browser }) => {
    mail = new AgentMail();
    inbox = await mail.ensureInbox();
    admin = await freshPage(browser);
    await admin.goto(env.appUrl);
    const dashboard = await new LoginPage(admin).loginWithDefaultCredentials();
    await expect(admin.locator('#lnkBooking')).toBeVisible();
    // The Users list is filtered by the header region (QLD/NSW/ALL); the account is in VIC.
    await dashboard.selectGlobalDSQService();
    users = new UserManagementPage(admin);
  });

  test.afterAll(async () => {
    await admin.context().close();
  });

  test('TC01 the account exists (signed up as an NDIS client when missing)', async ({ browser }) => {
    await users.open();
    await users.filterByEmail(inbox.email);
    if (await users.status(inbox.email)) return;

    const page = await freshPage(browser);
    await page.goto(env.appUrl);
    const signup = new SignupPage(page);
    await signup.clickBookWithUs();
    await signup.selectNdisClientSignup();
    // Short prefix: the first name (prefix + 10-digit timestamp) must stay under ~20 characters.
    await signup.fillPersonalDetails('QaTemp', 'Automation', throwawayPassword);
    await signup.fillEmail(inbox.email);
    await signup.selectCommunicationPreference(2);
    await signup.selectLocationPreference('VIC');
    await signup.fillAddress(ADDRESS, ADDRESS_SUGGESTION);
    await signup.selectPlanManaged('self_managed');
    await signup.clickSameBillingDetails();
    await signup.acceptTermsAndConditions(1);
    await signup.clickRegister();
    expect(await signup.isRegistrationSuccessful(ACCOUNT_CREATED_MSG)).toBe(true);
    await page.context().close();

    await users.open();
    await users.filterByEmail(inbox.email);
    await expect.poll(() => users.status(inbox.email)).toBe('Disabled');
  });

  test('TC02 an admin enables it, and canary emails the inbox', async () => {
    test.skip(!EMAIL_DELIVERY, NO_EMAIL_REASON);
    await users.open();
    await users.filterByEmail(inbox.email);
    test.skip((await users.status(inbox.email)) !== 'Disabled', 'Already enabled');

    const since = new Date(Date.now() - 60_000);
    await users.openEdit(inbox.email);
    await users.setStatusAndSave('Active');
    await users.expectToast('User details updated Successfully');

    // Enabling an unverified client sends "<signature> Account Confirmation Email".
    const email = await mail.waitFor(inbox.inboxId, { subject: /Account Confirmation Email/i, after: since, timeoutMs: 8 * 60_000 });
    expect(email.subject).toMatch(/Account Confirmation Email/i);
  });

  test('TC03 first login asks for a code; the code from the inbox verifies the account', async ({ browser }) => {
    test.skip(!EMAIL_DELIVERY, NO_EMAIL_REASON);
    await users.open();
    await users.filterByEmail(inbox.email);
    test.skip((await users.status(inbox.email)) !== 'Unverified', 'Not waiting for verification');

    const page = await freshPage(browser);
    await page.goto(env.appUrl);
    await new LoginPage(page).login(inbox.email, throwawayPassword);
    await expect(page).toHaveURL(/#\/verify\/\d+/);

    const since = new Date(Date.now() - 60_000);
    await page.locator("button[name='resend_code']").click();
    await new LoginPage(page).expectToast('An email has been sent with your verification code');
    const email = await mail.waitFor(inbox.inboxId, { subject: /^Confirm your .*Account/i, after: since, timeoutMs: 8 * 60_000 });
    const code = email.body.match(/verification code is:\s*(\S+)/i)?.[1];
    expect(code, 'verification code in the email body').toBeTruthy();

    await page.locator("input[name='verification_code']").fill(code!);
    await page.locator("button[name='verify_user']").click();
    await expect(page.locator('#lnkBooking')).toBeVisible();
    await page.context().close();

    await users.open();
    await users.filterByEmail(inbox.email);
    await expect.poll(() => users.status(inbox.email)).toBe('Active');
  });
});
