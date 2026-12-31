const DOLLAR_SIGN = "$";
const FORMATTABLE_TEXT = /^\$?[\d,]*$/;
const NON_DIGITS = /\D/g;
const DIGIT = /\d/;
const GROUP_BOUNDARY = /\B(?=(?:\d{3})+$)/g;

// The browser's `pattern` and the server's reading are both built from this, so
// they cannot disagree.
export const SALARY_PATTERN = String.raw`\$?(?:\d+|\d{1,3}(?:,\d{3})+)`;

export function digitsOf(text: string): string {
  return text.replaceAll(NON_DIGITS, "");
}

// Text such as "1.5" or "120k" comes back as it was, so it never becomes
// another number. Digits are grouped as text, not through Number, so a long
// amount is not rounded and zeros stay as typed.
export function formatSalaryText(text: string): string {
  const trimmed = text.trim();
  if (!FORMATTABLE_TEXT.test(trimmed)) {
    return text;
  }
  const digits = digitsOf(trimmed);
  if (digits === "") {
    return "";
  }
  return `${DOLLAR_SIGN}${digits.replaceAll(GROUP_BOUNDARY, ",")}`;
}

function digitsBefore(text: string, caret: number): number {
  return digitsOf(text.slice(0, caret)).length;
}

function positionAfterDigit(text: string, count: number): number {
  if (count === 0) {
    return text.startsWith(DOLLAR_SIGN) ? DOLLAR_SIGN.length : 0;
  }
  let seen = 0;
  for (let position = 0; position < text.length; position += 1) {
    seen += DIGIT.test(text.charAt(position)) ? 1 : 0;
    if (seen === count) {
      return position + 1;
    }
  }
  return text.length;
}

// After a forward delete the caret also steps over a comma it would stop in
// front of, so the next Delete removes a digit, not the same comma again.
export function caretAfterFormatting(
  before: { readonly text: string; readonly caret: number },
  after: string,
  isForwardDelete: boolean,
): number {
  const caret =
    after === before.text
      ? before.caret
      : positionAfterDigit(after, digitsBefore(before.text, before.caret));
  return isForwardDelete && after.charAt(caret) === "," ? caret + 1 : caret;
}
