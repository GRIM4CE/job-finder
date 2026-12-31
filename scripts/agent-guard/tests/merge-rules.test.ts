import { describe, expect, it } from "vitest";
import { refusalFor } from "../merge-rules.ts";

const bases: Record<string, string> = {
  "1": "main",
  "2": "project/steel-thread",
};

function refusal(command: string): string | undefined {
  return refusalFor(command, (selector) => bases[selector]);
}

describe("refusalFor", () => {
  it.each([
    "gh pr merge 2 --squash --match-head-commit abc123",
    "gh pr merge 2 --merge",
    "time gh pr merge 2",
    "if true; then gh pr merge 2; fi",
    "gh pr list --state open",
    "git fetch && gh pr merge 2 --squash",
    "git merge origin/main",
    "gh pr view 1 --json state",
    "gh api repos/{owner}/{repo}/rules/branches/main",
    "gh api repos/{owner}/{repo}/rulesets",
    'git commit -m "docs: say who runs gh pr merge"',
  ])("lets %s run", (command) => {
    expect(refusal(command)).toBeUndefined();
  });

  it.each([
    "gh pr merge 1 --squash",
    "cd /somewhere && gh pr merge 1",
    "GH_TOKEN=x gh pr merge 1 --merge",
    "gh pr merge 2 --admin",
    "gh pr merge --squash",
    "gh pr merge $number",
    "gh pr merge 3",
    "if x; then gh pr merge 1; fi",
    "{ gh pr merge 1; }",
    "time gh pr merge 1",
    "env X=1 gh pr merge 1",
    "env -i X=1 gh pr merge 1",
    "command gh pr merge 1",
    "! gh pr merge 1",
    "while true; do gh pr merge 1; done",
    "sleep 1 & gh pr merge 1",
    "echo `gh pr merge 1`",
    "gh -R owner/repo pr merge 1",
    "gh -R owner/repo pr merge 2",
    "gh --repo owner/repo pr merge 2",
    "gh pr merge 1 --repo other/repo",
    "gh pr merge 2 --repo other/repo",
    "gh pr merge 2 --repo=other/repo",
    "gh pr merge 2 -R other/repo",
    "gh pr merge 2 -Rother/repo",
    "gh pr -R other/repo merge 2",
    "time gh pr merge 2 --admin",
    "gh api -X PUT repos/o/r/pulls/2/merge",
    "gh api repos/o/r/merges -f base=main -f head=work",
    "gh api graphql -f query='\nmutation { mergePullRequest(input: {}) }'",
    "curl -X PUT https://api.github.com/repos/o/r/pulls/1/merge",
    "gh api -X DELETE repos/o/r/rulesets/1",
    "gh api repos/o/r/rulesets/1 --input rules.json",
    "gh api repos/o/r/branches/main/protection --method=PUT",
  ])("refuses %s", (command) => {
    expect(refusal(command)).toBeDefined();
  });
});
