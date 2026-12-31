import type {
  AlertParser,
  ParsedPosting,
} from "@job-finder/gmail-client/alert-parser";
import { ALERT_PARSERS } from "@job-finder/gmail-client/alert-parsers";
import { splitEmail } from "@job-finder/gmail-client/split-email";
import { errorMessage } from "@job-finder/utilities/error-message";

const PARSE_ERROR_LIMIT = 500;

type Parts = { readonly fromAddress: string; readonly subject: string };

type MessageReading = Parts &
  (
    | {
        readonly parseStatus: "parsed";
        readonly parser: string;
        readonly parseError: undefined;
        readonly postings: readonly ParsedPosting[];
      }
    | {
        readonly parseStatus: "failed";
        readonly parser: string | undefined;
        readonly parseError: string;
        readonly postings: readonly [];
      }
    | {
        readonly parseStatus: "ignored";
        readonly parser: undefined;
        readonly parseError: undefined;
        readonly postings: readonly [];
      }
  );

function errorText(error: unknown): string {
  return errorMessage(error).slice(0, PARSE_ERROR_LIMIT);
}

function failed(
  parts: Parts,
  parser: string | undefined,
  error: unknown,
): MessageReading {
  return {
    ...parts,
    parseStatus: "failed",
    parser,
    parseError: errorText(error),
    postings: [],
  };
}

function readWith(
  parser: AlertParser,
  parts: Parts,
  html: string | undefined,
): MessageReading {
  try {
    if (html === undefined) {
      throw new Error("The message has no HTML part.");
    }
    return {
      ...parts,
      parseStatus: "parsed",
      parser: parser.name,
      parseError: undefined,
      postings: parser.parse(html),
    };
  } catch (error) {
    return failed(parts, parser.name, error);
  }
}

// Never throws: a message that cannot be read is marked failed, and one from a
// sender with no parser is marked ignored, so a later parser can read it.
export async function readMessage(
  raw: Uint8Array,
  parsers: readonly AlertParser[] = ALERT_PARSERS,
): Promise<MessageReading> {
  let split;
  try {
    split = await splitEmail(raw);
  } catch (error) {
    return failed({ fromAddress: "", subject: "" }, undefined, error);
  }
  const parts = {
    fromAddress: split.fromAddress ?? "",
    subject: split.subject ?? "",
  };
  const parser = parsers.find(
    (candidate) => candidate.senderAddress === parts.fromAddress,
  );
  if (parser === undefined) {
    return {
      ...parts,
      parseStatus: "ignored",
      parser: undefined,
      parseError: undefined,
      postings: [],
    };
  }
  return readWith(parser, parts, split.html);
}
