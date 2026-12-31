export type FetchedListing =
  | { readonly kind: "page"; readonly html: string }
  | { readonly kind: "gone" }
  | {
      readonly kind: "refused";
      readonly reason: string;
      readonly retryAfter: Date | undefined;
    };

// Tests never call a site (record 0014): they use the fake client.
export type ListingClient = {
  // Resolves with a refusal for a network error or a timeout. Any other error
  // a client throws is not caught: it is a client that is broken.
  fetchListing(address: string, now?: Date): Promise<FetchedListing>;
};
