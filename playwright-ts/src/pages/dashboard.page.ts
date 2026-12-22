import { expect, Page } from '@playwright/test';
import { CLIENT_NAME, MEDIUM_WAIT, SHORT_WAIT } from '../constants';
import { BasePage } from './base.page';
import { BookingDetailsPage } from './booking-details.page';
import { BookingPage } from './booking.page';

export class DashboardPage extends BasePage {
  private static readonly NEW_BOOKING_BTN = "a[id='lnkNewBooking']";
  private static readonly DSQ_SERVICE_DROPDOWN = 'ul.dsq-service-dropdown';
  private static readonly DSQ_GLOBAL = '.deaf-global';
  private static readonly CLIENT_FILTER = "input[name='client_name']";
  private static readonly SUBURB_FILTER = "input[name='suburb']";
  private static readonly WAIT_FOR_ORG_NAME = "td[title='Sarvesh newndis']";
  private static readonly BOOKING_STATE_TRIGGER =
    "ul#booking-state > li > a[href='javascript:void(0)']:not([ng-reflect-ng-class])";
  private static readonly BOOKING_STATE_MENU = 'ul#booking-state ul.menu';

  constructor(page: Page) {
    super(page);
  }

  async clickNewBooking(): Promise<BookingPage> {
    await this.clickElement(DashboardPage.NEW_BOOKING_BTN);
    return new BookingPage(this.page);
  }

  async selectGlobalDSQService(): Promise<this> {
    await this.clickElement(DashboardPage.DSQ_SERVICE_DROPDOWN);
    await this.clickElement(DashboardPage.DSQ_GLOBAL);
    return this;
  }

  async filterByClientName(clientName: string = CLIENT_NAME): Promise<this> {
    const clientFilter = this.page.locator(DashboardPage.CLIENT_FILTER);
    await clientFilter.click();
    await clientFilter.fill(clientName);
    return this;
  }

  async clearSuburbFilter(): Promise<this> {
    await this.clickElement(DashboardPage.SUBURB_FILTER);
    return this;
  }

  async waitForClientToLoad(): Promise<this> {
    await this.page.locator(DashboardPage.WAIT_FOR_ORG_NAME).first().waitFor();
    await this.waitForTimeout(SHORT_WAIT);
    return this;
  }

  async selectBookingStatus(status: string): Promise<this> {
    await this.clickElement(DashboardPage.BOOKING_STATE_TRIGGER);
    const optionsList = this.page.locator(DashboardPage.BOOKING_STATE_MENU);
    await optionsList.waitFor({ state: 'visible' });
    await this.page
      .locator(`ul#booking-state ul.menu li a:has-text('${status}')`)
      .click();
    return this;
  }

  async sortBookingsByDescendingOrder(): Promise<this> {
    const descOrder = this.page.getByText('Job', { exact: true });
    await descOrder.click();
    await this.page.locator(DashboardPage.WAIT_FOR_ORG_NAME).first().waitFor();

    await Promise.all([
      this.page.waitForResponse(
        (response) =>
          response.url().includes('/api/v1/bookings') &&
          response.url().includes('sort=job') &&
          response.url().includes('direction=desc') &&
          response.status() === 200,
      ),
      descOrder.click(),
    ]);

    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  async sortLinkBookingsByDescendingOrder(): Promise<void> {
    await this.waitForTimeout(SHORT_WAIT);
    const descOrder = this.page.getByText('Job', { exact: true });
    await descOrder.dblclick();
    await this.page.locator(DashboardPage.WAIT_FOR_ORG_NAME).first().waitFor();

    await Promise.all([
      this.page.waitForResponse(
        (response) =>
          response.url().includes('/api/v1/bookings') &&
          response.url().includes('sort=job') &&
          response.url().includes('direction=desc') &&
          response.status() === 200,
      ),
      descOrder.click(),
    ]);

    await this.waitForTimeout(SHORT_WAIT);
  }

  async selectFirstBooking(): Promise<BookingDetailsPage> {
    const firstBookingCell = this.page.locator('tbody tr').first().locator('td').nth(3);
    await firstBookingCell.click();
    await this.waitForTimeout(MEDIUM_WAIT);
    return new BookingDetailsPage(this.page);
  }

  async getFirstBookingId(): Promise<string> {
    return this.page.locator('tbody tr').first().locator('td').nth(1).innerText();
  }

  async getFirstBookingLinkId(): Promise<string> {
    const firstBookingLink = this.page.locator('td.bookingID span.linkId a').first();
    return (await firstBookingLink.innerText()).trim();
  }

  async clickFirstBookingLinkId(): Promise<string> {
    const firstBookingLink = this.page.locator('td.bookingID span.linkId a').first();
    const bookingNo = (await firstBookingLink.innerText()).trim();
    await firstBookingLink.click();
    await this.waitForTimeout(SHORT_WAIT);
    await expect(this.page.getByText(/Displaying .* Bookings/i)).toBeVisible();
    return bookingNo;
  }

  private isBookingsResponse(fragment: string) {
    return (r: { url(): string; ok(): boolean }) =>
      r.url().includes('/api/v1/bookings?') && decodeURIComponent(r.url()).includes(fragment) && r.ok();
  }

  /** Text of one column for every row on the page, found by its header label. */
  async columnValues(header: string): Promise<string[]> {
    const index = await this.page
      .locator('table thead th')
      .evaluateAll(
        (ths, label) => ths.findIndex((th) => (th.querySelector('span.order')?.textContent ?? '').trim() === label),
        header,
      );
    if (index < 0) throw new Error(`No "${header}" column in the bookings list`);
    return this.page
      .locator('tbody tr')
      .evaluateAll(
        (rows, i) => rows.map((r) => (r.querySelectorAll('td')[i]?.textContent ?? '').replace(/\s+/g, ' ').trim()),
        index,
      );
  }

  async jobIds(): Promise<string[]> {
    return (await this.columnValues('Job')).map((t) => t.split(' ')[0]);
  }

  /** Types into the Job filter; it applies on blur. */
  async filterByJobIds(value: string): Promise<this> {
    const input = this.page.locator("input[name='booking_ids']");
    const refreshed = this.page.waitForResponse(this.isBookingsResponse(`filter[booking_ids]=${value}`));
    await input.fill(value);
    await input.blur();
    await refreshed;
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  async filterByMethod(label: 'On Site' | 'VRI'): Promise<this> {
    const refreshed = this.page.waitForResponse(this.isBookingsResponse('filter[method_type]='));
    await this.page.locator('ul#method > li > a').first().click();
    await this.page.locator('ul#method ul.menu li a', { hasText: label }).click();
    await refreshed;
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  async setPageSize(size: '10' | '20' | '30' | '40' | '50'): Promise<this> {
    const refreshed = this.page.waitForResponse(this.isBookingsResponse(`per_page=${size}`));
    await this.page.locator('.pagination .dropup .dropbtn').click();
    await this.page.locator('.pagination .dropup-content a', { hasText: new RegExp(`^${size}$`) }).click();
    await refreshed;
    await this.waitForTimeout(MEDIUM_WAIT);
    return this;
  }

  displayText() {
    return this.page.locator('#displayTxt');
  }

  /** Shared dashboard prep used by cancel / duplicate / assign / update flows. */
  async prepareClientBookings(): Promise<this> {
    await this.selectGlobalDSQService();
    await this.filterByClientName();
    await this.clearSuburbFilter();
    await this.waitForClientToLoad();
    return this;
  }
}
