// Nigerian mobile numbers. Stored as 234XXXXXXXXXX (13 digits), the form wa.me needs.
// Valid mobiles: 234 + 7, 8 or 9 + 0 or 1 + eight more digits (070x, 080x, 081x, 090x, 091x).
const MOBILE = /^[789][01]\d{8}$/;

/** Turns what a person typed into 234XXXXXXXXXX, or null if it is not a Nigerian mobile number. */
export function normalizePhone(input: string): string | null {
  const text = input.trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(text)) return null;
  const digits = text.replace(/^\+/, "").replace(/^00(?=234)/, "");

  let national: string;
  if (digits.startsWith("234")) {
    national = digits.slice(3);
    // +2340803... is a common slip: the 0 is not part of the international form.
    if (national.length === 11 && national.startsWith("0"))
      national = national.slice(1);
  } else if (digits.startsWith("0")) {
    national = digits.slice(1);
  } else {
    national = digits; // 803 123 4567, typed without the 0
  }
  return MOBILE.test(national) ? `234${national}` : null;
}

/** 2348031234567 -> "0803 123 4567". Returns the input unchanged if it is not a stored number. */
export function formatPhone(stored: string): string {
  const m = /^234(\d{3})(\d{3})(\d{4})$/.exec(stored);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : stored;
}
