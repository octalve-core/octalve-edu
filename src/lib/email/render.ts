import { brand } from "@/lib/brand";

// An e-mail is WORDS, and this is the one function that draws them as a page (task 0079). A message builder, a template or a person at the
// broadcast form writes plain text; that text goes out exactly as written, as one half of the e-mail, and the other half is the same words
// drawn here: who the message is from, the subject as the heading, paragraphs, and a button for a link.
//
// Markup is made here and nowhere else, and everything this is given is text: every character is escaped, so words that look like markup
// are read as words; a line becomes a button only when it is a whole, plain http(s) address; and nothing is fetched (no pictures, fonts or
// tracking). Styles are inline and the layout is tables because mail programs ignore style sheets.

// The light theme's colours (app/globals.css, app/brand.css), written out because a mail program reads no CSS variable. Every text colour
// is at least 4.5:1 on what it is drawn on.
const BRAND = "#4f46e5"; // --brand-strong, the filled button: white on it is 6.29:1; as text it is 6.01:1 on the page
const PAGE = "#f8fafc"; // --canvas
const LINE = "#e2e8f0"; // --line
const INK = "#0f172a"; // --fg
const MUTED = "#5b6b82"; // --fg-muted: 5.19:1 on the page

/// Escapes text for an HTML body or a double-quoted attribute.
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/// http(s) and then no space, quote, angle bracket or backslash, and no invisible or direction-changing character: the address is printed
/// for the reader to check, so it must read as what it is.
const ADDRESS = /^https?:\/\/[^\s<>"'`\\\p{C}]+$/iu;

/// The address a line is, when the whole line is a plain http(s) address of at most 2048 characters; else null, and the line stays text.
/// One with a user part (name@host) stays text too: a reader takes the name for the place it goes to.
function addressOf(line: string): URL | null {
  if (line.length > 2048 || !ADDRESS.test(line)) return null;
  try {
    const url = new URL(line);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

export const isSafeUrl = (value: string): boolean => addressOf(value) !== null;

/// What the button of the app's own account pages says, from where the link goes.
function pageLabel({ pathname }: URL): string | null {
  if (pathname === "/reset-password") return "Choose a new password";
  if (pathname === "/accept-invite") return "Accept the invitation";
  if (pathname === "/confirm-email") return "Confirm the new address";
  return null;
}

/// Any other link is named by the line right above it, when that line is short and ends with a colon ("View the invoice:"): the line is
/// taken off the paragraph and becomes the button. The address of a report card and of an invoice cannot say which it is (both are
/// /portal/g/<token>), and neither can one a school types, so the words do.
function takeLabel(lines: string[]): string | null {
  const above = lines.at(-1)?.trim() ?? "";
  const label = above.slice(0, -1).trimEnd();
  if (!above.endsWith(":") || above.length > 40 || label === "") return null;
  lines.pop();
  return label;
}

// `dir="auto"`: each paragraph runs the way its own words do, so Arabic typed into a message reads from the right.
function paragraph(lines: string[]): string {
  return `<p dir="auto" style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${INK};">${lines.map(escapeHtml).join("<br>")}</p>`;
}

function button(address: string, label: string): string {
  const href = escapeHtml(address);
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 12px;"><tr><td style="border-radius:10px;background:${BRAND};">` +
    `<a href="${href}" style="display:inline-block;padding:13px 26px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>` +
    `</td></tr></table>` +
    `<p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:${MUTED};">If the button does not work, copy this address into your browser:<br>` +
    `<a href="${href}" style="color:${BRAND};word-break:break-all;">${href}</a></p>`
  );
}

/// The message as an HTML document. `text` is split into paragraphs at blank lines and keeps its single line breaks; a line that is only a
/// web address becomes a button, with the address printed under it. `school` is the school a notice is from: its name heads the page,
/// because that is the name the reader knows. Without one (account mail) the product's name does.
export function renderEmailHtml(message: { subject: string; text: string; school?: string | null }): string {
  const body = message.text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((block) => {
      const out: string[] = [];
      let pending: string[] = [];
      const flush = () => {
        if (pending.length > 0) out.push(paragraph(pending));
        pending = [];
      };
      for (const line of block.split("\n").filter((text) => text.trim() !== "")) {
        const address = addressOf(line.trim());
        if (address) {
          const label = pageLabel(address) ?? takeLabel(pending) ?? "Open the link";
          flush();
          out.push(button(line.trim(), label));
        } else pending.push(line);
      }
      flush();
      return out.join("");
    })
    .join("");

  const product = escapeHtml(brand.name);
  const school = escapeHtml(message.school?.trim() ?? "");
  const title = escapeHtml(message.subject);
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${title}</title></head>` +
    `<body style="margin:0;padding:0;background:${PAGE};">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE};"><tr><td style="padding:28px 12px;">` +
    `<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">` +
    `<tr><td style="padding:0 4px 14px;font-size:20px;font-weight:700;color:${BRAND};">${school || product}</td></tr>` +
    `<tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:16px;padding:28px 28px 12px;">` +
    `<h1 dir="auto" style="margin:0 0 18px;font-size:22px;line-height:1.3;color:${INK};">${title}</h1>` +
    body +
    `</td></tr>` +
    `<tr><td style="padding:16px 8px 0;font-size:12px;line-height:1.5;color:${MUTED};text-align:center;">Sent by ${school ? `${school} through ${product}` : product}. ` +
    `This is an automatic message, so please do not reply to it.</td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}
