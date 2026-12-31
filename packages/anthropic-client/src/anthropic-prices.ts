type ModelPrice = {
  readonly inputMicrodollarsPerMillionTokens: number;
  readonly outputMicrodollarsPerMillionTokens: number;
};

const MICRODOLLARS_PER_MILLION_TOKENS = 1_000_000;

// Anthropic's list prices. The Claude Haiku 5.5 price holds for prompts up to
// 100,000 tokens.
const PRICES: Readonly<Record<string, ModelPrice>> = {
  "claude-haiku-5-5": {
    inputMicrodollarsPerMillionTokens: 100_000,
    outputMicrodollarsPerMillionTokens: 500_000,
  },
  "claude-sonnet-5-6": {
    inputMicrodollarsPerMillionTokens: 2_000_000,
    outputMicrodollarsPerMillionTokens: 10_000_000,
  },
  "claude-opus-5-6": {
    inputMicrodollarsPerMillionTokens: 4_000_000,
    outputMicrodollarsPerMillionTokens: 20_000_000,
  },
};

function priceOf(model: string): ModelPrice {
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (price === undefined) {
    throw new Error(`No price is set for the model "${model}".`);
  }
  return price;
}

// Call it before a request, so a call is never made that could not be costed.
export function assertModelHasPrice(model: string): void {
  priceOf(model);
}

// Rounded up: a fraction of a microdollar still costs one.
export function callCostMicrodollars(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const price = priceOf(model);
  return Math.ceil(
    (inputTokens * price.inputMicrodollarsPerMillionTokens +
      outputTokens * price.outputMicrodollarsPerMillionTokens) /
      MICRODOLLARS_PER_MILLION_TOKENS,
  );
}
