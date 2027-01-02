import bcrypt from "bcryptjs";
import { createHmac, randomInt, randomUUID } from "node:crypto";

// The access code itself (task 0108, ADR 0020): made here, kept only as a slow hash keyed with a server secret.

/// No 0, 1, I, L or O: a code is read off paper and typed.
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 8;
/// Lower than a password's: the key below makes a stolen table useless without the secret, and a class's slips are made in one request.
const COST = 10;

/// A new code with at least one letter and one digit.
export function newCode(): string {
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    if (/[A-Z]/.test(code) && /[0-9]/.test(code)) return code;
  }
}

/// As it is printed: two groups of four.
export const printedCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;
/// As it was typed: any capitals, with or without the dash and spaces.
export const typedCode = (typed: string): string => typed.toUpperCase().replace(/[\s-]/g, "");

/// The server secret. No fallback: without it no code is made and none works.
export function accessCodeSecret(): string | null {
  const secret = process.env.ACCESS_CODE_SECRET ?? "";
  return secret.length >= 32 ? secret : null;
}

/// Bound to the school and to whose code it is, so a hash copied elsewhere opens nothing.
const keyed = (code: string, tenantId: string, ownerId: string, secret: string) =>
  createHmac("sha256", secret).update(`${tenantId}\n${ownerId}\n${code}`).digest("base64");

export const hashCode = (code: string, tenantId: string, ownerId: string, secret: string): Promise<string> =>
  bcrypt.hash(keyed(code, tenantId, ownerId, secret), COST);

const DUMMY_HASH = bcrypt.hashSync(randomUUID(), COST);

/// Always one comparison, against a dummy where there is nothing to compare with.
export const codeMatches = (code: string, hash: string | null, tenantId: string, ownerId: string, secret: string): Promise<boolean> =>
  bcrypt.compare(keyed(code, tenantId, ownerId, secret), hash ?? DUMMY_HASH);
