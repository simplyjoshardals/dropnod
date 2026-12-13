// What goes into the WhatsApp messages, and the links that open them. Pure functions, so they can be tested.
import { formatDay, formatWindow, lagosHour } from "@/shared/lagos";

export interface ShareCard {
  vendorName: string;
  buyerName: string;
  item: string;
  windowStart: number;
  rider: { name: string; phone: string } | null;
}

/** "Good morning" before noon, "Good afternoon" until 5PM, then "Good evening". Lagos time. */
export function greeting(now: number): string {
  const hour = lagosHour(now);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** "Tunde Bakare" -> "Tunde". A name with no spaces stays whole. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** Day and time as people say it: "today, 2PM to 4PM", "Mon 14 Dec, 8AM to 10AM". */
function when(card: ShareCard, now: number): string {
  return `${formatDay(card.windowStart, now)}, ${formatWindow(card.windowStart)}`;
}

/** Paragraphs with a blank line between them, so the message reads well in WhatsApp. The link sits alone on its last line. */
function lines(...paragraphs: string[]): string {
  return paragraphs.join("\n\n");
}

export function customerMessage(card: ShareCard, link: string, now: number): string {
  return lines(
    `${greeting(now)} ${firstName(card.buyerName)}.`,
    `${card.vendorName} is sending your ${card.item} ${when(card, now)}.`,
    `Please confirm here:\n${link}`,
  );
}

export function riderMessage(card: ShareCard, link: string, now: number): string {
  const who = card.rider ? firstName(card.rider.name) : "";
  return lines(
    `${greeting(now)}${who ? ` ${who}` : ""}.`,
    `Delivery for ${firstName(card.buyerName)} from ${card.vendorName}, ${when(card, now)}.`,
    `Open this when you are on your way:\n${link}`,
  );
}

/** A note to yourself, so the private link stays in your own WhatsApp chat. */
export function yourLinkMessage(card: ShareCard, link: string, now: number): string {
  return lines(
    `My private DropNod link for ${firstName(card.buyerName)}'s delivery (${card.item}, ${when(card, now)}).`,
    `Keep it safe:\n${link}`,
  );
}

/**
 * https://wa.me/234…?text=…  opens that person's chat with the message typed in.
 * With no number, https://wa.me/?text=… lets the person choose the contact in WhatsApp.
 * The number is the stored form (234XXXXXXXXXX): digits only, no plus sign.
 */
export function whatsappUrl(phone: string | null, text: string): string {
  const digits = phone ? phone.replace(/\D/g, "") : "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
