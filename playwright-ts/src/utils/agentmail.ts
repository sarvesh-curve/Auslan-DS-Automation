/**
 * Minimal AgentMail client (REST, https://docs.agentmail.to) so tests can read
 * emails the app sends: verification codes, temporary passwords, notices.
 *
 * Free tier: 3 inboxes and 100 emails a day, so the suite reuses one fixed
 * inbox (AGENTMAIL_INBOX) instead of creating one per run.
 */
import '../config/env';

const BASE_URL = process.env.AGENTMAIL_BASE_URL ?? 'https://api.agentmail.to/v0';
const DEFAULT_DOMAIN = 'agentmail.to';

export interface Inbox {
  inboxId: string;
  email: string;
}

export interface MailSummary {
  messageId: string;
  from: string;
  subject: string;
  timestamp: Date;
  preview: string;
}

export interface Mail extends MailSummary {
  /** Plain text: extracted text, else text, else HTML with tags removed. */
  body: string;
}

/** True when AGENTMAIL_API_KEY is set; specs that need email skip otherwise. */
export function agentmailConfigured(): boolean {
  return Boolean(process.env.AGENTMAIL_API_KEY);
}

/** Address of the shared suite inbox. AGENTMAIL_INBOX may be a full address or just a username. */
export function suiteInboxAddress(): string {
  const value = (process.env.AGENTMAIL_INBOX || 'auslan-ds-qa').trim();
  return value.includes('@') ? value : `${value}@${DEFAULT_DOMAIN}`;
}

type Json = Record<string, unknown>;

function summary(m: Json): MailSummary {
  return {
    messageId: String(m.message_id),
    from: String(m.from ?? ''),
    subject: String(m.subject ?? ''),
    timestamp: new Date(String(m.timestamp ?? m.created_at)),
    preview: String(m.preview ?? ''),
  };
}

function stripHtml(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export class AgentMail {
  private readonly apiKey: string;

  constructor(apiKey = process.env.AGENTMAIL_API_KEY) {
    if (!apiKey) throw new Error('AGENTMAIL_API_KEY is not set (see .env.example)');
    this.apiKey = apiKey;
  }

  /** Calls the API, retrying 429s after Retry-After (docs give no numeric limits). */
  private async call(
    method: string,
    path: string,
    body?: Json,
    allow: number[] = [404],
  ): Promise<{ status: number; json: Json }> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 429 && attempt < 5) {
        const wait = Number(res.headers.get('retry-after')) || 2 ** attempt;
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      const text = await res.text();
      const json = text ? (JSON.parse(text) as Json) : {};
      if (!res.ok && !allow.includes(res.status)) {
        throw new Error(`AgentMail ${method} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
      }
      return { status: res.status, json };
    }
  }

  /**
   * Returns the inbox for this address, creating it on first use. A key scoped
   * to message access gets 403 on inbox lookups; the address is then used as the
   * inbox id (the API accepts either) and the inbox must already exist.
   */
  async ensureInbox(address = suiteInboxAddress()): Promise<Inbox> {
    const [username, domain] = address.split('@');
    const existing = await this.call('GET', `/inboxes/${encodeURIComponent(address)}`, undefined, [403, 404]);
    if (existing.status === 403) {
      return { inboxId: address, email: address };
    }
    const found = existing.status === 404
      ? (await this.call('POST', '/inboxes', { username, domain, client_id: `auslan-ds-${username}` })).json
      : existing.json;
    return { inboxId: String(found.inbox_id), email: String(found.email ?? address) };
  }

  /** Newest first. `after` limits to messages received after that time. */
  async list(inboxId: string, after?: Date, limit = 20): Promise<MailSummary[]> {
    const query = new URLSearchParams({ limit: String(limit) });
    if (after) query.set('after', after.toISOString());
    const { json } = await this.call('GET', `/inboxes/${encodeURIComponent(inboxId)}/messages?${query}`);
    return ((json.messages as Json[]) ?? []).map(summary);
  }

  async get(inboxId: string, messageId: string): Promise<Mail> {
    const { json } = await this.call(
      'GET',
      `/inboxes/${encodeURIComponent(inboxId)}/messages/${encodeURIComponent(messageId)}`,
    );
    const body = String(json.extracted_text ?? json.text ?? '') || stripHtml(String(json.html ?? ''));
    return { ...summary(json), body };
  }

  /**
   * Polls until a message whose subject matches arrives after `after`.
   * The app queues mail (max 25 a minute), so allow a few minutes.
   */
  async waitFor(
    inboxId: string,
    { subject, after, timeoutMs = 5 * 60_000, pollMs = 10_000 }: { subject: RegExp; after: Date; timeoutMs?: number; pollMs?: number },
  ): Promise<Mail> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const hit = (await this.list(inboxId, after)).find((m) => subject.test(m.subject) && m.timestamp >= after);
      if (hit) return this.get(inboxId, hit.messageId);
      await new Promise((r) => setTimeout(r, pollMs));
    }
    throw new Error(`No email matching ${subject} in ${inboxId} within ${timeoutMs / 1000}s`);
  }
}
