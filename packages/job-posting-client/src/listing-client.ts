export type FetchedListing =
  | { readonly kind: "page"; readonly html: string }
  | { readonly kind: "gone" }
  | {
      readonly kind: "refused";
      readonly reason: string;
      readonly retryAfter: Date | undefined;
      // Both are undefined when no answer came.
      readonly status: number | undefined;
      readonly answerBytes: number | undefined;
    };

// Tests never call a site: they use the fake client.
export type ListingClient = {
  // Resolves with a refusal for a network error or a timeout. Any other error
  // a client throws is not caught: it is a client that is broken.
  fetchListing(address: string, now?: Date): Promise<FetchedListing>;
};
