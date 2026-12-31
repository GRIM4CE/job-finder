import PostalMime from "postal-mime";

export type SplitEmail = {
  readonly fromAddress: string | undefined;
  readonly subject: string | undefined;
  readonly html: string | undefined;
};

// An empty HTML part, an address group and an empty address count as missing.
export async function splitEmail(raw: Uint8Array): Promise<SplitEmail> {
  const email = await PostalMime.parse(raw);
  const address = email.from?.address;
  return {
    fromAddress:
      address === undefined || address === ""
        ? undefined
        : address.toLowerCase(),
    subject: email.subject,
    html:
      email.html === undefined || email.html === "" ? undefined : email.html,
  };
}
