// What goes into the WhatsApp messages, and the links that open them. Pure functions, so they can be tested.
import { formatDay, formatWindow, lagosHour } from "@/shared/lagos";

export interface ShareCard {
  vendorName: string;
  buyerName: string;
  item: string;
  windowStart: number;
  rider: { name: string; phone: string } | null;
  /** The pass number (e.g. KY3F), so a vendor with many deliveries can tell which one a message is about. */
  passNo?: string;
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

/** The same inside a sentence: "today, …" and "tomorrow, …" as they are, a date as "on Tue 22 Dec, …". */
function onWhen(card: ShareCard, now: number): string {
  const day = formatDay(card.windowStart, now);
  return `${day === "today" || day === "tomorrow" ? "" : "on "}${when(card, now)}`;
}

/** Paragraphs with a blank line between them, so the message reads well in WhatsApp. The link sits alone on its last line. */
function lines(...paragraphs: string[]): string {
  return paragraphs.join("\n\n");
}

export function customerMessage(card: ShareCard, link: string, now: number): string {
  return lines(
    `${greeting(now)} ${firstName(card.buyerName)}.`,
    `${card.vendorName} is sending your ${card.item} ${onWhen(card, now)}.`,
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

/** From the customer to the vendor, once they have confirmed. `now` is the server's time, so "tomorrow" is right. */
export function vendorReplyMessage(card: ShareCard, now: number): string {
  return lines(
    `${greeting(now)}.`,
    `This is ${firstName(card.buyerName)}. I can receive my ${card.item} ${onWhen(card, now)}${card.passNo ? ` (pass ${card.passNo.toUpperCase()})` : ""}.`,
  );
}

/** From the customer to the vendor when the time has passed. It does not say "confirmed": they may never have tapped Yes. */
export function vendorLateMessage(card: ShareCard, now: number): string {
  return lines(
    `${greeting(now)}.`,
    `This is ${firstName(card.buyerName)}. The time for my ${card.item} has passed (${when(card, now)}${card.passNo ? `, pass ${card.passNo.toUpperCase()}` : ""}). Is it still coming?`,
  );
}

/** A note to yourself, so the private link stays in your own WhatsApp chat. */
export function yourLinkMessage(card: ShareCard, link: string, now: number): string {
  return lines(
    `My private DropNod link for ${firstName(card.buyerName)}'s delivery (${card.item}, ${when(card, now)}).`,
    `Keep it safe:\n${link}`,
  );
}

/** What the vendor did with a customer's new-time request (or with the window): the three messages below. */
export type NewTimeKind = "approved" | "kept" | "moved";

/**
 * From the vendor to the customer after answering a new time or changing the window. `card` is the card AFTER the
 * answer, so `when` is the time that now holds. Approved needs no reply from the customer; the other two ask them to
 * say yes to the time again, because the pass is back to awaiting.
 */
export function newTimeMessage(card: ShareCard, link: string, now: number, kind: NewTimeKind): string {
  const hello = `${greeting(now)} ${firstName(card.buyerName)}.`;
  switch (kind) {
    case "approved":
      return lines(hello, `${card.vendorName} has said yes. Your ${card.item} will come ${onWhen(card, now)}.`, `See it here:\n${link}`);
    case "kept":
      return lines(hello, `${card.vendorName} cannot move your ${card.item}. The time stays ${when(card, now)}.`, `Please confirm here:\n${link}`);
    case "moved":
      return lines(hello, `${card.vendorName} has set a new time for your ${card.item}: ${when(card, now)}.`, `Please confirm here:\n${link}`);
  }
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
