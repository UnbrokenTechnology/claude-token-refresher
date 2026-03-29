export const OAUTH = {
  CLIENT_ID: "9d1c250a-e61b-44d9-88ed-5944d1962f5e",
  TOKEN_URL: "https://platform.claude.com/v1/oauth/token",
  AUTHORIZE_URL: "https://platform.claude.com/oauth/authorize",
  MANUAL_REDIRECT_URL: "https://platform.claude.com/oauth/code/callback",
  PLATFORM_BASE: "https://platform.claude.com",
  SCOPES: [
    "user:profile",
    "user:inference",
    "user:sessions:claude_code",
    "user:mcp_servers",
    "user:file_upload",
  ],
};

export const GMAIL_IMAP = {
  HOST: "imap.gmail.com",
  PORT: 993,
};

// How long to wait for the verification email (ms)
export const EMAIL_POLL_TIMEOUT = 60_000;
// How often to check for new email (ms)
export const EMAIL_POLL_INTERVAL = 3_000;
