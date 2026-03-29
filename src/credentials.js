import { readFile, writeFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const CREDENTIALS_PATH = join(homedir(), ".claude", ".credentials.json");

/**
 * Read existing credentials from ~/.claude/.credentials.json
 *
 * @returns {Promise<object|null>} The parsed credentials, or null if not found
 */
export async function readCredentials() {
  try {
    const raw = await readFile(CREDENTIALS_PATH, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Write tokens to ~/.claude/.credentials.json in the format Claude Code expects.
 *
 * @param {object} tokens - Token object from refresh/reauth
 * @param {string} tokens.accessToken
 * @param {string} tokens.refreshToken
 * @param {number} tokens.expiresAt
 * @param {string[]} tokens.scopes
 */
export async function saveCredentials(tokens) {
  const existing = await readCredentials();

  const credentials = {
    ...existing,
    claudeAiOauth: {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      scopes: tokens.scopes,
      // Preserve existing fields like subscriptionType and rateLimitTier
      ...existing?.claudeAiOauth,
      // But override the token fields with the new values
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      scopes: tokens.scopes,
    },
  };

  await mkdir(join(homedir(), ".claude"), { recursive: true });
  await writeFile(CREDENTIALS_PATH, JSON.stringify(credentials, null, 2));
}

/**
 * Read the refresh token from ~/.claude/.credentials.json
 *
 * @returns {Promise<string|null>}
 */
export async function readRefreshToken() {
  const creds = await readCredentials();
  return creds?.claudeAiOauth?.refreshToken ?? null;
}
