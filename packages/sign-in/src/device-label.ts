const PLATFORMS = ["iPhone", "iPad", "Mac", "Android", "Windows", "Linux"];
const FALLBACK_LABEL = "Passkey";

// The first match wins, so an iPad's "like Mac OS X" still makes it an iPad. An
// iPad in desktop mode sends a Mac's User-Agent and cannot be told from a Mac.
export function deviceLabel(userAgent: string | null | undefined): string {
  const header = userAgent ?? "";
  return (
    PLATFORMS.find((platform) => header.includes(platform)) ?? FALLBACK_LABEL
  );
}
