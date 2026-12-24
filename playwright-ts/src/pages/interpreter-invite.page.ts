import { expect, Locator, Page } from '@playwright/test';
import { MEDIUM_WAIT } from '../constants';
import { BasePage } from './base.page';

/** "Invite Interpreters" panel on the booking job screen (Recommended list, search, invite). */
export class InterpreterInvitePage extends BasePage {
  private static readonly ROWS = 'tbody tr:has(md-checkbox)';
  private static readonly RECOMMENDED = '#lnk-recommended-interpreters';
  private static readonly SEARCH = '#search';
  private static readonly INVITE_BTN = "button[name='inviteBtn']";
  private static readonly ASSIGN_BTN = "button[name='reassingBtn']"; // app's own spelling
  private static readonly AUTO_INVITE_BTN = "button[name='autoInviteBtn']";
  private static readonly DECLINE_BTN = "button[name='btnInterpreterDecline']";
  private static readonly SAVE_BTN = "button[name='saveBtn']";
  private static readonly SLOTS = "section[name='manage-interpreters-a']";
  private static readonly NEARBY_API = '/nearby_interpreters';
  private static readonly INVITE_API = '/invite_interpreters';
  private static readonly ASSIGN_API = '/assign_interpreters';
  private static readonly DECLINE_API = '/reject_interpreters';
  private static readonly UNASSIGN_API = '/unassign';

  constructor(page: Page) {
    super(page);
  }

  private rows(): Locator {
    return this.page.locator(InterpreterInvitePage.ROWS);
  }

  /** Rows whose name cell matches exactly, so "Ali Interpreter" never matches "Khali Interpreter". */
  private row(name: string): Locator {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return this.rows().filter({
      has: this.page.locator('td:nth-child(3)', { hasText: new RegExp(`^\\s*${escaped}\\s*$`) }),
    });
  }

  /** The single row for this interpreter; throws if they are not listed, so callers cannot pass on a missing row. */
  private async listedRow(name: string): Promise<Locator> {
    const row = this.row(name);
    const count = await row.count();
    if (count !== 1) {
      throw new Error(`Expected exactly one row for "${name}" in the interpreter list, found ${count}`);
    }
    return row;
  }

  private isNearbyResponse(recommended?: boolean) {
    return (response: { url(): string; status(): number }) => {
      const url = response.url();
      if (!url.includes(InterpreterInvitePage.NEARBY_API) || response.status() !== 200) {
        return false;
      }
      return recommended === undefined || url.includes('recommended=true') === recommended;
    };
  }

  async waitForList(): Promise<this> {
    await this.rows().first().waitFor({ timeout: 60_000 });
    return this;
  }

  async isRecommendedOn(): Promise<boolean> {
    return this.page.locator(`${InterpreterInvitePage.RECOMMENDED} input`).isChecked();
  }

  /** Flips the toggle (if needed) and waits for the refetched list. */
  async setRecommended(on: boolean): Promise<this> {
    if ((await this.isRecommendedOn()) === on) {
      return this;
    }
    const oldRow = (await this.rows().count()) ? await this.rows().first().elementHandle() : null;
    const refetched = this.page.waitForResponse(this.isNearbyResponse(on));
    await this.page.locator(`${InterpreterInvitePage.RECOMMENDED} .toggle-slider`).click();
    await refetched;
    // The list is re-rendered from the response: wait for the old rows to go, then for the new ones.
    if (oldRow) {
      await this.page.waitForFunction((el) => !el.isConnected, oldRow);
    }
    await this.waitForList();
    return this;
  }

  /** Clicks the toggle without waiting on each refetch (stress case). */
  async clickRecommendedToggle(times: number): Promise<void> {
    const slider = this.page.locator(`${InterpreterInvitePage.RECOMMENDED} .toggle-slider`);
    for (let i = 0; i < times; i++) {
      await slider.click();
    }
  }

  async names(): Promise<string[]> {
    return this.rows().evaluateAll((rs) =>
      rs.map((r) => (r.querySelectorAll('td')[2]?.textContent ?? '').trim()),
    );
  }

  /** Which of `pool` are listed on the current page (in list order). */
  async listedFrom(pool: string[]): Promise<string[]> {
    return (await this.names()).filter((name) => pool.includes(name));
  }

  async count(name: string): Promise<number> {
    return this.row(name).count();
  }

  async isVisibleInList(name: string): Promise<boolean> {
    return (await this.count(name)) > 0;
  }

  /** The status cell shows an icon (img with a src) once someone is invited/assigned. */
  async hasStatusIcon(name: string): Promise<boolean> {
    const img = (await this.listedRow(name)).locator('td').nth(1).locator('img');
    if (!(await img.count())) return false;
    const src = await img.first().getAttribute('src');
    return !!src && src.trim().length > 0;
  }

