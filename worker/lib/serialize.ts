// One serializer per role. Each names every field it returns: a database row is never sent as is.
import type { VendorCard } from "../../shared/card";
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
    pinLocked: row.pin_attempts >= 5,
    delivered:
      row.delivered_at !== null && row.delivered_via !== null
        ? { at: row.delivered_at, via: row.delivered_via, reason: row.no_pin_reason }
        : null,
    contactOptIn: extra.contactOptIn,
    links: extra.links,
  };
}
