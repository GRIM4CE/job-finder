export const AGENCY_YES = "yes";
export const AGENCY_NO = "no";

export function readAgencyChoice(value: string): boolean | undefined {
  if (value === AGENCY_YES) {
    return true;
  }
  return value === AGENCY_NO ? false : undefined;
}
