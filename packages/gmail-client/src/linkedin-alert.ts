import { defaultTreeAdapter, parse } from "parse5";
import type { ParsedPosting } from "./alert-parser.ts";
import {
  attributeOf,
  checkedPosting,
  elementsUnder,
  type HtmlElement,
  tidy,
} from "./html-tree.ts";

const CARD_ATTRIBUTE = "data-test-id";
const CARD_VALUE = "job-card";
const LINKEDIN_HOST = "www.linkedin.com";
const JOB_PATH = /^\/(?:comm\/)?jobs\/view\/(\d+)\/?$/;
const PLACE_SEPARATOR = " · ";

function ownTextOf(element: HtmlElement): string {
  return tidy(
    defaultTreeAdapter
      .getChildNodes(element)
      .map((child) =>
        defaultTreeAdapter.isTextNode(child)
          ? defaultTreeAdapter.getTextNodeContent(child)
          : "",
      )
      .join(""),
  );
}

function allTextOf(element: HtmlElement): string {
  return tidy(
    defaultTreeAdapter
      .getChildNodes(element)
      .map((child) => {
        if (defaultTreeAdapter.isTextNode(child)) {
          return defaultTreeAdapter.getTextNodeContent(child);
        }
        return defaultTreeAdapter.isElementNode(child) ? allTextOf(child) : "";
      })
      .join(""),
  );
}

function jobIdOf(address: string | undefined): string | undefined {
  if (address === undefined) {
    return undefined;
  }
  const url = URL.parse(address);
  if (url?.hostname !== LINKEDIN_HOST) {
    return undefined;
  }
  return JOB_PATH.exec(url.pathname)?.[1];
}

type TitleLink = { readonly title: string; readonly url: string };

function findTitleLink(
  elements: readonly HtmlElement[],
): TitleLink | undefined {
  for (const element of elements) {
    const id = jobIdOf(attributeOf(element, "href"));
    const title = ownTextOf(element);
    if (element.tagName === "a" && id !== undefined && title !== "") {
      return { title, url: `https://${LINKEDIN_HOST}/jobs/view/${id}/` };
    }
  }
  return undefined;
}

function splitCompanyAndLocation(text: string): {
  company: string;
  location: string | undefined;
} {
  const at = text.indexOf(PLACE_SEPARATOR);
  if (at === -1) {
    return { company: text, location: undefined };
  }
  const location = tidy(text.slice(at + PLACE_SEPARATOR.length));
  return {
    company: tidy(text.slice(0, at)),
    location: location === "" ? undefined : location,
  };
}

function parseCard(card: HtmlElement, position: number): ParsedPosting {
  const where = `job card ${String(position)}`;
  const elements = elementsUnder(card);
  const link = findTitleLink(elements);
  if (link === undefined) {
    throw new Error(`The ${where} has no link to the job with a title.`);
  }
  const paragraph = elements.find((element) => element.tagName === "p");
  const { company, location } = splitCompanyAndLocation(
    paragraph === undefined ? "" : allTextOf(paragraph),
  );
  if (company === "") {
    throw new Error(`The ${where} has no company.`);
  }
  return checkedPosting(
    { title: link.title, company, location, url: link.url },
    where,
  );
}

// One bad card fails the whole message: a changed layout must show up as a
// failure, not as some postings missing.
export function parseLinkedinAlert(html: string): ParsedPosting[] {
  const cards = elementsUnder(parse(html)).filter(
    (element) => attributeOf(element, CARD_ATTRIBUTE) === CARD_VALUE,
  );
  if (cards.length === 0) {
    throw new Error("The alert holds no job card.");
  }
  return cards.map((card, index) => parseCard(card, index + 1));
}
