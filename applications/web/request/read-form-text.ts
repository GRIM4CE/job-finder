export function readFormText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

// The browser sends a line break as two characters, and counts it as one.
export function cleanedText(text: string): string {
  return text.replaceAll("\r\n", "\n").trim();
}
