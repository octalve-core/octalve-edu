import fs from "node:fs/promises";
import path from "node:path";
import { devToolsEnabled } from "@/lib/dev-tools";
import { recordDevEmail } from "@/lib/dev/email-inbox";
import { renderEmailHtml } from "@/lib/email/render";

// Outgoing email (domain-implementation-plan.md §0.5.C, §0.5.F): one tiny interface, four implementations
// chosen by EMAIL_TRANSPORT.
//   resend   — production. Uses RESEND_API_KEY and EMAIL_FROM. (Plain fetch: no SDK dependency.)
//   console  — development. Prints the whole message, link included, to the server log.
//   file     — tests. Appends one JSON line per message to EMAIL_FILE; the tests read it as the inbox.
//   inbox    — local and staging. Keeps the last 50 messages in memory for the in-app dev inbox widget (see
//              lib/dev-tools.ts for when that exists — never in production).
// Unset: `resend` when RESEND_API_KEY is present, else `inbox` when the dev tools are on, otherwise `console` —
// with a loud warning in production, because a reset link printed to a log is not delivered to anyone.
//
// A send failure is logged and swallowed by the caller: showing it to the requester would be an oracle
// for "this address has an account".
//
// A message is plain text. The page that goes with it is drawn from that text here, in one place (lib/email/render.ts,
// task 0079), so no message builder makes markup and none can forget it.

export type EmailMessage = { to: string; subject: string; text: string };

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

/// What an implementation is given: the message, and the same words drawn as a page.
type Carrier = { send(message: EmailMessage & { html: string }): Promise<void> };

/// The service refuses requests that come too fast (429). It did not take the message, so sending it again after a pause
/// cannot deliver it twice, and a lost invitation or reset link leaves a person with no way in. The pause is uneven, so
/// senders that were refused together do not come back together.
const RETRY_AFTER_MS = [1000, 3000];

const resend: Carrier = {
  async send(message) {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from) throw new Error("EMAIL_TRANSPORT=resend needs RESEND_API_KEY and EMAIL_FROM");
    for (let attempt = 0; ; attempt++) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
      });
      if (res.ok) return;
      if (res.status !== 429 || attempt >= RETRY_AFTER_MS.length) throw new Error(`Resend responded ${res.status}`);
      await new Promise((done) => setTimeout(done, RETRY_AFTER_MS[attempt] * (1 + Math.random() / 2)));
    }
  },
};

const consoleTransport: Carrier = {
  async send(message) {
    console.log(`[EMAIL → ${message.to}] ${message.subject}\n${message.text}\n`);
  },
};

const fileTransport: Carrier = {
  async send(message) {
    const file = process.env.EMAIL_FILE;
    if (!file) throw new Error("EMAIL_TRANSPORT=file needs EMAIL_FILE");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.appendFile(file, JSON.stringify({ ...message, at: new Date().toISOString() }) + "\n");
  },
};

/// Refuses to run unless the dev tools are on: a buffer nobody is allowed to read would swallow mail silently.
/// Logs one line — never the body, so a reset link doesn't end up in a log file.
const inboxTransport: Carrier = {
  async send(message) {
    if (!devToolsEnabled()) {
      throw new Error("EMAIL_TRANSPORT=inbox needs the dev tools enabled (APP_ENV / DEV_TOOLS — see lib/dev-tools.ts)");
    }
    recordDevEmail(message);
    console.log(`[EMAIL → ${message.to}] ${message.subject} — captured in the dev inbox`);
  },
};

let warned = false;

function chosenCarrier(): Carrier {
  const chosen = process.env.EMAIL_TRANSPORT || (process.env.RESEND_API_KEY ? "resend" : devToolsEnabled() ? "inbox" : "console");
  if (chosen === "console" && process.env.NODE_ENV === "production" && !warned) {
    warned = true;
    console.warn(
      "[email] EMAIL_TRANSPORT=console in production: reset links are printed to this log and delivered to no one. " +
        "Set RESEND_API_KEY and EMAIL_FROM.",
    );
  }
  if (chosen === "resend") return resend;
  if (chosen === "file") return fileTransport;
  if (chosen === "console") return consoleTransport;
  if (chosen === "inbox") return inboxTransport;
  throw new Error(`Unknown EMAIL_TRANSPORT "${chosen}" (resend | console | file | inbox)`);
}

export function getEmailTransport(): EmailTransport {
  const carrier = chosenCarrier();
  return { send: (message) => carrier.send({ ...message, html: renderEmailHtml(message) }) };
}

/// Sends, and never throws: callers run this where a failure must not change the response.
export async function sendEmailQuietly(message: EmailMessage): Promise<boolean> {
  try {
    await getEmailTransport().send(message);
    return true;
  } catch (error) {
    console.error("[email] send failed:", error instanceof Error ? error.message : error);
    return false;
  }
}
