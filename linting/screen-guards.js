import { reexportRestrictions } from "./decision-guards.js";

const ROUTE_LINK_FILE = "applications/web/layout/route-link.tsx";
const screenFiles = ["applications/**/*.{ts,tsx,js,mjs}"];

const rawElementRestrictions = [
  {
    selector: "JSXOpeningElement[name.name='button']",
    message: "Use Button from @job-finder/design-system/button, not <button>.",
  },
  {
    selector: "JSXOpeningElement[name.name='a']",
    message: "Use Link from @job-finder/design-system/link, not <a>.",
  },
  {
    selector: "JSXOpeningElement[name.name=/^(h[1-6]|p)$/]",
    message:
      "Use Text from @job-finder/design-system/text, not a heading or <p>.",
  },
  {
    selector: "JSXAttribute[name.name='style']",
    message:
      "No inline styles. Put layout in the screen's style module and looks in a design-system variant.",
  },
  {
    selector:
      "CallExpression[callee.name='createElement'][arguments.0.type=/^(Literal|TemplateLiteral)$/], CallExpression[callee.property.name='createElement'][arguments.0.type=/^(Literal|TemplateLiteral)$/]",
    message:
      "No elements made with createElement and a tag name. Use the design-system components.",
  },
  {
    selector:
      "JSXAttribute[name.name='dangerouslySetInnerHTML'], Property[key.name='dangerouslySetInnerHTML']",
    message:
      "No dangerouslySetInnerHTML. Render through the design-system components.",
  },
];

const nextLinkRestrictions = [
  {
    selector:
      "ImportDeclaration[source.value='next/link'], ImportExpression[source.value='next/link']",
    message: `Use Link from @job-finder/design-system/link with as={RouteLink} from ${ROUTE_LINK_FILE}.`,
  },
];

// The rule's options replace the base list, so the re-export entries are
// repeated in each block.
export const screenGuards = [
  {
    files: screenFiles,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...reexportRestrictions,
        ...rawElementRestrictions,
        ...nextLinkRestrictions,
      ],
    },
  },
  {
    files: [ROUTE_LINK_FILE],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...reexportRestrictions,
        ...rawElementRestrictions,
      ],
    },
  },
];
