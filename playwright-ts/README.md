# Auslan DS — Playwright TypeScript

Automation suite for Auslan Digital Services (canary): 144 tests across 28 spec files.

## Coverage

| Area | Spec | Tests |
|------|------|-------|
| Auth | `auth/login.spec.ts` | Login with valid credentials lands on the Bookings list with the profile menu shown |
| Auth (negative) | `auth/auth-negative.spec.ts` | 14 tests: form validation, rejected credentials, signed-out redirects, logout + Back, login URL when signed in |
| Session | `auth/session.spec.ts` | 7 tests: reset password message for an unregistered email, screen lock (`?screen-guard-test`) unlock and refresh-while-locked, return to `job-detail` after login (but not `booking-job`), change-password form checks without saving |
| Role access | `auth/role-access.spec.ts` | 18 tests: New Booking, create booking by URL, User Management and Reports per role. A role without credentials is skipped |
| Booking validation | `booking/booking-validation.spec.ts` | 8 tests: interpreter count limits, date range, end before start, required-field toast, note length, Terms not accepted. Nothing is submitted |
| Bookings list | `booking/booking-list.spec.ts` | 7 tests, read-only: Date From = today default, filter by job, state, method and link id, page size 20, Admin opens booking-job |
| Booking warnings | `booking/booking-warnings.spec.ts` | 5 tests, nothing submitted: more-professionals, Long Booking and Non-Standard Hours warnings (BACK sends no create), online (VRI) step asks for technical details and needs a platform |
| Bookings | `booking/`: `ndis-booking`, `over65-booking`, `org-representative-booking`, `recurring-booking` | Create bookings by client type. Recurring (weekly, start to start + 15 days) checks its link id groups exactly 3 bookings on different dates |
| Booking actions | `booking-actions/`: `duplicate-ndis-booking`, `cancel-booking`, `update-appointment-date` | Each creates its own booking and cancels what it creates. Duplicate: the copy is a new job with the same client and date. Cancel: Requested to Cancelled No Charge. Change date: moves the booking 3 days and checks the new date |
| Interpreter lifecycle | `booking-actions/interpreter-lifecycle.spec.ts` | 6 tests on one fresh booking: Save disabled until something is staged, invite (In Progress), decline, assign (Allocated), Auto Invite replaces Assign when no slot is open, unassign (back to In Progress) |
| Interpreter response | `booking-actions/interpreter-response.spec.ts` | 4 tests on one fresh booking: two test interpreters are invited and sign in themselves. The invited one is asked "Do you want to do this job?", Back to job sends nothing, Decline shows Rejected (staff see Declined), Accept fills the slot (Allocated on both sides). Needs `TEST_INTERPRETER_PASSWORD` |
| Invite panel | `booking-actions/invite-panel.spec.ts` | 4 tests on one fresh booking: History starts with the booking's creation; Calculate Distance does nothing with no one ticked, then warns, calculates and fills Km for a test interpreter; an invite adds an "Invitation - <name>" History row with State Invited |
| Booking edit | `booking-actions/booking-edit.spec.ts` | 2 tests on an Allocated booking: no Recurring option on edit; changing start time asks "Important Fields Changed" and Back saves nothing |
| Cancel and undo | `booking-actions/cancel-undo.spec.ts` | 7 tests on one fresh booking: Back to job, 48-hour No Charge hint (VIC venue), no reason refused, Cancelled Chargeable with an "other" reason, Undo, Unable to Service, Undo |
| User Management | `user-management/user-management.spec.ts` | 29 tests, nothing saved. Admin: columns and default page size, page size 20, Type and Status filters, search (by the part of the email after "+": a full "+" email finds nothing, a known defect kept as an expected failure), the action menu on our test interpreter (listed, not clicked), New User menu, Create Booking Officer form, and form checks (terms box starts ticked; empty form, name, email, mobile, 9 password rules, confirm password). Any POST to the API fails a form test. Booking Officer: no Administrator in New User or the Type filter, and an admin account is not listed |
| Skill Matrix | `user-management/skill-matrix.spec.ts` | 3 tests on the first test interpreter, nothing saved: heading and Save disabled, level 3 on every Aged Care type (the setup interpreter specs need), a change enables Save and Cancel discards it. Fails on any PUT |
| Signup | `signup/`: `signup-ndis-client`, `signup-over65-client`, `signup-organisation` | Register each account type |
| Signup (negative) | `signup/signup-negative.spec.ts` | 6 NDIS cases: empty form, password mismatch, short mobile, bad email, weak password, duplicate email |
| Interpreter invite | `interpreter-invite/dcd-224-invited-interpreter-recommended.spec.ts` | 9 tests, see below |

### Interpreter invite: invited interpreters with Recommended ON

| Test | Checks |
|------|--------|
| 1 | Invited interpreter stays listed with Recommended ON |
| 2 | Several invited interpreters all stay listed |
| 3 | Still listed after navigating away and back |
| 4 | Still listed with Recommended OFF |
| 5 | Still listed after toggling OFF then ON |
| 6 | Search returns the invited interpreter, not unrelated ones |
| 7 | Bulk invite keeps every selected interpreter listed |
| 8 | Rapid toggling (8 clicks) leaves no missing or duplicate rows |
| 9 (TC14) | An interpreter invited from the OFF list who fails a Recommended filter stays listed when it is turned ON. **Marked `test.fail()`: known defect DCD-325** (on canary the interpreter is hidden). The interpreter is the `TEST_INTERPRETER_EMAILS` account that is listed with Recommended OFF but not ON (the QLD-based 4th account); the test skips if there is none |

