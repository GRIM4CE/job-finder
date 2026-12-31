// The lists of entries on About you, as the browser tests find and fill them.
import { expect, type Locator, type Page } from "@playwright/test";

export function card(page: Page, heading: string): Locator {
  return page.getByRole("region", { name: heading, exact: true });
}

export function listInput(page: Page, heading: string, label: string): Locator {
  return card(page, heading).getByLabel(label, { exact: true });
}

// The box around a list's input, which holds its tags.
export function boxAround(input: Locator): Locator {
  return input.locator("..");
}

export function removeButton(input: Locator, entry: string): Locator {
  return boxAround(input).getByRole("button", {
    name: `Remove ${entry}`,
    exact: true,
  });
}

// The entries the box shows, by the names of their buttons.
function entriesOf(input: Locator): Promise<string[]> {
  return boxAround(input)
    .getByRole("button", { name: /^Remove / })
    .evaluateAll((buttons) =>
      buttons.map((button) =>
        (button.getAttribute("aria-label") ?? "").replace("Remove ", ""),
      ),
    );
}

export async function expectEntries(
  input: Locator,
  entries: readonly string[],
): Promise<void> {
  await expect.poll(() => entriesOf(input)).toEqual(entries);
}

export async function addWithEnter(
  input: Locator,
  entry: string,
): Promise<void> {
  await input.fill(entry);
  await input.press("Enter");
  await expect(input).toHaveValue("");
}
