import { test, expect } from '@playwright/test';
import { AgentMail, agentmailConfigured, suiteInboxAddress } from '../../src/utils/agentmail';

// Checks the AgentMail setup the email-based auth specs rely on. No browser,
// nothing on canary. Skips when AGENTMAIL_API_KEY is not set.
test.describe('AgentMail setup', () => {
  test.skip(!agentmailConfigured(), 'AGENTMAIL_API_KEY is not set');

  test('the suite inbox exists (created on first run) and can be read', async () => {
    const mail = new AgentMail();
    const inbox = await mail.ensureInbox();

    expect(inbox.email.toLowerCase()).toBe(suiteInboxAddress().toLowerCase());
    const again = await mail.ensureInbox();
    expect(again.inboxId).toBe(inbox.inboxId); // reused, not a second inbox

    const messages = await mail.list(inbox.inboxId);
    expect(Array.isArray(messages)).toBe(true);
    console.log(`AgentMail inbox ${inbox.email}: ${messages.length} recent message(s)`);
  });
});
