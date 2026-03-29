# claude-token-refresher

Automated OAuth token refresh and re-authentication for Claude Code. Keeps your Claude Max subscription tokens alive without manual intervention.

Solves two problems:
1. **Access tokens expire every ~5 hours** — refreshed automatically via a simple HTTP call
2. **Refresh tokens expire every ~2 weeks** — re-authenticated automatically via headless browser + Gmail IMAP

## Setup

### Prerequisites

- Node.js 18+
- A Claude Max (or Pro) subscription
- A Gmail account with an [App Password](https://myaccount.google.com/apppasswords) (requires 2FA enabled)

### Install

```bash
git clone <this-repo>
cd claude-token-refresher
npm install
npx playwright install chromium
```

### Configure

```bash
cp .env.example .env
```

Edit `.env`:

```
ANTHROPIC_EMAIL=you@gmail.com
GMAIL_USER=you@gmail.com
GMAIL_APP_PASSWORD=xxxx-xxxx-xxxx-xxxx
CLAUDE_REFRESH_TOKEN=              # optional, set if you already have one
```

## CLI Usage

All commands output token JSON to **stdout** and logs to **stderr**, so you can pipe/capture tokens cleanly.

```bash
# Try refresh first, fall back to full re-auth if needed
node src/cli.js auto

# Refresh only (uses CLAUDE_REFRESH_TOKEN env var or ~/.claude/.credentials.json)
node src/cli.js refresh

# Full re-auth only (launches headless browser, reads email)
node src/cli.js reauth

# Run with visible browser (for debugging)
HEADLESS=false node src/cli.js reauth
```

### `--save` flag

Add `--save` to any command to write the tokens to `~/.claude/.credentials.json` — the file Claude Code reads on Linux. This is the easiest way to keep Claude Code authenticated on a server.

```bash
# Refresh and update Claude Code's credentials file
node src/cli.js auto --save

# Full re-auth and save
node src/cli.js reauth --save
```

### Capture tokens in a script

```bash
source .env
export ANTHROPIC_EMAIL GMAIL_USER GMAIL_APP_PASSWORD CLAUDE_REFRESH_TOKEN

TOKENS=$(node src/cli.js auto 2>/dev/null)
ACCESS_TOKEN=$(echo "$TOKENS" | jq -r .accessToken)
REFRESH_TOKEN=$(echo "$TOKENS" | jq -r .refreshToken)
EXPIRES_AT=$(echo "$TOKENS" | jq -r .expiresAt)
```

## Library Usage

### Auto refresh (recommended)

Tries a token refresh first. If that fails (expired refresh token), falls back to a full browser-based re-auth.

```js
import { autoRefresh } from "claude-token-refresher";

const tokens = await autoRefresh({
  refreshToken: savedRefreshToken,     // optional
  email: "you@gmail.com",
  gmailUser: "you@gmail.com",
  gmailAppPassword: "xxxx-xxxx-xxxx-xxxx",
  log: console.error,                  // optional logger
});

// tokens = { accessToken, refreshToken, expiresAt, scopes }
```

### Refresh only

Pure HTTP — no browser, no email. Use this when you have a valid refresh token.

```js
import { refreshAccessToken } from "claude-token-refresher";

const tokens = await refreshAccessToken(refreshToken);
```

### Full re-auth only

Launches a headless browser, logs into claude.ai, reads the magic link from Gmail, and completes the OAuth flow.

```js
import { reauthenticate } from "claude-token-refresher";

const tokens = await reauthenticate({
  email: "you@gmail.com",
  gmailUser: "you@gmail.com",
  gmailAppPassword: "xxxx-xxxx-xxxx-xxxx",
  headless: true,                       // default; set false for debugging
  log: console.error,
});
```

### Save/read credentials

```js
import { saveCredentials, readCredentials, readRefreshToken } from "claude-token-refresher";

// Write tokens to ~/.claude/.credentials.json
await saveCredentials(tokens);

// Read the full credentials object
const creds = await readCredentials();

// Read just the refresh token (for passing to refreshAccessToken)
const refreshToken = await readRefreshToken();
```

### Long-running app pattern

```js
import { refreshAccessToken, reauthenticate } from "claude-token-refresher";

let tokens = loadTokensFromStorage();

async function getValidToken() {
  if (Date.now() > tokens.expiresAt - 5 * 60 * 1000) {
    try {
      tokens = await refreshAccessToken(tokens.refreshToken);
    } catch {
      tokens = await reauthenticate({
        email: process.env.ANTHROPIC_EMAIL,
        gmailUser: process.env.GMAIL_USER,
        gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
      });
    }
    saveTokensToStorage(tokens);
  }
  return tokens.accessToken;
}
```

## Token output format

All methods return the same shape:

```json
{
  "accessToken": "sk-ant-oat01-...",
  "refreshToken": "sk-ant-ort01-...",
  "expiresAt": 1774900000000,
  "scopes": ["user:profile", "user:inference", "user:sessions:claude_code", "user:mcp_servers", "user:file_upload"]
}
```

- `expiresAt` is a Unix timestamp in milliseconds
- `refreshToken` changes on every refresh (token rotation) — always save the latest one
- Refreshing immediately invalidates the previous access token

## How it works

### Token refresh (every ~5 hours)

A simple POST to `https://platform.claude.com/v1/oauth/token` with the refresh token. No browser needed.

### Full re-auth (every ~2 weeks)

1. Launches headless Chromium with [stealth plugin](https://github.com/nicedayfor/puppeteer-extra-plugin-stealth) to bypass Cloudflare
2. Navigates to `claude.ai/login`, fills in your email, submits the form
3. Polls your Gmail inbox via IMAP for the magic link email from Anthropic
4. Navigates to the magic link to authenticate the browser session
5. Navigates to the OAuth authorize endpoint, clicks "Authorize"
6. Captures the authorization code from the redirect
7. Exchanges the code (with PKCE) for fresh tokens

## Cron example

Refresh tokens every 4 hours and update Claude Code's credentials:

```
0 */4 * * * cd /path/to/claude-token-refresher && source .env && export ANTHROPIC_EMAIL GMAIL_USER GMAIL_APP_PASSWORD && node src/cli.js auto --save 2>>/var/log/claude-refresh.log
```

## Docker swarm usage

Write tokens to a shared volume that your containers mount:

```bash
TOKENS=$(node src/cli.js auto 2>/dev/null)
echo "$TOKENS" > /shared/claude-tokens.json
```

Containers read `/shared/claude-tokens.json` to get the current access token.
