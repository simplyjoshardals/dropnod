// Response shapes from docs/BACKEND_CONTRACT.md §3. Types only: the Worker builds them,
// the screens read them. One shape per role, so a screen can never see another role's fields.
import type { Status } from "./status";

export type ErrorCode =
  | "INVALID_INPUT"
  | "FORBIDDEN"
  | "GONE"
  | "CONFLICT"
  | "NOT_ALLOWED"
  | "WRONG_PIN"
  | "PIN_LOCKED"
  | "RATE_LIMITED"
  | "UNAVAILABLE";

export interface BaseCard {
  /** First 4 letters or digits of the card id. Display only. */
  passNo: string;
  version: number;
  status: Status;
  /** Server time, so "window passed" does not trust the phone clock. */
  serverNow: number;
  vendorName: string;
  buyerName: string;
  item: string;
  windowStart: number;
  windowEnd: number;
  rider: { name: string; phone: string } | null;
}

export interface Place {
  landmark: string | null;
  gateCode: string | null;
  instruction: string | null;
  lat: number | null;
  lng: number | null;
}

export interface VendorCard extends BaseCard, Place {
  role: "v";
  vendorPhone: string;
  buyerPhone: string | null;
  buyerSeenAt: number | null;
  reschedule: { windowStart: number | null; note: string | null } | null;
  pinLocked: boolean;
  delivered: { at: number; via: "PIN" | "NO_PIN"; reason: string | null } | null;
  contactOptIn: boolean;
  /** Paths, not full URLs: the page adds its own address. */
  links: { vendor: string; customer: string; rider: string };
}

/** What the customer's link shows. No link of any kind, and no buyer phone (it is their own). */
export interface CustomerCard extends BaseCard, Place {
  role: "c";
  vendorPhone: string;
  /** The code the customer gives the rider when the parcel arrives. Only the customer ever gets it. */
  deliveryPin: string;
  reschedule: { windowStart: number | null; note: string | null } | null;
}

/** What the rider's link shows. Never the PIN, never a link. */
export interface RiderCard extends BaseCard, Place {
  role: "r";
  vendorPhone: string;
  buyerPhone: string | null;
  pinTriesLeft: number;
}

export type AnyCard = CustomerCard | RiderCard | VendorCard;

export interface ApiError {
  error: { code: ErrorCode; fields?: Record<string, string>; triesLeft?: number };
  /** Sent with CONFLICT: the fresh card, so the screen can show it at once. */
  card?: AnyCard;
}
