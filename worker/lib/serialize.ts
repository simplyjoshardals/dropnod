// One serializer per role. Each names every field it returns: a database row is never sent as is.
import type { CustomerCard, RiderCard, VendorCard } from "../../shared/card";
import { MAX_PIN_TRIES } from "../../shared/status";
import type { CardRow } from "./types";

export function toVendorCard(
  row: CardRow,
  extra: { now: number; contactOptIn: boolean; links: VendorCard["links"] },
): VendorCard {
  return {
    role: "v",
    passNo: row.id.slice(0, 4),
    version: row.version,
    status: row.status,
    serverNow: extra.now,
    vendorName: row.vendor_name,
    vendorPhone: row.vendor_phone,
    buyerName: row.buyer_name,
    buyerPhone: row.buyer_phone,
    item: row.item,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    rider: row.rider_name && row.rider_phone ? { name: row.rider_name, phone: row.rider_phone } : null,
    landmark: row.landmark,
    gateCode: row.gate_code,
    instruction: row.instruction,
    lat: row.lat,
    lng: row.lng,
    buyerSeenAt: row.buyer_seen_at,
    reschedule:
      row.reschedule_start !== null || row.reschedule_note !== null
        ? { windowStart: row.reschedule_start, note: row.reschedule_note }
        : null,
    pinLocked: row.pin_attempts >= MAX_PIN_TRIES,
    delivered:
      row.delivered_at !== null && row.delivered_via !== null
        ? { at: row.delivered_at, via: row.delivered_via, reason: row.no_pin_reason }
        : null,
    contactOptIn: extra.contactOptIn,
    links: extra.links,
  };
}

/**
 * The customer's view. Written out field by field, on purpose: a shortcut such as spreading the row
 * or reusing the vendor shape is how a phone number or a link would leak. The customer gets the PIN
 * and the vendor's phone, and never a link or their own number.
 */
export function toCustomerCard(row: CardRow, extra: { now: number }): CustomerCard {
  return {
    role: "c",
    passNo: row.id.slice(0, 4),
    version: row.version,
    status: row.status,
    serverNow: extra.now,
    vendorName: row.vendor_name,
    vendorPhone: row.vendor_phone,
    buyerName: row.buyer_name,
    item: row.item,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    rider: row.rider_name && row.rider_phone ? { name: row.rider_name, phone: row.rider_phone } : null,
    landmark: row.landmark,
    gateCode: row.gate_code,
    instruction: row.instruction,
    lat: row.lat,
    lng: row.lng,
    deliveryPin: row.delivery_pin,
    reschedule:
      row.reschedule_start !== null || row.reschedule_note !== null
        ? { windowStart: row.reschedule_start, note: row.reschedule_note }
        : null,
  };
}

/**
 * The rider's view. Never the PIN (only the customer has it), never the vendor's phone, never a link,
 * never the other reschedule details or the PIN attempt count itself.
 */
export function toRiderCard(row: CardRow, extra: { now: number }): RiderCard {
  return {
    role: "r",
    passNo: row.id.slice(0, 4),
    version: row.version,
    status: row.status,
    serverNow: extra.now,
    vendorName: row.vendor_name,
    buyerName: row.buyer_name,
    item: row.item,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    rider: row.rider_name && row.rider_phone ? { name: row.rider_name, phone: row.rider_phone } : null,
    landmark: row.landmark,
    gateCode: row.gate_code,
    instruction: row.instruction,
    lat: row.lat,
    lng: row.lng,
    buyerPhone: row.buyer_phone,
    pinTriesLeft: Math.max(0, MAX_PIN_TRIES - row.pin_attempts),
  };
}
