import { test, expect, Page } from '@playwright/test';
import { env } from '../../src/config/env';
import { InterpreterInvitePage } from '../../src/pages/interpreter-invite.page';
import { loginAndCreateBooking, openNewestBooking } from '../../src/utils/booking-flow';
import { testInterpreterNames } from '../../src/utils/test-interpreters';

// DCD-224: invited interpreters must stay visible in the list while "Recommended only" is ON.
// Only our own test interpreters (TEST_INTERPRETER_EMAILS in .env) are ever invited. The first
// three must pass the Recommended filters for the suite booking; their names are looked up at run time.
const ENOUGH = env.testInterpreterEmails.length >= 3;
let FIRST: string;
let SECOND: string;
let THIRD: string;
let ALL: string[];

async function loadNames(page: Page): Promise<void> {
  ALL = await testInterpreterNames(page);
  [FIRST, SECOND, THIRD] = ALL;
}

/** Skip (not fail) the block while the first three accounts are not all in the Recommended list. */
async function skipUnlessFirstThreeListed(invitePage: InterpreterInvitePage): Promise<void> {
  const listed = await invitePage.listedFrom([FIRST, SECOND, THIRD]);
  test.skip(
    listed.length < 3,
    `Needs the first 3 TEST_INTERPRETER_EMAILS interpreters in the Recommended list, found ${listed.length} (unverified or disabled accounts are not listed)`,
  );
}

async function expectInvitedOnce(invitePage: InterpreterInvitePage, name: string) {
  await expect.poll(() => invitePage.count(name)).toBe(1);
  expect(await invitePage.hasStatusIcon(name)).toBe(true);
}

test.describe.serial('DCD-224 invited interpreter with Recommended ON', () => {
  test.skip(!ENOUGH, 'TEST_INTERPRETER_EMAILS needs at least 3 test interpreters');
  let page: Page;
  let invitePage: InterpreterInvitePage;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    await loadNames(page);
    invitePage = await openNewestBooking(page);
    await invitePage.setRecommended(true);
    await skipUnlessFirstThreeListed(invitePage);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test('TC01 invited interpreter remains visible when Recommended is ON', async () => {
    expect(await invitePage.isRecommendedOn()).toBe(true);
    expect(await invitePage.hasStatusIcon(FIRST)).toBe(false);

    await invitePage.invite([FIRST]);

    expect(await invitePage.isRecommendedOn()).toBe(true);
    await expectInvitedOnce(invitePage, FIRST);
  });

  test('TC02 multiple invited interpreters all remain visible', async () => {
    await invitePage.invite([SECOND]);

    await expectInvitedOnce(invitePage, FIRST);
    await expectInvitedOnce(invitePage, SECOND);
  });

  test('TC03 invited interpreters visible after navigating away and back', async () => {
    await page.locator('#lnkBooking').click();
    invitePage = await openNewestBooking(page);

    expect(await invitePage.isRecommendedOn()).toBe(true);
    await expectInvitedOnce(invitePage, FIRST);
    await expectInvitedOnce(invitePage, SECOND);
  });

  test('TC04 Recommended OFF still shows the invited interpreters', async () => {
    await invitePage.setRecommended(false);

    await expectInvitedOnce(invitePage, FIRST);
    await expectInvitedOnce(invitePage, SECOND);
  });

  test('TC05 toggling OFF then ON keeps invited interpreters listed', async () => {
    await invitePage.setRecommended(false);
    await invitePage.setRecommended(true);

    await expectInvitedOnce(invitePage, FIRST);
    await expectInvitedOnce(invitePage, SECOND);
  });

  test('TC06 search with Recommended ON returns the invited interpreter', async () => {
    await invitePage.search(FIRST);

    await expectInvitedOnce(invitePage, FIRST);
    expect(await invitePage.isVisibleInList(THIRD)).toBe(false);

    await invitePage.clearSearch();
    await expectInvitedOnce(invitePage, FIRST);
  });

  test('TC13 rapid Recommended toggling keeps invited rows, no duplicates', async () => {
    await invitePage.clickRecommendedToggle(8);
    await page.waitForLoadState('networkidle');
    await invitePage.waitForList();

    expect(await invitePage.isRecommendedOn()).toBe(true);
    await expectInvitedOnce(invitePage, FIRST);
    await expectInvitedOnce(invitePage, SECOND);
  });
});

// The Recommended filter has no rule that keeps invited interpreters in, so one
// invited from the OFF list who fails a filter (language, gender, state, skill...)
// is the case most likely to vanish. The outsider is found at run time among
// TEST_INTERPRETER_EMAILS: listed with Recommended OFF, but not found by search with it ON.
test.describe.serial('DCD-224 interpreter outside the Recommended filters', () => {
  let page: Page;
  let invitePage: InterpreterInvitePage;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    await loadNames(page);
    invitePage = await openNewestBooking(page);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test('TC14 interpreter invited with Recommended OFF stays listed when it is turned ON', async () => {
    // The outsider must be one of our test interpreters that is listed with Recommended OFF
    // (so verified and enabled) but fails a Recommended filter for this booking (e.g. based in another state).
    await invitePage.setRecommended(false);
    const eligible: string[] = [];
    for (const name of ALL) {
      await invitePage.search(name);
      if ((await invitePage.count(name)) === 1) eligible.push(name);
    }
    await invitePage.clearSearch();

    await invitePage.setRecommended(true);
    let outsider: string | undefined;
    for (const name of eligible) {
      await invitePage.search(name);
      if ((await invitePage.count(name)) === 0) {
        outsider = name;
        break;
      }
    }
    await invitePage.clearSearch();
    test.skip(!outsider, 'No listed TEST_INTERPRETER_EMAILS interpreter fails the Recommended filters for this booking');

    await invitePage.setRecommended(false);
    await invitePage.search(outsider!);
    await invitePage.invite([outsider!]);
    await invitePage.clearSearch();

    await invitePage.setRecommended(true);
    await invitePage.search(outsider!);
    // Known defect DCD-325, seen on canary 2026-12-22 (booking 264702): an interpreter invited from
    // the OFF list who fails a Recommended filter is hidden once Recommended is ON. Marked here, not
    // at the top, so a failure in any step above still fails the test. Remove when the API keeps
    // allocated interpreters in the list.
    test.fail(true, 'DCD-325: invited interpreters that fail a Recommended filter are hidden');
    await expectInvitedOnce(invitePage, outsider!);
  });
});

test.describe.serial('DCD-224 bulk invite', () => {
  test.skip(!ENOUGH, 'TEST_INTERPRETER_EMAILS needs at least 3 test interpreters');
  let page: Page;
  let invitePage: InterpreterInvitePage;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await loginAndCreateBooking(page);
    await loadNames(page);
    invitePage = await openNewestBooking(page);
    await invitePage.setRecommended(true);
    await skipUnlessFirstThreeListed(invitePage);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test('TC09 bulk invite keeps every selected interpreter in the Recommended list', async () => {
    const selected = [FIRST, SECOND, THIRD];
    await invitePage.invite(selected);

    expect(await invitePage.isRecommendedOn()).toBe(true);
    for (const name of selected) {
      await expectInvitedOnce(invitePage, name);
    }
  });
});
