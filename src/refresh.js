import { OAUTH } from "./config.js";

/**
 * Exchange a refresh token for a new access token.
 *
 * @param {string} refreshToken
 * @returns {Promise<{accessToken: string, refreshToken: string, expiresAt: number, scopes: string[]}>}
 */
export async function refreshAccessToken(refreshToken) {
  const res = await fetch(OAUTH.TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: OAUTH.CLIENT_ID,
      scope: OAUTH.SCOPES.join(" "),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Token refresh failed (${res.status}): ${body}`);
  }

  const data = await res.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
    scopes: (data.scope ?? "").split(" ").filter(Boolean),
  };
}
