import {
  type Environment,
  readClientChoice,
} from "@job-finder/utilities/environment";
import { createFakeListingClient } from "./fake-listing-client.ts";
import type { ListingClient } from "./listing-client.ts";
import { createRealListingClient } from "./real-listing-client.ts";

export function chooseListingClient(environment: Environment): ListingClient {
  return readClientChoice(environment, "LISTING_CLIENT") === "fake"
    ? createFakeListingClient()
    : createRealListingClient();
}
