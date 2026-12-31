import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

export const testFiles = [
  "**/tests/**/*.test.ts",
  "**/tests/**/*.test.tsx",
  "**/tests/end-to-end/**",
];

const REPOSITORY_ROOT = path.join(import.meta.dirname, "..");
const PRODUCTS_FOLDER = "applications/web/products";
const packageFiles = ["packages/**"];
const designSystemFiles = ["packages/design-system/**"];
const packageTestFiles = [
  "packages/**/tests/**/*.test.ts",
  "packages/**/tests/**/*.test.tsx",
];
const utilitiesFiles = ["packages/utilities/**"];
const utilitiesTestFiles = [
  "packages/utilities/**/tests/**/*.test.ts",
  "packages/utilities/**/tests/**/*.test.tsx",
];
const gmailClientTestFiles = [
  "packages/gmail-client/**/tests/**/*.test.ts",
  "packages/gmail-client/**/tests/**/*.test.tsx",
];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];

const outsideServiceImports = [
  {
    name: "@anthropic-ai/sdk",
    message: "Tests never call Anthropic. Inject a fake in place of the SDK.",
  },
  {
    name: "googleapis",
    message: "Tests never call Gmail. Use the fake from packages/gmail-client.",
  },
];

// The real Gmail client reaches Gmail with fetch, so banning googleapis alone
// would not stop a test from importing it. Only its own package's tests may.
const realGmailClientPatterns = [
  {
    group: [
      "@job-finder/gmail-client/real-gmail-client",
      "**/real-gmail-client",
      "**/real-gmail-client.ts",
      "**/real-gmail-client.js",
    ],
    message:
      "Tests never call Gmail. Use the fake from packages/gmail-client; only that package's own tests may import the real client.",
  },
];

const nextImports = [
  {
    name: "next",
    message:
      "A package does not import Next.js. Put Next.js code in applications/web.",
  },
];

const reactImports = [
  {
    name: "react",
    message:
      "Only packages/design-system imports React. Put screens in applications/web/products.",
  },
];

const nextPatterns = [
  {
    group: ["next/*"],
    message:
      "A package does not import Next.js. Put Next.js code in applications/web.",
  },
];

const UTILITIES_MESSAGE =
  "packages/utilities imports no other package of ours and no node: module.";

const utilitiesPatterns = [
  { group: ["@job-finder/*"], message: UTILITIES_MESSAGE },
  { group: ["node:*"], message: UTILITIES_MESSAGE },
];

export const reexportRestrictions = [
  {
    selector: "ExportAllDeclaration",
    message: "No re-exports. Import from the file that defines it.",
  },
  {
    selector: "ExportNamedDeclaration[source]",
    message: "No re-exports. Import from the file that defines it.",
  },
];

function listProducts() {
  const folder = path.join(REPOSITORY_ROOT, PRODUCTS_FOLDER);
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

const productZones = listProducts().map((product) => ({
  target: `./${PRODUCTS_FOLDER}/${product}`,
  from: `./${PRODUCTS_FOLDER}`,
  except: [`./${product}`],
  message:
    "A product never imports another product. Move shared code to packages/, or compose the products in an app/ route.",
}));

const layoutZones = [
  {
    target: "./packages",
    from: "./applications",
    message:
      "A package never imports from applications/. Move the code into a package.",
  },
  {
    target: "./applications/worker",
    from: "./applications/web",
    message:
      "The worker never imports the web app. Move shared code to packages/.",
  },
  {
    target: "./packages/utilities",
    from: "./packages",
    except: ["./utilities"],
    message: UTILITIES_MESSAGE,
  },
  ...productZones,
];

function restrictImports(paths, patterns = []) {
  return { "no-restricted-imports": ["error", { paths, patterns }] };
}

export const decisionGuards = [
  {
    files: testFiles,
    rules: restrictImports(outsideServiceImports, realGmailClientPatterns),
  },
  {
    files: packageFiles,
    rules: restrictImports([...nextImports, ...reactImports], nextPatterns),
  },
  {
    files: designSystemFiles,
    rules: restrictImports(nextImports, nextPatterns),
  },
  {
    files: packageTestFiles,
    ignores: designSystemFiles,
    rules: restrictImports(
      [...nextImports, ...reactImports, ...outsideServiceImports],
      [...nextPatterns, ...realGmailClientPatterns],
    ),
  },
  {
    // Its tests exercise the real client, so they alone may import it.
    files: gmailClientTestFiles,
    rules: restrictImports(
      [...nextImports, ...reactImports, ...outsideServiceImports],
      nextPatterns,
    ),
  },
  {
    files: utilitiesFiles,
    rules: restrictImports(
      [...nextImports, ...reactImports],
      [...nextPatterns, ...utilitiesPatterns],
    ),
  },
  {
    files: utilitiesTestFiles,
    rules: restrictImports(
      [...nextImports, ...reactImports, ...outsideServiceImports],
      [...nextPatterns, ...realGmailClientPatterns, ...utilitiesPatterns],
    ),
  },
  {
    // no-restricted-imports misses `import()`. The rule's options replace the
    // base list, so the re-export entries are repeated. \u002F is a slash.
    files: utilitiesFiles,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...reexportRestrictions,
        {
          selector:
            "ImportExpression[source.value=/^(node:|@job-finder\\u002F)/]",
          message: UTILITIES_MESSAGE,
        },
      ],
    },
  },
  {
    files: [
      "packages/design-system/**/tests/**/*.test.ts",
      "packages/design-system/**/tests/**/*.test.tsx",
    ],
    rules: restrictImports(
      [...nextImports, ...outsideServiceImports],
      [...nextPatterns, ...realGmailClientPatterns],
    ),
  },
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    settings: {
      "import-x/resolver": { node: { extensions: SOURCE_EXTENSIONS } },
    },
    rules: {
      "import-x/no-restricted-paths": [
        "error",
        { basePath: REPOSITORY_ROOT, zones: layoutZones },
      ],
    },
  },
];
