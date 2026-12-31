const WHOLE_NUMBER = /^[1-9][0-9]*$/;

export function readRecordId(value: unknown): number | undefined {
  if (typeof value !== "string" || !WHOLE_NUMBER.test(value)) {
    return undefined;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : undefined;
}
