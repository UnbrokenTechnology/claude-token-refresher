#!/usr/bin/env node

import { refreshAccessToken } from "./refresh.js";
import { reauthenticate } from "./reauth.js";
import { autoRefresh } from "./index.js";
import { saveCredentials, readRefreshToken } from "./credentials.js";

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith("--")) || "auto";
const shouldSave = args.includes("--save");

function env(key, required = true) {
  const val = process.env[key];
  if (required && !val) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
  return val;
}

function log(msg) {
  console.error(`[claude-token-refresher] ${msg}`);
}

async function main() {
  let tokens;

  switch (command) {
    case "refresh": {
      const refreshToken =
        process.env.CLAUDE_REFRESH_TOKEN || (await readRefreshToken());
      if (!refreshToken) {
        console.error(
          "No refresh token found. Set CLAUDE_REFRESH_TOKEN or run 'reauth' first.",
        );
        process.exit(1);
      }
      tokens = await refreshAccessToken(refreshToken);
      break;
    }

    case "reauth": {
      tokens = await reauthenticate({
        email: env("ANTHROPIC_EMAIL"),
        gmailUser: env("GMAIL_USER"),
        gmailAppPassword: env("GMAIL_APP_PASSWORD"),
        headless: process.env.HEADLESS !== "false",
        log,
      });
      break;
    }

    case "auto": {
      const refreshToken =
        process.env.CLAUDE_REFRESH_TOKEN || (await readRefreshToken());
      tokens = await autoRefresh({
        refreshToken: refreshToken || undefined,
        email: env("ANTHROPIC_EMAIL"),
        gmailUser: env("GMAIL_USER"),
        gmailAppPassword: env("GMAIL_APP_PASSWORD"),
        headless: process.env.HEADLESS !== "false",
        log,
      });
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      console.error(
        "Usage: claude-token-refresher [refresh|reauth|auto] [--save]",
      );
      process.exit(1);
  }

  if (shouldSave) {
    await saveCredentials(tokens);
    log("Credentials saved to ~/.claude/.credentials.json");
  }

  // Output tokens as JSON on stdout (logs go to stderr)
  console.log(JSON.stringify(tokens, null, 2));
}

main().catch((err) => {
  console.error(`[claude-token-refresher] Fatal: ${err.message}`);
  process.exit(1);
});
