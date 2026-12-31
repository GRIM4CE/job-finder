import type { SearchParameters } from "../../../request/search-parameters";

const SIGNED_OUT_PARAMETER = "signed-out";

export const SIGNED_OUT_ADDRESS = `/signin?${SIGNED_OUT_PARAMETER}=1`;

export function isSignedOutVisit(searchParameters: SearchParameters): boolean {
  return searchParameters[SIGNED_OUT_PARAMETER] !== undefined;
}
