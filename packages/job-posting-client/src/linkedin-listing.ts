import {
  defaultTreeAdapter,
  type DefaultTreeAdapterMap,
  parse,
  serialize,
} from "parse5";
import { htmlToText } from "./html-to-text.ts";
import {
  salaryFromDescription,
  salaryFromPayBlock,
} from "./linkedin-salary.ts";
import type { ListingDetails } from "./listing-details.ts";
import { postedAtOf } from "./posted-time.ts";

type HtmlNode = DefaultTreeAdapterMap["node"];
type HtmlParent = DefaultTreeAdapterMap["parentNode"];
type HtmlElement = DefaultTreeAdapterMap["element"];

const CLASS_SEPARATOR = /\s+/;
const INDUSTRIES = "Industries";

function hasClass(element: HtmlElement, className: string): boolean {
  const value =
    element.attrs.find((attribute) => attribute.name === "class")?.value ?? "";
  return value.split(CLASS_SEPARATOR).includes(className);
}

function descendantsOf(parent: HtmlParent): HtmlElement[] {
  return defaultTreeAdapter.getChildNodes(parent).flatMap((child) => {
    return defaultTreeAdapter.isElementNode(child)
      ? [child, ...descendantsOf(child)]
      : [];
  });
}

function firstWithClass(
  parent: HtmlParent,
  className: string,
): HtmlElement | undefined {
  return descendantsOf(parent).find((element) => hasClass(element, className));
}

function textOf(node: HtmlNode): string {
  if (defaultTreeAdapter.isTextNode(node)) {
    return defaultTreeAdapter.getTextNodeContent(node);
  }
  return defaultTreeAdapter.isElementNode(node)
    ? defaultTreeAdapter.getChildNodes(node).map(textOf).join("")
    : "";
}

function trimmedTextOf(element: HtmlElement | undefined): string | undefined {
  const text = element === undefined ? "" : textOf(element).trim();
  return text === "" ? undefined : text;
}

function tagOf(element: HtmlElement): string {
  return defaultTreeAdapter.getTagName(element);
}

// The applicant count carries the same class, so it is skipped.
function locationTextOf(page: HtmlParent): string | undefined {
  const place = descendantsOf(page).find(
    (element) =>
      tagOf(element) === "span" &&
      hasClass(element, "topcard__flavor--bullet") &&
      !hasClass(element, "num-applicants__caption"),
  );
  return trimmedTextOf(place);
}

function descriptionOf(page: HtmlParent): string | undefined {
  for (const container of descendantsOf(page)) {
    if (!hasClass(container, "description__text")) {
      continue;
    }
    const markup = firstWithClass(container, "show-more-less-html__markup");
    if (markup !== undefined) {
      const text = htmlToText(serialize(markup));
      return text === "" ? undefined : text;
    }
  }
  return undefined;
}

function industryOf(page: HtmlParent): string | undefined {
  const items = descendantsOf(page).filter(
    (element) =>
      tagOf(element) === "li" &&
      hasClass(element, "description__job-criteria-item"),
  );
  for (const item of items) {
    const subheader = firstWithClass(
      item,
      "description__job-criteria-subheader",
    );
    if (trimmedTextOf(subheader) === INDUSTRIES) {
      return trimmedTextOf(
        firstWithClass(item, "description__job-criteria-text"),
      );
    }
  }
  return undefined;
}

// Only `section.compensation` is looked at, never the similar jobs.
function payBlockTextOf(page: HtmlParent): string | undefined {
  const sections = descendantsOf(page).filter(
    (element) =>
      tagOf(element) === "section" && hasClass(element, "compensation"),
  );
  for (const section of sections) {
    const salary = firstWithClass(section, "compensation__salary");
    if (salary !== undefined) {
      return textOf(salary);
    }
  }
  return undefined;
}

// The pay block decides when the page has one, even when it cannot be read.
function salaryOf(page: HtmlParent, description: string | undefined) {
  const payBlock = payBlockTextOf(page);
  if (payBlock !== undefined) {
    return salaryFromPayBlock(payBlock);
  }
  return description === undefined
    ? undefined
    : salaryFromDescription(description);
}

// A sign-in wall or an error page has no top card title. The page gives no
// closing date, so one that loads with its top card counts as open. It is only
// read as data: nothing in it runs (record 0004).
export function readLinkedinListing(
  html: string,
  now: Date = new Date(),
): ListingDetails | undefined {
  const page = parse(html);
  const titleElement = firstWithClass(page, "top-card-layout__title");
  if (titleElement === undefined) {
    return undefined;
  }
  const description = descriptionOf(page);
  return {
    isOpen: true,
    locationText: locationTextOf(page),
    salary: salaryOf(page, description),
    description,
    industry: industryOf(page),
    postedAt: postedAtOf(
      trimmedTextOf(firstWithClass(page, "posted-time-ago__text")),
      now,
    ),
    title: trimmedTextOf(titleElement),
    company: trimmedTextOf(firstWithClass(page, "topcard__org-name-link")),
  };
}
