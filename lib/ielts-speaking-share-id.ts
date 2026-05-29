import { randomBytes } from "node:crypto";

export function generateSpeakingShareId(): string {
  return randomBytes(12).toString("hex");
}
