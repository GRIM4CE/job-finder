import javascript from "@eslint/js";
import next from "@next/eslint-plugin-next";
import commentsPresets from "@eslint-community/eslint-plugin-eslint-comments/configs";
import prettier from "eslint-config-prettier";
import { importX } from "eslint-plugin-import-x";
import sonarjs from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import { builtinRules } from "eslint/use-at-your-own-risk";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import {
  ABBREVIATION_REPLACEMENTS,
  ALLOWED_SHORT_WORDS,
} from "./linting/name-word-lists.ts";
import {
  decisionGuards,
  reexportRestrictions,
  testFiles,
} from "./linting/decision-guards.js";
import { commentLength } from "./linting/comment-length.ts";
import { screenGuards } from "./linting/screen-guards.js";
import { utilitiesDocumentation } from "./linting/utilities-documentation.ts";

const FILE_LINE_LIMIT = 600;
const FILE_LINE_WARNING = 400;
const FUNCTION_LINE_LIMIT = 50;
const FUNCTION_LINE_WARNING = 40;
const CYCLOMATIC_LIMIT = 10;
const COGNITIVE_LIMIT = 15;

const codeLinesOnly = { skipBlankLines: true, skipComments: true };

const localRules = {
  rules: {
    "max-lines-warning": builtinRules.get("max-lines"),
    "max-lines-per-function-warning": builtinRules.get(
      "max-lines-per-function",
    ),
    "comment-length": commentLength,
    "utilities-documentation": utilitiesDocumentation,
  },
};

const abbreviationReplacements = {
  ...Object.fromEntries(
    Object.entries(ABBREVIATION_REPLACEMENTS).map(([short, words]) => [
      short,
      Object.fromEntries(words.map((word) => [word, true])),
    ]),
  ),
  ...Object.fromEntries(ALLOWED_SHORT_WORDS.map((word) => [word, false])),
};

const conventionRules = [
  "max-lines",
  "local/max-lines-warning",
  "max-lines-per-function",
  "local/max-lines-per-function-warning",
  "local/comment-length",
  "local/utilities-documentation",
  "complexity",
  "sonarjs/cognitive-complexity",
  "@typescript-eslint/naming-convention",
  "import-x/no-default-export",
  "no-restricted-syntax",
  "@typescript-eslint/no-magic-numbers",
  "unicorn/name-replacements",
  "unicorn/prefer-node-protocol",
  "no-restricted-imports",
];

const defaultExportFiles = [
  "applications/web/app/**/{page,layout,template,loading,error,global-error,not-found,default,manifest,icon,apple-icon,opengraph-image,robots,sitemap}.{ts,tsx}",
  "**/*.config.{ts,js,mjs}",
];

export default defineConfig(
  {
    ignores: [
      "node_modules/",
      "tmp/",
      ".claude/",
      "**/.next/",
      "**/dist/",
      "**/next-env.d.ts",
      "**/playwright-report/",
      "**/test-results/",
    ],
  },
  javascript.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  commentsPresets.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    plugins: {
      local: localRules,
      sonarjs,
      unicorn,
      "import-x": importX,
    },
    rules: {
      "max-lines": ["error", { max: FILE_LINE_LIMIT, ...codeLinesOnly }],
      "local/max-lines-warning": [
        "warn",
        { max: FILE_LINE_WARNING, ...codeLinesOnly },
      ],
      "max-lines-per-function": [
        "error",
        { max: FUNCTION_LINE_LIMIT, ...codeLinesOnly },
      ],
      "local/max-lines-per-function-warning": [
        "warn",
        { max: FUNCTION_LINE_WARNING, ...codeLinesOnly },
      ],
      "local/comment-length": "error",
      complexity: ["error", CYCLOMATIC_LIMIT],
      "sonarjs/cognitive-complexity": ["error", COGNITIVE_LIMIT],
      "@typescript-eslint/naming-convention": [
        "error",
        {
          selector: [
            "variable",
            "parameter",
            "classProperty",
            "typeProperty",
            "parameterProperty",
            "accessor",
          ],
          types: ["boolean"],
          format: ["PascalCase"],
          prefix: ["is", "has", "can", "should"],
          filter: {
            regex:
              "^(disabled|checked|required|readOnly|hidden|open|multiple|selected|autoFocus)$",
            match: false,
          },
        },
      ],
      "import-x/no-default-export": "error",
      "no-restricted-syntax": ["error", ...reexportRestrictions],
      "no-magic-numbers": "off",
      "@typescript-eslint/no-magic-numbers": [
        "error",
        {
          ignore: [-1, 0, 1, 2],
          ignoreEnums: true,
          ignoreNumericLiteralTypes: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
        },
      ],
      "unicorn/name-replacements": [
        "error",
        { checkFilenames: true, replacements: abbreviationReplacements },
      ],
      "unicorn/prefer-node-protocol": "error",
      "@eslint-community/eslint-comments/no-restricted-disable": [
        "error",
        ...conventionRules,
      ],
      "@eslint-community/eslint-comments/require-description": "error",
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      // A `/* eslint rule: "off" */` comment would get past no-restricted-disable.
      "@eslint-community/eslint-comments/no-use": [
        "error",
        {
          allow: [
            "eslint-disable",
            "eslint-disable-line",
            "eslint-disable-next-line",
            "eslint-enable",
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: defaultExportFiles,
    rules: {
      "import-x/no-default-export": "off",
      "unicorn/name-replacements": [
        "error",
        { checkFilenames: false, replacements: abbreviationReplacements },
      ],
    },
  },
  {
    files: testFiles,
    rules: {
      "max-lines-per-function": "off",
      "local/max-lines-per-function-warning": "off",
      "@typescript-eslint/no-magic-numbers": "off",
    },
  },
  {
    files: ["packages/utilities/src/**/*.ts"],
    ignores: ["packages/utilities/src/tests/**"],
    rules: { "local/utilities-documentation": "error" },
  },
  {
    files: ["applications/web/**"],
    plugins: { "@next/next": next },
    settings: { next: { rootDir: "applications/web" } },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
    },
  },
  ...decisionGuards,
  ...screenGuards,
  prettier,
);
