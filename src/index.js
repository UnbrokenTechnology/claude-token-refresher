export { refreshAccessToken } from "./refresh.js";
export { reauthenticate } from "./reauth.js";
export { saveCredentials, readCredentials, readRefreshToken } from "./credentials.js";
export { OAUTH } from "./config.js";

/**
 * Try to refresh the access token. If that fails, perform a full re-auth.
 *
 * @param {object} opts
 * @param {string} [opts.refreshToken] - Existing refresh token to try first
 * @param {string} opts.email - Anthropic account email
 * @param {string} opts.gmailUser - Gmail address for IMAP
 * @param {string} opts.gmailAppPassword - Google App Password
 * @param {boolean} [opts.headless=true] - Run browser headlessly during re-auth
 * @param {(msg: string) => void} [opts.log]
 * @returns {Promise<{accessToken: string, refreshToken: string, expiresAt: number, scopes: string[]}>}
 */
export async function autoRefresh({
  refreshToken,
  email,
  gmailUser,
  gmailAppPassword,
  headless = true,
  log = () => {},
}) {
  if (refreshToken) {
    try {
      log("Attempting token refresh...");
      const { refreshAccessToken } = await import("./refresh.js");
      const tokens = await refreshAccessToken(refreshToken);
      log("Token refreshed successfully.");
      return tokens;
    } catch (err) {
      log(`Refresh failed (${err.message}), falling back to re-auth...`);
    }
  }

  const { reauthenticate } = await import("./reauth.js");
  return reauthenticate({ email, gmailUser, gmailAppPassword, headless, log });
}
