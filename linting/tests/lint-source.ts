import path from "node:path";
import { ESLint } from "eslint";

const REPOSITORY_ROOT = path.join(import.meta.dirname, "..", "..");
const GUARD_RULES = new Set([
  "no-restricted-syntax",
  "no-restricted-imports",
  "import-x/no-restricted-paths",
  "unicorn/prefer-node-protocol",
  "@eslint-community/eslint-comments/no-restricted-disable",
]);

const eslint = new ESLint({
  cwd: REPOSITORY_ROOT,
  overrideConfigFile: path.join(REPOSITORY_ROOT, "eslint.config.js"),
});

// The file at `repositoryPath` must exist: type-aware linting refuses a file
// the TypeScript project does not know. Only the guards' reports and parse
// failures come back, so an unrelated rule never fails a guard's test.
export async function lintSource(
  source: string,
  repositoryPath: string,
): Promise<string[]> {
  const [result] = await eslint.lintText(source, {
    filePath: path.join(REPOSITORY_ROOT, repositoryPath),
  });
  return (result?.messages ?? [])
    .filter(
      (message) => message.ruleId === null || GUARD_RULES.has(message.ruleId),
    )
    .map((message) => message.message);
}
