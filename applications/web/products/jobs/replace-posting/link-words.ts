import { NO_DESCRIPTION_MESSAGE } from "@job-finder/database/listing-errors";

// The replace card's title, and the name of its field.
export const LINK_TITLE = "Link to the company's posting";

export const NOT_A_LINK_LINE = "Enter a link that starts with https://.";

// Chosen from the stored error, which is never shown.
export function failedLinkLine(lastError: string | null): string {
  const reason =
    lastError === NO_DESCRIPTION_MESSAGE
      ? "That page had no description."
      : "That link could not be read.";
  return `${reason} Add the title and description.`;
}
