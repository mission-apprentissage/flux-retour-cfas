import crypto from "crypto";

import config from "@/config";

export function generateKey(size = 32, format = "base64") {
  const buffer = crypto.randomBytes(size);
  // @ts-expect-error
  return buffer.toString(format);
}

export function empreinteEmail(email: string): string {
  return crypto
    .createHmac("sha256", config.auth.user.jwtSecret)
    .update(`journal-email:${email.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 12);
}
