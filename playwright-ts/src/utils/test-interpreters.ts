import { expect, Page } from '@playwright/test';
import { env } from '../config/env';

/**
 * Display names (as shown in the invite list) of the allowlisted test interpreters,
 * TEST_INTERPRETER_EMAILS, in .env order. Looked up by exact email through the users API
 * with the signed-in staff user's token, so a renamed or look-alike account can't slip in.
 * Throws when an allowlisted email has no account.
 */
export async function testInterpreterNames(page: Page): Promise<string[]> {
  const token = await page.evaluate(() => localStorage.getItem('token'));
  if (!token) throw new Error('testInterpreterNames needs a signed-in page');

  const names: string[] = [];
  for (const email of env.testInterpreterEmails) {
    const response = await page.request.get(`${env.apiUrl}/users`, {
      params: { page: 1, per_page: 10, sub_org: 'ALL', 'filter[email]': email },
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
    expect(response.ok(), `users lookup for ${email}`).toBe(true);
    const { users = [] } = await response.json();
    const user = users.find((u: { email?: string }) => u.email?.toLowerCase() === email);
    if (!user) throw new Error(`TEST_INTERPRETER_EMAILS: no account found for ${email}`);
    names.push((user.full_name ?? `${user.first_name} ${user.last_name}`).trim());
  }
  return names;
}
