/**
 * Personal-data redaction for sites that are not the user's own local app
 * (CaptureOptions.redactPersonalData). On a real website the text around what the user points at
 * can be someone's email, phone or bank details; the agent needs the structure, not those.
 *
 * The rules err on the side of redacting: a 9-digit order number is lost too, which is the
 * right trade on a site the user does not own. Opt-in, so local dev apps keep every character.
 */

export const REDACTED_PERSONAL = "[redacted]";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** Two letters, two check digits, then 11–30 letters/digits, optionally grouped by spaces. */
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g;

/**
 * Nine or more digits with light separators: phone numbers ("+34 612 345 678",
 * "(555) 123-4567"), card numbers ("4111 1111 1111 1111") and account numbers. Dates and times
 * have at most 8 digits, so "2026-09-27 18:30" survives.
 */
const LONG_NUMBER = /\+?\(?\d(?:[ .\-/()]{0,2}\d){8,}/g;

/**
 * API keys, session ids, JWT parts, hashes: long runs of word characters mixing letters and
 * digits. 24 characters keeps ordinary long words and most CSS-module class names.
 */
const TOKEN_CANDIDATE = /[A-Za-z0-9_\-+=]{24,}/g;

function isTokenLike(value: string): boolean {
  return /\d/.test(value) && /[A-Za-z]/.test(value);
}

/** `text` with emails, phone/card/IBAN-like numbers and token-like strings replaced by [redacted]. */
export function redactPersonalText(text: string): string {
  return text
    .replace(EMAIL, REDACTED_PERSONAL)
    .replace(IBAN, REDACTED_PERSONAL)
    .replace(TOKEN_CANDIDATE, (match) => (isTokenLike(match) ? REDACTED_PERSONAL : match))
    .replace(LONG_NUMBER, REDACTED_PERSONAL);
}
