/** Says whether text is an http or https address with no encoded character in its host. */
export function isWebAddress(address: string | null): address is string {
  if (address === null) {
    return false;
  }
  try {
    const { protocol, hostname } = new URL(address);
    const hasEncodedHost = hostname.includes("%");
    return (protocol === "http:" || protocol === "https:") && !hasEncodedHost;
  } catch {
    return false;
  }
}
