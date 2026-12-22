import dotenv from 'dotenv';
import path from 'path';
import { APP_URL as DEFAULT_APP_URL } from '../constants';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/** Credentials are never committed: read them from .env locally or CI env vars. */
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

const testEmail = required('TEST_EMAIL');
const testPassword = required('TEST_PASSWORD');

export const env = {
  appUrl: process.env.APP_URL ?? DEFAULT_APP_URL,
  testEmail,
  testPassword,
  /** Password given to accounts created by the signup specs. */
  signupPassword: process.env.SIGNUP_PASSWORD ?? testPassword,
  /** Placeholder mobile for signup and contact forms. */
  testPhone: process.env.TEST_PHONE ?? '0400000000',
  headless: process.env.HEADLESS !== 'false',
  /**
   * Display names of the team's own test interpreter accounts (TEST_INTERPRETERS, comma separated).
   * Specs only ever invite or assign these, so real interpreters never get emails or texts.
   */
  testInterpreters: (process.env.TEST_INTERPRETERS ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean),
};

export type RoleKey = 'ADMIN' | 'BOOKING_OFFICER' | 'INTERPRETER' | 'ORG_REP' | 'CLIENT';

/**
 * Optional per-role credentials for role-access specs (<ROLE>_EMAIL / <ROLE>_PASSWORD).
 * Returns undefined when either is unset, so the spec skips that role instead of failing.
 */
export function roleCredentials(role: RoleKey): { email: string; password: string } | undefined {
  const email = process.env[`${role}_EMAIL`];
  const password = process.env[`${role}_PASSWORD`];
  return email && password ? { email, password } : undefined;
}
