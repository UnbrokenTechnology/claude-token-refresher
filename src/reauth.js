import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { generatePKCE, generateState } from "./pkce.js";
import { pollForMagicLinkUrl } from "./gmail.js";
import { OAUTH } from "./config.js";

chromium.use(StealthPlugin());

/**
 * Perform a full re-authentication using a headless browser:
 *   1. Navigate to claude.ai/login (avoids Cloudflare challenge on /oauth/authorize)
 *   2. Fill in email and submit
 *   3. Poll Gmail for the magic link
 *   4. Navigate to the magic link to authenticate the session
 *   5. Navigate to the OAuth authorize URL (now authenticated)
 *   6. Click Authorize on the consent screen
 *   7. Capture the redirect with the authorization code
 *   8. Exchange the code + PKCE verifier for tokens
 *
 * @param {object} opts
 * @param {string} opts.email - Anthropic account email
 * @param {string} opts.gmailUser - Gmail address for IMAP
 * @param {string} opts.gmailAppPassword - Google App Password
 * @param {number} [opts.emailTimeout] - Max ms to wait for verification email
 * @param {boolean} [opts.headless=true] - Run browser headlessly
 * @param {(msg: string) => void} [opts.log] - Optional logger
 * @returns {Promise<{accessToken: string, refreshToken: string, expiresAt: number, scopes: string[]}>}
 */
export async function reauthenticate({
  email,
  gmailUser,
  gmailAppPassword,
  emailTimeout,
  headless = true,
  log = () => {},
}) {
  const { verifier, challenge } = generatePKCE();
  const state = generateState();

  const authorizeUrl =
    `https://claude.ai/oauth/authorize?` +
    new URLSearchParams({
      code: "true",
      client_id: OAUTH.CLIENT_ID,
      response_type: "code",
      redirect_uri: OAUTH.MANUAL_REDIRECT_URL,
      scope: OAUTH.SCOPES.join(" "),
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
    });

  log("Launching browser...");
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext();

  try {
    const page = await context.newPage();

    // Step 1: Navigate to the login page directly
    log("Navigating to login page...");
    await page.goto("https://claude.ai/login", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForTimeout(3000);

    // Step 2: Fill in email and submit
    log("Entering email...");
    const emailInput = page.locator("#email");
    await emailInput.waitFor({ timeout: 15000 });
    await emailInput.fill(email);

    const beforeSend = new Date();

    await page.locator("[data-testid=continue]").click();

    // Wait for the page to transition to "check your email" state
    await page.waitForTimeout(3000);

    log("Login email requested. Polling Gmail for magic link...");

    // Step 3: Poll Gmail for the magic link URL
    const magicLinkUrl = await pollForMagicLinkUrl({
      user: gmailUser,
      appPassword: gmailAppPassword,
      since: new Date(beforeSend.getTime() - 30_000),
      ...(emailTimeout && { timeout: emailTimeout }),
    });

    log("Magic link found. Navigating to authenticate session...");

    // Step 4: Navigate to the magic link to authenticate the browser session
    await page
      .goto(magicLinkUrl, { waitUntil: "domcontentloaded", timeout: 60000 })
      .catch(() => {});
    // Wait for authentication to settle
    await page.waitForTimeout(3000);

    // Step 5: Now navigate to the OAuth authorize URL with an authenticated session
    log("Navigating to OAuth authorize URL...");

    // Set up redirect listener BEFORE navigating
    const codePromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Timed out waiting for OAuth redirect")),
        60000,
      );

      page.on("framenavigated", (frame) => {
        checkForCode(frame.url(), resolve, timeout);
      });

      context.on("page", async (newPage) => {
        newPage.on("framenavigated", (frame) => {
          checkForCode(frame.url(), resolve, timeout);
        });
      });

      page.route(OAUTH.MANUAL_REDIRECT_URL + "**", (route) => {
        checkForCode(route.request().url(), resolve, timeout);
        route.abort().catch(() => {});
      });
    });

    function checkForCode(url, resolve, timeout) {
      try {
        const u = new URL(url);
        const code = u.searchParams.get("code");
        if (code && u.pathname.includes("/callback")) {
          clearTimeout(timeout);
          resolve(code);
        }
      } catch {}
    }

    await page.goto(authorizeUrl, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    // Step 6: Click the "Authorize" button on the consent screen (if present)
    log("Waiting for OAuth consent screen...");
    const authorizeButton = page.getByRole("button", { name: /authorize/i });
    try {
      await authorizeButton.waitFor({ timeout: 15000 });
      log("Clicking Authorize...");
      await authorizeButton.click();
    } catch {
      log("  (no authorize button found, may have auto-redirected)");
    }

    log("Waiting for OAuth redirect...");
    const authCode = await codePromise;

    log("Authorization code received. Exchanging for tokens...");

    // Step 7: Exchange authorization code for tokens
    const tokenRes = await fetch(OAUTH.TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code: authCode,
        redirect_uri: OAUTH.MANUAL_REDIRECT_URL,
        client_id: OAUTH.CLIENT_ID,
        code_verifier: verifier,
        state,
      }),
    });

    if (!tokenRes.ok) {
      const body = await tokenRes.text().catch(() => "");
      throw new Error(`Token exchange failed (${tokenRes.status}): ${body}`);
    }

    const data = await tokenRes.json();
    log("Authentication complete.");

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
      scopes: (data.scope ?? "").split(" ").filter(Boolean),
    };
  } finally {
    await browser.close();
  }
}
