import type { Status } from "../../shared/status";

/** One row of the cards table (snake_case, exactly as stored). Never send this to a client. */
export interface CardRow {
  id: string;
  request_id: string;
  buyer_name: string;
  buyer_phone: string | null;
  item: string;
  vendor_phone: string;
  vendor_name: string;
  window_start: number;
  window_end: number;
  status: Status;
  rider_name: string | null;
  rider_phone: string | null;
  rider_version: number;
  landmark: string | null;
  gate_code: string | null;
  instruction: string | null;
  lat: number | null;
  lng: number | null;
  reschedule_start: number | null;
  reschedule_note: string | null;
  delivery_pin: string;
  pin_attempts: number;
  delivered_at: number | null;
  delivered_via: "PIN" | "NO_PIN" | null;
  no_pin_reason: string | null;
  buyer_seen_at: number | null;
  version: number;
  created_at: number;
  updated_at: number;
  expires_at: number;
}
