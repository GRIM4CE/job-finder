const CENTS_PER_WHOLE = 100;

/** Converts a whole-currency amount to a whole number of cents. */
export function toCents(amount: number): number {
  return Math.round(amount * CENTS_PER_WHOLE);
}

/** Converts a whole number of cents to a whole-currency amount. */
export function fromCents(cents: number): number {
  return cents / CENTS_PER_WHOLE;
}
