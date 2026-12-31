/** Puts the text on the clipboard; rejects where there is none, as outside a secure page. */
export async function writeToClipboard(text: string): Promise<void> {
  const clipboard: Clipboard | undefined = navigator.clipboard;
  if (clipboard === undefined) {
    throw new Error("This browser has no clipboard.");
  }
  await clipboard.writeText(text);
}