  async search(text: string): Promise<this> {
    const refetched = this.page.waitForResponse(this.isNearbyResponse());
    await this.page.locator(InterpreterInvitePage.SEARCH).fill(text);
    await this.pressKey('Enter');
    await refetched.catch(() => undefined);
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  async clearSearch(): Promise<this> {
    await this.page.locator(InterpreterInvitePage.SEARCH).fill('');
    await this.pressKey('Enter');
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  async selectInterpreters(names: string[]): Promise<this> {
    for (const name of names) {
      const checkbox = (await this.listedRow(name)).locator('md-checkbox').first();
      await checkbox.scrollIntoViewIfNeeded();
      await checkbox.click();
    }
    return this;
  }

  /** Select the given interpreters, send the invite and wait for the list to refresh. */
  async invite(names: string[]): Promise<this> {
    await this.stageAndSave(InterpreterInvitePage.INVITE_BTN, InterpreterInvitePage.INVITE_API, names);
    await this.waitForList();
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  /**
   * Stages an action, clicks Save and returns once the API call succeeds, so the
   * caller can still catch the 3.5 s success toast. Assign, invite and decline
   * are staged; nothing is sent until Save.
   */
  async inviteAndSave(names: string[]): Promise<this> {
    return this.stageAndSave(InterpreterInvitePage.INVITE_BTN, InterpreterInvitePage.INVITE_API, names);
  }

  async assignAndSave(names: string[]): Promise<this> {
    return this.stageAndSave(InterpreterInvitePage.ASSIGN_BTN, InterpreterInvitePage.ASSIGN_API, names);
  }

  async declineAndSave(names: string[]): Promise<this> {
    return this.stageAndSave(InterpreterInvitePage.DECLINE_BTN, InterpreterInvitePage.DECLINE_API, names);
  }

  /** Unassigns the accepted interpreter in slot N (1-based) and saves. */
  async unassignSlotAndSave(slot: number): Promise<this> {
    // The app also renders hidden copies of this button; target the visible one (app's own spelling).
    await this.page.locator(`button[name='unassingBtn_${slot}']:visible`).click();
    return this.save(InterpreterInvitePage.UNASSIGN_API);
  }

  private async stageAndSave(button: string, api: string, names: string[]): Promise<this> {
    await this.selectInterpreters(names);
    const actionBtn = this.page.locator(button);
    await expect(actionBtn).toBeVisible();
    await expect(actionBtn).not.toHaveClass(/half-opacity/);
    await actionBtn.click();
    return this.save(api);
  }

  private async save(api: string): Promise<this> {
    const saveBtn = this.page.locator(InterpreterInvitePage.SAVE_BTN);
    await expect(saveBtn).toBeEnabled();
    const saved = this.page.waitForResponse((r) => r.url().includes(api) && r.ok());
    await saveBtn.click();
    await saved;
    return this;
  }

  async isSaveEnabled(): Promise<boolean> {
    return this.page.locator(InterpreterInvitePage.SAVE_BTN).isEnabled();
  }

  async isAssignVisible(): Promise<boolean> {
    return this.page.locator(InterpreterInvitePage.ASSIGN_BTN).isVisible();
  }

  async isAutoInviteVisible(): Promise<boolean> {
    return this.page.locator(InterpreterInvitePage.AUTO_INVITE_BTN).isVisible();
  }

  /**
   * File name of the status icon, e.g. "invited.svg"; "" when there is no relationship yet.
   * Throws when the interpreter is not listed, so "" never means "row missing".
   */
  async statusIcon(name: string): Promise<string> {
    const img = (await this.listedRow(name)).locator('td').nth(1).locator('img');
    if (!(await img.count())) return '';
    const src = (await img.first().getAttribute('src')) ?? '';
    return src.split('/').pop() ?? '';
  }

  /** Km column (td 6): empty or "-" until Calculate Distance has run for this interpreter. */
  async distance(name: string): Promise<string> {
    return ((await (await this.listedRow(name)).locator('td').nth(6).innerText()) ?? '').trim();
  }

  /** Booking History table (Admin/BO), rows newest first as rendered. */
  historyRows(): Locator {
    return this.page.locator('#changes-history tbody tr');
  }

  /** The "Auslan 1 : <name | To be filled>" slot lines above the list. */
  slots(): Locator {
    return this.page.locator(InterpreterInvitePage.SLOTS);
  }

  /**
   * Test interpreters (from `pool`) on the current page with no relationship to
   * this booking and not greyed out (blocked, booked or blocked out). Every suite
   * booking uses the same time slot, so a name can be left "booked" by an earlier run.
   */
  async availableInterpreters(pool: string[], count: number, exclude: string[] = []): Promise<string[]> {
    const names = await this.page
      .locator('tbody tr.full-opacity:has(md-checkbox)')
      .evaluateAll((rows) =>
        rows
          .filter((r) => {
            const src = r.querySelectorAll('td')[1]?.querySelector('img')?.getAttribute('src') ?? '';
            return src.trim().length === 0;
          })
          .map((r) => (r.querySelectorAll('td')[2]?.textContent ?? '').trim()),
      );
    return names.filter((n) => pool.includes(n) && !exclude.includes(n)).slice(0, count);
  }
}
