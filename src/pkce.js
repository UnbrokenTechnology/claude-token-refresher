import { randomBytes, createHash } from "node:crypto";

export function generatePKCE() {
  // base64url of 48 bytes = 64 chars, plenty to slice 43 from after filtering
  const verifier = randomBytes(48)
    .toString("base64url")
    .slice(0, 43);

  const challenge = createHash("sha256")
    .update(verifier)
    .digest("base64url");

  return { verifier, challenge };
}

export function generateState() {
  return randomBytes(16).toString("hex");
}