Each group creates a fresh booking, so it does not depend on leftover data.

### Test interpreters

Specs only ever invite or assign the interpreter accounts in `TEST_INTERPRETER_EMAILS`, never whoever is in the list, so real interpreters get no emails or texts. Names are looked up by exact email at run time (`src/utils/test-interpreters.ts`). In order:

- 1–3 pass the Recommended filters for suite bookings: VIC, Auslan, onsite, and skill level 3 on the Aged Care assignment types (suite bookings are Aged Care / CHSP-RAS Assessment). New interpreters start at level 0 everywhere and are excluded until that's raised.
- 4 is the same but based in QLD, so it fails Recommended (TC14).

Unverified or disabled accounts are not listed at all. When too few of these accounts are listed, the lifecycle, DCD-224 and booking-edit specs skip with a reason instead of failing.

Tests create real bookings, invitations and signups on the target environment.

## Setup

```bash
cd playwright-ts
cp .env.example .env   # then fill in TEST_EMAIL and TEST_PASSWORD
npm install
npx playwright install chromium
```

## Run

```bash
npm test                                   # whole suite, headless
npm run test:headed                        # headed browser
npm run test:auth                          # one area (also test:signup, test:booking,
                                           #   test:booking-actions, test:interpreter-invite, test:mail,
                                           #   test:user-management)
npx playwright test tests/auth/login.spec.ts   # one spec
npm run report                             # open last HTML report
```

## Config

| Variable | Required | Default |
|----------|----------|---------|
| `TEST_EMAIL` / `TEST_PASSWORD` | Yes | None. The suite fails fast if missing |
| `APP_URL` | No | Canary logout URL |
| `SIGNUP_PASSWORD` | No | `TEST_PASSWORD` (password for accounts the signup specs create) |
| `TEST_PHONE` | No | `0400000000` (placeholder mobile for signup/contact forms) |
| `<ROLE>_EMAIL` / `<ROLE>_PASSWORD` | No | None. Logins for `auth/role-access.spec.ts`; `<ROLE>` is `ADMIN`, `BOOKING_OFFICER`, `INTERPRETER`, `ORG_REP` or `CLIENT` |
| `AGENTMAIL_API_KEY` | No | None. Lets specs read the app's emails through AgentMail; email specs skip without it |
| `AGENTMAIL_INBOX` | No | `auslan-ds-qa`. Shared inbox: a full address or a username (`<name>@agentmail.to`); created on first use if missing |
| `CANARY_EMAIL_WORKS` | No | Unset. Set `true` to run the throwaway-account steps that wait for an email (skipped while canary isn't delivering email) |
| `TEST_INTERPRETER_EMAILS` | No | None. Comma-separated emails of our own test interpreter accounts (see Test interpreters); interpreter specs skip without enough of them |
| `TEST_INTERPRETER_PASSWORD` | No | None. Password of those accounts. `interpreter-response.spec.ts` signs in as them and skips without it |
| `API_URL` | No | Canary API (`src/constants.ts`). Used to look up test interpreters by email |
| `HEADLESS` | No | `true` (set `false` for headed) |

Generated signup emails use the `TEST_EMAIL` domain with a timestamp suffix.

The suite runs with one worker, a 180s test timeout, and one retry locally (two on CI). Failures keep a screenshot, video and trace in `test-results/`.

## Project layout

```
tests/
  auth/                    # login, negative auth, role access
  signup/                  # account signups + negative signup
  booking/                 # create bookings + wizard validation
  booking-actions/         # duplicate, cancel, change date, edit, interpreter lifecycle and responses
  interpreter-invite/      # invited interpreters with Recommended ON
  user-management/         # users list, New User menu, create-user form checks, skill matrix
src/
  config/env.ts            # env + defaults
  constants.ts             # URLs, test user, messages, waits
  pages/                   # page objects (login, dashboard, booking, booking-details,
                           #   interpreter-invite, signup)
  utils/
    test-data.ts           # generated dates, emails, names
    booking-flow.ts        # create a booking, open the newest one
```

## Notes

- Open bookings from the dashboard (Global DSQ service). Opening a booking URL directly resets the state filter to NSW and the Recommended list comes back empty.
- Inviting an interpreter is staged by **Invite** and only sent when the booking is **Save**d.
- `booking/recurring-booking.spec.ts` has been seen to fail once and pass on retry (linked-bookings list timing).
- Every suite booking uses the same slot (1:30-2:10 PM, two months out), so a fixed interpreter can show as "booked" because of an earlier run. The lifecycle spec picks interpreters with no relationship to the booking at run time and cancels its booking (No Charge) afterwards.
- `openNewestBooking` sorts by the Job header until the list was fetched with `sort=job&direction=desc`. Several bookings share a start time, so the default start-time order can look "newest first" by chance.

## CI

CircleCI uses `mcr.microsoft.com/playwright:v1.66.0-noble` (keep it in step with `@playwright/test` in `package-lock.json`), runs `npm ci` + `npx playwright test` on the `canary` branch and nightly. See [`.circleci/config.yml`](../.circleci/config.yml).

Set `TEST_EMAIL` and `TEST_PASSWORD` as CircleCI project environment variables, plus the `<ROLE>_*` pairs for any roles to cover. Failure traces record typed values, so keep CircleCI artifacts private.
