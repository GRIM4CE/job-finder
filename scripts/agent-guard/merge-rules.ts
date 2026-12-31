// Agents use the owner's GitHub account, so GitHub cannot refuse them a merge
// the owner could make. This guards against a command written
// plainly; it is not a security boundary.

export type ReadBase = (selector: string) => string | undefined;

const SEGMENT_BREAK = /[;|&\n(`]/;
// Flags right after a wrapper (`env -i`, `time -p`) go with it.
const LEADING_WORDS =
  /^\s*(?:(?:\w+=\S*|[{}!]|if|then|else|elif|do|while|until|time|command|builtin|exec|nohup|sudo|env|-\S+)(?:\s+|$))*/;
const GH_COMMAND = /^gh(?:\s+(.*))?$/;
const REPOSITORY_FLAG = /^(-R|--repo)(=|$)|^-R\S/;
const FLAG = /^-/;
const API_COMMAND = /^(gh\s+api|curl)\b/;
const API_MERGE =
  /pulls\/[^/\s]+\/merge\b|\/merges\b|mergePullRequest|enablePullRequestAutoMerge|mergeBranch/;
const RULE_PATH = /rulesets|branches\/\S+\/protection/;
const WRITE_FLAG =
  /(^|\s)(-X\s*|--method[=\s])["']?(POST|PUT|PATCH|DELETE)|(^|\s)(-f|-F|-d|--field|--raw-field|--input|--data\S*)([=\s]|$)/;
const PULL_REQUEST = /^(\d+|https:\/\/github\.com\/\S+\/pull\/\d+)$/;
const PROJECT_BRANCH = /^project\//;

function splitCommands(command: string): string[] {
  return command
    .replaceAll("\\\n", " ")
    .split(SEGMENT_BREAK)
    .map((segment) => segment.replace(LEADING_WORDS, ""))
    .filter((segment) => segment !== "");
}

// A flag before `merge` that takes a value (`-R owner/repo`) is skipped with
// its value.
function mergeArguments(tokens: string[]): string[] | undefined {
  const words: string[] = [];
  let index = 0;
  while (index < tokens.length && words.length < 2) {
    const token = tokens[index] ?? "";
    index += 1;
    if (!FLAG.test(token)) {
      words.push(token);
    } else if (/^(-R|--repo)$/.test(token)) {
      index += 1;
    }
  }
  return words[0] === "pr" && words[1] === "merge"
    ? tokens.slice(index)
    : undefined;
}

function mergeProblem(
  tokens: string[],
  parameters: string[],
  readBase: ReadBase,
): string | undefined {
  if (tokens.some((token) => REPOSITORY_FLAG.test(token))) {
    return "a merge may not name a repository with -R or --repo, because its base branch cannot be checked there";
  }
  if (parameters.includes("--admin")) {
    return "--admin bypasses the rulesets";
  }
  const [selector = ""] = parameters;
  if (!PULL_REQUEST.test(selector)) {
    return "name the pull request by number, right after `gh pr merge`";
  }
  const base = readBase(selector);
  if (base === undefined) {
    return `the base branch of ${selector} could not be read`;
  }
  if (!PROJECT_BRANCH.test(base)) {
    return `${selector} merges into ${base}, and agents merge only into project branches`;
  }
  return undefined;
}

function apiProblem(segment: string, command: string): string | undefined {
  // A GraphQL query runs over several lines, so merges are looked for in the
  // whole command.
  if (API_MERGE.test(command)) {
    return "a merge through the API is not allowed; use `gh pr merge`";
  }
  if (RULE_PATH.test(segment) && WRITE_FLAG.test(segment)) {
    return "only the owner changes rulesets and branch protection";
  }
  return undefined;
}

function segmentProblem(
  segment: string,
  command: string,
  readBase: ReadBase,
): string | undefined {
  const gh = GH_COMMAND.exec(segment);
  const tokens = (gh?.[1] ?? "").split(/\s+/).filter((token) => token !== "");
  const parameters = mergeArguments(tokens);
  if (gh !== null && parameters !== undefined) {
    return mergeProblem(tokens, parameters, readBase);
  }
  return API_COMMAND.test(segment) ? apiProblem(segment, command) : undefined;
}

export function refusalFor(
  command: string,
  readBase: ReadBase,
): string | undefined {
  return splitCommands(command)
    .map((segment) => segmentProblem(segment, command, readBase))
    .find((problem) => problem !== undefined);
}
