import { expect, Locator, Page } from '@playwright/test';
import { env } from '../config/env';
import { MEDIUM_WAIT } from '../constants';
import { BasePage } from './base.page';

export type AccountStatus = 'Active' | 'Unverified' | 'Disabled';

/** "ALL USERS" list (#/user-management) and the user edit form it opens. */
export class UserManagementPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async open(): Promise<this> {
    const url = new URL(env.appUrl);
    const target = `${url.origin}${url.pathname}#/user-management`;
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/v1/users') && r.ok());
    // Going to the same hash route is a no-op, and a reload resets the header
    // region (QLD/NSW/ALL), so step through the bookings route instead.
    if (this.page.url().includes('#/user-management')) {
      await this.page.locator('#lnkBooking').click();
      await this.page.waitForURL(/#\/booking-management/);
    }
    await this.page.goto(target);
    await loaded;
    await expect(this.page.getByText('ALL USERS')).toBeVisible();
    return this;
  }

  /** The Email column filter applies on blur. */
  async filterByEmail(email: string): Promise<this> {
    const input = this.page.locator("thead input[name='email']");
    const refreshed = this.page.waitForResponse(
      (r) => r.url().includes('/api/v1/users') && decodeURIComponent(r.url()).includes(email) && r.ok(),
    );
    await input.fill(email);
    await input.blur();
    await refreshed;
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  /** Resolves when the list has been fetched again (filters, search, page size all refetch). */
  private listReloaded(match: (url: string) => boolean = () => true): Promise<unknown> {
    return this.page.waitForResponse(
      (r) => r.request().method() === 'GET' && /\/api\/v1\/users\?page=/.test(r.url()) && match(decodeURIComponent(r.url())) && r.ok(),
    );
  }

  /**
   * Type (#user-type) and Status (#user-status) header filters are Foundation dropdown menus:
   * hover the trigger, then click the option.
   */
  private async pickFromHeaderDropdown(id: 'user-type' | 'user-status', option: string): Promise<void> {
    const reloaded = this.listReloaded();
    await this.page.locator(`#${id} > li > a`).hover();
    await this.page.locator(`#${id} ul.menu a`).filter({ hasText: new RegExp(`^\\s*${option}\\s*$`) }).click();
    await reloaded;
    await this.waitForTimeout(MEDIUM_WAIT);
  }

  async filterByType(type: string): Promise<this> {
    await this.pickFromHeaderDropdown('user-type', type);
    return this;
  }

  async filterByStatus(status: AccountStatus | 'All'): Promise<this> {
    await this.pickFromHeaderDropdown('user-status', status);
    return this;
  }

  /**
   * The app keeps list filters and the search text across in-app navigation, so one test's
   * filter would leak into the next. Put Type and Status back to All and clear search and Email.
   */
  async resetFilters(): Promise<this> {
    for (const id of ['user-type', 'user-status'] as const) {
      const current = ((await this.page.locator(`#${id} > li > a`).innerText()) ?? '').trim();
      if (current !== 'All') await this.pickFromHeaderDropdown(id, 'All');
    }
    const search = this.page.locator('#search');
    if (await search.inputValue()) {
      const reloaded = this.listReloaded();
      await search.fill('');
      await search.press('Enter');
      await reloaded;
    }
    const email = this.page.locator("thead input[name='email']");
    if (await email.inputValue()) {
      const reloaded = this.listReloaded();
      await email.fill('');
      await email.blur();
      await reloaded;
    }
    return this;
  }

  /** Options listed under a header dropdown, in order. */
  async headerDropdownOptions(id: 'user-type' | 'user-status'): Promise<string[]> {
    const texts = await this.page.locator(`#${id} ul.menu a`).allTextContents();
    return texts.map((t) => t.trim());
  }

  /** The search box fires on Enter or blur. */
  async search(text: string): Promise<this> {
    const reloaded = this.listReloaded((url) => url.includes(text));
    await this.page.locator('#search').fill(text);
    await this.page.locator('#search').press('Enter');
    await reloaded;
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  /**
   * Finds a user by email through the search box. Searches the part after "+" (or the local part):
   * the app does not encode "+" in the search URL, so a full "a+b@x" email finds nothing (known defect).
   */
  async searchByEmail(email: string): Promise<this> {
    return this.search(email.split('@')[0].split('+').pop()!);
  }

  async setPageSize(size: '10' | '20' | '30' | '40' | '50'): Promise<this> {
    const reloaded = this.listReloaded((url) => url.includes(`per_page=${size}`));
    await this.page.locator('.pagination .dropup .dropbtn').hover();
    await this.page.locator('.pagination .dropup-content a').filter({ hasText: new RegExp(`^${size}$`) }).click();
    await reloaded;
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  rows(): Locator {
    return this.page.locator('section.users tbody tr');
  }

  /** Text of one column (0 = First Name ... 6 = Status) for every visible row. */
  async columnTexts(index: number): Promise<string[]> {
    const texts = await this.rows().locator(`td:nth-child(${index + 1})`).allInnerTexts();
    return texts.map((t) => t.trim());
  }

  displayText(): Locator {
    return this.page.locator('#displayTxt');
  }

  /** Entries of the "New User" menu (Admin / Booking Officer only). */
  async newUserMenuItems(): Promise<string[]> {
    await this.page.locator('#user-roles > li > a').hover();
    const items = this.page.locator('#user-roles ul.menu a');
    await expect(items.first()).toBeVisible();
    return (await items.allInnerTexts()).map((t) => t.trim());
  }

  async openNewUserForm(entry: string): Promise<this> {
    await this.page.locator('#user-roles > li > a').hover();
    await this.page.locator('#user-roles ul.menu a').filter({ hasText: new RegExp(`^\\s*${entry}\\s*$`) }).click();
    await expect(this.page.locator("button[name='register_user']")).toBeVisible();
    return this;
  }

  /** Opens a row's action menu and returns its entries, without clicking any. */
  async rowActions(email: string): Promise<string[]> {
    const row = this.row(email).first();
    await row.locator('ul.actions > li > a').first().hover();
    const items = row.locator('ul.actions ul.menu a');
    await expect(items.first()).toBeVisible();
    return (await items.allInnerTexts()).map((t) => t.trim());
  }

  /** Clicks one entry of a row's action menu (e.g. "Skill Matrix"). */
  async clickRowAction(email: string, label: string): Promise<this> {
    const row = this.row(email).first();
    await row.locator('ul.actions > li > a').first().hover();
    await row.locator('ul.actions ul.menu a').filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).click();
    return this;
  }

  row(email: string): Locator {
    return this.page.locator('tbody tr').filter({ hasText: email });
  }

  async status(email: string): Promise<AccountStatus | undefined> {
    const row = this.row(email);
    if (!(await row.count())) return undefined;
    const text = (await row.first().innerText()).replace(/\s+/g, ' ');
    return (['Disabled', 'Unverified', 'Active'] as const).find((s) => new RegExp(`\\b${s}\\b`).test(text));
  }

  async openEdit(email: string): Promise<this> {
    const row = this.row(email).first();
    await row.locator('ul.actions > li > a').first().click();
    await row.locator("a[name='lnkEditUser']").click();
    await expect(this.page.locator("button[name='register_user']").first()).toBeVisible();
    return this;
  }

  /** Edit form: STATUS select (Admin/BO only), then the "Edit" submit. */
  async setStatusAndSave(status: 'Active' | 'Disabled'): Promise<this> {
    await this.page.locator("select[name='selStatus']").selectOption(status);
    await this.page.locator("button[name='register_user']").first().click();
    return this;
  }
}
