import { isFilled } from "./text-checks.ts";

/** Returns "label: value", or undefined when the value is not filled. */
export function labeled(
  label: string,
  value: string | null | undefined,
): string | undefined {
  return isFilled(value) ? `${label}: ${value}` : undefined;
}

/** Joins the filled fields, one to a line. */
export function lines(fields: readonly (string | null | undefined)[]): string {
  return fields.filter(isFilled).join("\n");
}
