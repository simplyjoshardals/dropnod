// Capability links. A token is `cardId.role.signature`:
//   vendor   abc....v.SIG        customer  abc....c.SIG        rider  abc....r2.SIG (rider version 2)
// signature = HMAC-SHA256(TOKEN_SECRET, `v1|cardId|roleSegment`), base64url.
// The rider's version is inside the signed text, so a swap (version + 1) kills the old link,
// and a forged token is rejected before the database is touched.
import type { Role } from "../../shared/status";
import type { CardRow } from "./types";

const encoder = new TextEncoder();
const CARD_ID = /^[A-Za-z0-9_-]{6,64}$/;
const SIGNATURE = /^[A-Za-z0-9_-]{43}$/; // 32 bytes
const MAX_TOKEN_LENGTH = 160;
const MIN_SECRET_LENGTH = 32;

export interface ParsedToken {
  cardId: string;
  role: Role;
  /** Only for the rider. */
  riderVersion: number | null;
  /** The role part exactly as it appears in the token and in the signed text. */
  roleSegment: string;
  signature: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Fails closed: a missing or short secret must stop the Worker, not weaken the links. */
export function assertSecret(secret: unknown): string {
  if (typeof secret !== "string" || secret.length < MIN_SECRET_LENGTH) {
    throw new Error("TOKEN_SECRET is missing or shorter than 32 characters");
  }
  return secret;
}

function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(assertSecret(secret)), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

function roleSegment(role: Role, riderVersion?: number): string {
  if (role !== "r") return role;
  if (!Number.isInteger(riderVersion) || (riderVersion as number) < 1) {
    throw new Error("A rider token needs a rider version of 1 or more");
  }
  return `r${riderVersion}`;
}

const signedText = (cardId: string, segment: string) => `v1|${cardId}|${segment}`;

/** 128 random bits, 22 URL-safe characters. */
export function newCardId(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

export async function signToken(secret: string, cardId: string, role: Role, riderVersion?: number): Promise<string> {
  if (!CARD_ID.test(cardId)) throw new Error("Bad card id");
  const segment = roleSegment(role, riderVersion);
  const key = await hmacKey(secret);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(signedText(cardId, segment)));
  return `${cardId}.${segment}.${toBase64Url(new Uint8Array(mac))}`;
}

/** Shape check only. Says nothing about whether the signature is genuine. */
export function parseToken(token: string): ParsedToken | null {
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [cardId, segment, signature] = parts;
  if (!CARD_ID.test(cardId) || !SIGNATURE.test(signature)) return null;

  if (segment === "v" || segment === "c") {
    return { cardId, role: segment, riderVersion: null, roleSegment: segment, signature };
  }
  const rider = /^r([1-9][0-9]{0,8})$/.exec(segment);
  if (rider) {
    return { cardId, role: "r", riderVersion: Number(rider[1]), roleSegment: segment, signature };
  }
  return null;
}

/** Checks the signature only (no database). Uses crypto.subtle.verify, which compares in constant time. */
export async function verifyToken(secret: string, token: string): Promise<ParsedToken | null> {
  const key = await hmacKey(secret); // throws if the secret is unusable
  const parsed = parseToken(token);
  if (!parsed) return null;
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64Url(parsed.signature),
    encoder.encode(signedText(parsed.cardId, parsed.roleSegment)),
  );
  return ok ? parsed : null;
}

/**
 * Token -> the card and the role it grants, or null. Null for every kind of failure, so a caller
 * cannot tell a forged token from an expired card. Never log the token.
 */
export async function authorize(env: Env, token: string): Promise<{ card: CardRow; role: Role } | null> {
  const verified = await verifyToken(env.TOKEN_SECRET, token);
  if (!verified) return null;

  const card = await env.DB.prepare("SELECT * FROM cards WHERE id = ?1 AND expires_at > unixepoch()")
    .bind(verified.cardId)
    .first<CardRow>();
  if (!card) return null;

  if (verified.role === "r" && card.rider_version !== verified.riderVersion) return null;
  return { card, role: verified.role };
}
