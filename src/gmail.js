import { ImapFlow } from "imapflow";
import { GMAIL_IMAP, EMAIL_POLL_TIMEOUT, EMAIL_POLL_INTERVAL } from "./config.js";

/**
 * Connect to Gmail via IMAP and poll for the Anthropic magic link URL.
 *
 * @param {object} opts
 * @param {string} opts.user - Gmail address
 * @param {string} opts.appPassword - Google App Password
 * @param {Date}   [opts.since] - Only look at emails received after this time
 * @param {number} [opts.timeout] - Max ms to wait for the email
 * @param {number} [opts.pollInterval] - Ms between polls
 * @returns {Promise<string>} The magic link URL
 */
export async function pollForMagicLinkUrl({
  user,
  appPassword,
  since = new Date(),
  timeout = EMAIL_POLL_TIMEOUT,
  pollInterval = EMAIL_POLL_INTERVAL,
}) {
  const client = new ImapFlow({
    host: GMAIL_IMAP.HOST,
    port: GMAIL_IMAP.PORT,
    secure: true,
    auth: { user, pass: appPassword },
    logger: false,
  });

  await client.connect();

  try {
    const deadline = Date.now() + timeout;

    while (Date.now() < deadline) {
      const url = await searchForMagicLink(client, since);
      if (url) return url;
      await sleep(pollInterval);
    }

    throw new Error(
      `Timed out after ${timeout / 1000}s waiting for Anthropic magic link email`,
    );
  } finally {
    await client.logout();
  }
}

async function searchForMagicLink(client, since) {
  const lock = await client.getMailboxLock("INBOX");

  try {
    const sinceDate = formatImapDate(since);
    const messages = await client.search({
      from: "anthropic.com",
      since: sinceDate,
    });

    if (!messages.length) return null;

    // Check messages from newest to oldest
    for (const uid of messages.reverse()) {
      const msg = await client.fetchOne(uid, { source: true });
      if (!msg?.source) continue;

      let body = msg.source.toString();

      // Check email date is after our "since" timestamp
      const dateMatch = body.match(/^Date:\s*(.+)$/m);
      if (dateMatch) {
        const emailDate = new Date(dateMatch[1]);
        if (emailDate < since) continue;
      }

      // Decode quoted-printable (soft line breaks + encoded chars)
      body = body
        .replace(/=\r?\n/g, "")
        .replace(/=([0-9A-F]{2})/gi, (_, hex) =>
          String.fromCharCode(parseInt(hex, 16)),
        );

      const url = extractMagicLinkUrl(body);
      if (url) return url;
    }

    return null;
  } finally {
    lock.release();
  }
}

/**
 * Extract the magic link URL from the email body.
 * Format: https://{domain}/magic-link#{nonce}:{base64email}
 */
function extractMagicLinkUrl(emailBody) {
  // The magic link URL contains /magic-link# followed by a hex nonce and base64 email
  const match = emailBody.match(
    /https?:\/\/[^\s"<>]*\/magic-link#[a-f0-9]{32}:[A-Za-z0-9+/=]+/,
  );
  return match?.[0] ?? null;
}

function formatImapDate(date) {
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${date.getDate()}-${months[date.getMonth()]}-${date.getFullYear()}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
