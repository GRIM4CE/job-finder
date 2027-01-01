import type { AlertParser } from "./alert-parser.ts";
import { parseBuiltInAlert } from "./built-in-alert.ts";
import { parseLinkedinAlert } from "./linkedin-alert.ts";

export const LINKEDIN_ALERT_PARSER_NAME = "linkedin_alert";
const BUILT_IN_ALERT_PARSER_NAME = "built_in_alert";

export const ALERT_PARSERS: readonly AlertParser[] = [
  {
    name: LINKEDIN_ALERT_PARSER_NAME,
    senderAddress: "jobalerts-noreply@linkedin.com",
    parse: parseLinkedinAlert,
  },
  {
    name: BUILT_IN_ALERT_PARSER_NAME,
    senderAddress: "noreply@builtin.com",
    parse: parseBuiltInAlert,
  },
];
