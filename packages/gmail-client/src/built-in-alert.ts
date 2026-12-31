import { defaultTreeAdapter, parse } from "parse5";
import type { ParsedPosting } from "./alert-parser.ts";
import {
  attributeOf,
  checkedPosting,
  elementsUnder,
  type HtmlElement,
  type HtmlParent,
  tidy,
} from "./html-tree.ts";

const TRACKING_HOST_SUFFIX = ".awstrack.me";
const TRACKING_PATH_PREFIX = "/L0/";
const BUILT_IN_HOST = "builtin.com";
const JOB_PATH = /^\/job\/([^/]+)\/(\d+)\/?$/;
const TEXT_SEPARATOR = ", ";
// A job link holds the company, the title and then its places. More than this
// many means the layout is not the one we know.
const MAX_LOCATION_TEXTS = 4;

function textsUnder(node: HtmlParent): string[] {
  const found: string[] = [];
  for (const child of defaultTreeAdapter.getChildNodes(node)) {
    if (defaultTreeAdapter.isTextNode(child)) {
      found.push(tidy(defaultTreeAdapter.getTextNodeContent(child)));
    } else if (defaultTreeAdapter.isElementNode(child)) {
      found.push(...textsUnder(child));
    }
  }
  return found.filter((text) => text !== "");
}

// The address is the path text between /L0/ and the next slash.
function unwrapped(link: URL): URL | undefined {
  const rest = link.pathname.slice(TRACKING_PATH_PREFIX.length);
  const slash = rest.indexOf("/");
  const wrapped = slash === -1 ? rest : rest.slice(0, slash);
  try {
    return URL.parse(decodeURIComponent(wrapped)) ?? undefined;
  } catch {
    return undefined;
  }
}

function targetOf(href: string): URL | undefined {
  const link = URL.parse(href);
  if (link === null) {
    return undefined;
  }
  const isRedirect =
    link.hostname.endsWith(TRACKING_HOST_SUFFIX) &&
    link.pathname.startsWith(TRACKING_PATH_PREFIX);
  return isRedirect ? unwrapped(link) : link;
}

function jobUrlOf(href: string | undefined): string | undefined {
  const target = href === undefined ? undefined : targetOf(href);
  if (target?.hostname !== BUILT_IN_HOST) {
    return undefined;
  }
  const match = JOB_PATH.exec(target.pathname);
  return match === null
    ? undefined
    : `https://${BUILT_IN_HOST}/job/${String(match[1])}/${String(match[2])}`;
}

function readJobLink(
  link: HtmlElement,
  url: string,
  position: number,
): ParsedPosting {
  const [company, title, ...place] = textsUnder(link);
  const where = `job link ${String(position)}`;
  if (company === undefined || title === undefined) {
    throw new Error(
      `The ${where} has fewer than two texts, a company and a title.`,
    );
  }
  if (place.length > MAX_LOCATION_TEXTS) {
    throw new Error(
      `The ${where} has more than ${String(MAX_LOCATION_TEXTS)} location texts.`,
    );
  }
  return checkedPosting(
    {
      title,
      company,
      location: place.length === 0 ? undefined : place.join(TEXT_SEPARATOR),
      url,
    },
    where,
  );
}

// One bad job link fails the whole message: a changed layout must show up as a
// failure, not as some postings missing.
export function parseBuiltInAlert(html: string): ParsedPosting[] {
  const postings: ParsedPosting[] = [];
  const anchors = elementsUnder(parse(html)).filter(
    (element) => element.tagName === "a",
  );
  for (const link of anchors) {
    const url = jobUrlOf(attributeOf(link, "href"));
    if (url !== undefined) {
      postings.push(readJobLink(link, url, postings.length + 1));
    }
  }
  if (postings.length === 0) {
    throw new Error("The alert holds no link to a job.");
  }
  return postings;
}
