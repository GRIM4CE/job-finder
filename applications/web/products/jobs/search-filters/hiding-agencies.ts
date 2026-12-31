export const HIDING_ON = "on";
export const HIDING_OFF = "off";

// The state the switch was set to. Anything else is undefined, and changes
// nothing.
export function readHidingChoice(value: string): boolean | undefined {
  if (value === HIDING_ON) {
    return true;
  }
  return value === HIDING_OFF ? false : undefined;
}
