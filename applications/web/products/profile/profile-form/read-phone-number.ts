const MINIMUM_DIGITS = 7;
const MAXIMUM_DIGITS = 15;
const MAXIMUM_CHARACTERS = 30;
const DIGITS = `{${String(MINIMUM_DIGITS)},${String(MAXIMUM_DIGITS)}}`;

// Each mark is escaped, as the browser reads a `pattern` with the v flag.
const MARKS = String.raw`[ .\-\(\)]*`;
// The first and the last character that is not a space count in the length.
const LENGTH = String.raw`(?=\S(?:.{0,${String(MAXIMUM_CHARACTERS - 2)}}\S)?\s*$)`;
const NUMBER = String.raw`${LENGTH}\+?(?:${MARKS}\d)${DIGITS}${MARKS}`;

// The browser's `pattern` and the server's reading are both built from this. It
// allows spaces around the number, or alone, since both are trimmed away.
export const PHONE_PATTERN = String.raw`\s*(?:${NUMBER}\s*)?`;

const PHONE_NUMBER = new RegExp(`^(?:${PHONE_PATTERN})$`, "v");

export type PhoneNumberReading =
  | { readonly isRefused: false; readonly phone: string | undefined }
  | { readonly isRefused: true };

export function readPhoneNumber(text: string): PhoneNumberReading {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { isRefused: false, phone: undefined };
  }
  return PHONE_NUMBER.test(trimmed)
    ? { isRefused: false, phone: trimmed }
    : { isRefused: true };
}
