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
