import { LAPTOP } from "./screen-actions.ts";

// A test whose title ends in @smoke is in the smoke tier: CI runs only those,
// and the whole suite runs locally before a pull request opens (record 0119).
// In a loop over widths, a test joins the tier at laptop width only.
export function smokeAtLaptop(viewport: { width: number }): string {
  return viewport.width === LAPTOP.width ? " @smoke" : "";
}
