import { cleanedText, readFormText } from "../../../request/read-form-text";

// The most text the app takes from one page.
const DESCRIPTION_LIMIT = 100_000;

export type ReplacementFields = {
  readonly title: string;
  readonly company: string;
  readonly description: string;
};

export type ReplacementRefusal = {
  readonly message: string;
  // The fields the message is about.
  readonly faulty: readonly (keyof ReplacementFields)[];
};

function refusalOf(fields: ReplacementFields): ReplacementRefusal | undefined {
  const names = ["title", "company", "description"] as const;
  const empty = names.filter((name) => fields[name] === "");
  if (empty.length > 0) {
    return {
      message: "Fill in the title, the company and the description.",
      faulty: empty,
    };
  }
  return fields.description.length > DESCRIPTION_LIMIT
    ? {
        message: "The description is over 100,000 characters.",
        faulty: ["description"],
      }
    : undefined;
}

// What was typed, as it came, the fields to save, and why none is saved.
export function readReplacementFields(formData: FormData) {
  const typed: ReplacementFields = {
    title: readFormText(formData.get("title")),
    company: readFormText(formData.get("company")),
    description: readFormText(formData.get("description")),
  };
  const fields: ReplacementFields = {
    title: cleanedText(typed.title),
    company: cleanedText(typed.company),
    description: cleanedText(typed.description),
  };
  return { typed, fields, refusal: refusalOf(fields) };
}

// Undefined for anything but an https address.
function httpsLinkOf(text: string): string | undefined {
  if (!URL.canParse(text)) {
    return undefined;
  }
  const { href, protocol } = new URL(text);
  return protocol === "https:" ? href : undefined;
}

// What was typed, as it came, and the link to read when it is one.
export function readLinkField(formData: FormData) {
  const typed = readFormText(formData.get("link"));
  return { typed, link: httpsLinkOf(typed.trim()) };
}
