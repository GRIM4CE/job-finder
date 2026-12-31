const MICRODOLLARS_PER_MILLION_TOKENS = 1_000_000;

// In millionths of a dollar for each million input tokens. Output tokens are
// free.
const INPUT_PRICES: Readonly<Record<string, number>> = {
  "jev-1.16.0": 42_000,
};

function inputPriceOf(model: string): number {
  const price = Object.hasOwn(INPUT_PRICES, model)
    ? INPUT_PRICES[model]
    : undefined;
  if (price === undefined) {
    throw new Error(`No price is set for the model "${model}".`);
  }
  return price;
}

// Call it before a request, so a call is never made that could not be costed.
export function assertTypeSafeModelHasPrice(model: string): void {
  inputPriceOf(model);
}

// Rounded up: a fraction of a microdollar still costs one.
export function typesafeCostMicrodollars(
  model: string,
  inputTokens: number,
): number {
  return Math.ceil(
    (inputTokens * inputPriceOf(model)) / MICRODOLLARS_PER_MILLION_TOKENS,
  );
}
