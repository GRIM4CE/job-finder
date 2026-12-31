export type ParsedPosting = {
  readonly title: string;
  readonly company: string;
  readonly location: string | undefined;
  readonly url: string;
};

// parse() is pure. It throws when the layout is not the one it knows, so a
// changed layout shows up as a failure and not as postings missing.
export type AlertParser = {
  readonly name: string;
  readonly senderAddress: string;
  readonly parse: (html: string) => ParsedPosting[];
};
