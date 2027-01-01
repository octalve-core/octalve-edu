import { createHash, timingSafeEqual } from "node:crypto";

// The set-up token (task 0096): what the operator puts in SETUP_TOKEN and types once into /setup.
//   Solo             optional, as it always was: whatever is set is asked for.
//   several schools  required: /setup exists only while a token of at least SETUP_TOKEN_MIN_LENGTH characters is set (see `setupKind` in ./status.ts).

export const SETUP_TOKEN_MIN_LENGTH = 16;

/// The token this server expects, or null when none is set. Spaces around it are not part of it (the form trims what is typed too).
export const expectedSetupToken = (): string | null => process.env.SETUP_TOKEN?.trim() || null;

const digest = (value: string) => createHash("sha256").update(value).digest();

/// Compared as digests, so how long the answer takes says nothing about the token, not even its length.
export const setupTokenMatches = (expected: string, provided: string): boolean =>
  timingSafeEqual(digest(expected), digest(provided.trim()));
