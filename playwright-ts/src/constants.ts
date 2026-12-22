export const APP_URL =
  'http://auslan-ds-canary-app.s3-website-ap-southeast-2.amazonaws.com/#/authenticate/logout';

/** Canary API (override with API_URL). */
export const API_URL = 'https://auslan-ds-canary-new-66e2007e846f.herokuapp.com/api/v1';

export const CLIENT_NAME = 'Sarvesh newndis';
export const ADDRESS = '2 Victory Road, Clarinda VIC, Australia';
export const ADDRESS_SUGGESTION = 'Clarinda VIC';

export const BOOKING_CREATED_MSG = 'The Booking has been created.';
export const ACCOUNT_CREATED_MSG =
  'Congratulations. Your account has been created.';
export const ORG_REGISTERED_MSG =
  'Thank you for registering with Deaf Connect. We value your business. We will verify your details and be in contact shortly.';

export const STATUS_REQUESTED = 'Requested';
export const STATUS_IN_PROGRESS = 'In Progress';
export const STATUS_ALLOCATED = 'Allocated';
export const STATUS_CANCELLED_CHARGEABLE = 'Cancelled Chargeable';
export const STATUS_CANCELLED_NO_CHARGE = 'Cancelled No Charge';
export const STATUS_UNABLE_TO_SERVICE = 'Unable To Service';

// Toasts after Save on the booking screen (app's own wording)
export const INVITED_MSG = 'The interpreters have been invited';
export const DECLINED_MSG = 'The Interpreters have been declined.';
export const ASSIGNED_MSG = 'The interpreter have been assigned';
export const UNASSIGNED_MSG = 'The interpreter have been unassigned';
export const MISSING_FIELDS_MSG = 'Oops! Please fill in all the fields correctly.';
export const transitionedMsg = (state: string): string =>
  `The booking has been transitioned to "${state}" state`;

export const SHORT_WAIT = 1000;
export const MEDIUM_WAIT = 2000;
export const LONG_WAIT = 5000;

export const MAX_NEXT_ATTEMPTS = 6;
export const MAX_APPOINTMENT_PAGE_ATTEMPTS = 8;
