import { isObject } from "@job-finder/utilities/type-checks";
import { defaultTreeAdapter, type DefaultTreeAdapterMap, parse } from "parse5";

type HtmlParent = DefaultTreeAdapterMap["parentNode"];
type HtmlElement = DefaultTreeAdapterMap["element"];

// Everything in it is untrusted until a reader checks its type.
export type JsonObject = Readonly<Record<string, unknown>>;

const JSON_LD_TYPE = "application/ld+json";
const JOB_POSTING_TYPE = "JobPosting";

export function asObject(value: unknown): JsonObject | undefined {
  return isObject(value) ? value : undefined;
}

// schema.org allows a single value or a list for most fields.
export function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value === undefined || value === null ? [] : [value];
}

function isJsonLdScript(element: HtmlElement): boolean {
  return (
    defaultTreeAdapter.getTagName(element) === "script" &&
    element.attrs.some(
      (attribute) =>
        attribute.name === "type" &&
        attribute.value.trim().toLowerCase() === JSON_LD_TYPE,
    )
  );
}

function textOf(element: HtmlElement): string {
  return defaultTreeAdapter
    .getChildNodes(element)
    .map((child) =>
      defaultTreeAdapter.isTextNode(child)
        ? defaultTreeAdapter.getTextNodeContent(child)
        : "",
    )
    .join("");
}

function scriptTexts(parent: HtmlParent): string[] {
  return defaultTreeAdapter.getChildNodes(parent).flatMap((child) => {
    if (!defaultTreeAdapter.isElementNode(child)) {
      return [];
    }
    const own = isJsonLdScript(child) ? [textOf(child)] : [];
    return [...own, ...scriptTexts(child)];
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isJobPosting(object: JsonObject): boolean {
  return asList(object["@type"]).includes(JOB_POSTING_TYPE);
}

function findJobPosting(value: unknown): JsonObject | undefined {
  for (const item of asList(value)) {
    const object = asObject(item);
    if (object === undefined) {
      continue;
    }
    if (isJobPosting(object)) {
      return object;
    }
    const inGraph = findJobPosting(object["@graph"]);
    if (inGraph !== undefined) {
      return inGraph;
    }
  }
  return undefined;
}

// The first piece of text in the page that matches, trimmed.
export function findTextInPage(
  parent: HtmlParent,
  pattern: RegExp,
): string | undefined {
  for (const child of defaultTreeAdapter.getChildNodes(parent)) {
    if (defaultTreeAdapter.isTextNode(child)) {
      const text = defaultTreeAdapter.getTextNodeContent(child).trim();
      if (pattern.test(text)) {
        return text;
      }
    } else if (defaultTreeAdapter.isElementNode(child)) {
      const found = findTextInPage(child, pattern);
      if (found !== undefined) {
        return found;
      }
    }
  }
  return undefined;
}

// The scripts are read as data and never run.
export function findJobPostingInPage(html: string): JsonObject | undefined {
  for (const text of scriptTexts(parse(html))) {
    const found = findJobPosting(parseJson(text));
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}
