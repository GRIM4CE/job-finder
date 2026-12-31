import { SignInScreen } from "../../products/sign-in/entry-screens/entry-screens";
import { isSignedOutVisit } from "../../products/sign-in/entry-screens/signed-out-address";
import type { SearchParameters } from "../../request/search-parameters";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<SearchParameters>;
}) {
  return <SignInScreen isSignedOut={isSignedOutVisit(await searchParams)} />;
}
