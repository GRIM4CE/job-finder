import { describe, expect, it } from "vitest";
import { pathProblems } from "../check-file-names.ts";

describe("pathProblems", () => {
  it.each([
    ["kebab-case names", "packages/sign-in/src/owner-login.ts"],
    ["a test in a tests folder", "packages/sign-in/src/tests/session.test.ts"],
    [
      "an end-to-end test",
      "applications/web/tests/end-to-end/add-device.test.ts",
    ],
    ["a required name", "Dockerfile"],
    ["a route segment folder", "applications/web/app/(signed-in)/page.tsx"],
    ["a dynamic route folder", "applications/web/app/[id]/page.tsx"],
    ["the Next.js app folder", "applications/web/app/layout.tsx"],
    [
      "App quality's route folder",
      "applications/web/app/(signed-in)/analytics/app-quality/page.tsx",
    ],
    ["a tool-named config file", "applications/web/next.config.ts"],
    ["a numbered decision record", "documentation/decisions/0036-layout.md"],
    ["a numbered image", "documentation/design/icon/icon-512.png"],
    ["a dot folder", ".claude/Some_Folder/Odd Name.md"],
  ])("accepts %s", (_kind, path) => {
    expect(pathProblems(path)).toEqual([]);
  });

  it.each([
    [
      "a name that is not kebab-case",
      "packages/sign-in/src/OwnerLogin.ts",
      "is not kebab-case",
    ],
    [
      "a folder that is not kebab-case",
      "packages/sign-in/Source_Code/owner-login.ts",
      'folder "Source_Code": is not kebab-case',
    ],
    [
      "an abbreviation",
      "packages/sign-in/src/db-settings.ts",
      "is an abbreviation",
    ],
    [
      "an abbreviated folder",
      "packages/utils/owner-login.ts",
      "is an abbreviation",
    ],
    [
      "a version word",
      "packages/sign-in/src/owner-login-old.ts",
      "marks a version",
    ],
    [
      "a version number",
      "packages/sign-in/src/owner-login-v2.ts",
      "is a version number",
    ],
    [
      "a trailing bare number",
      "packages/sign-in/src/owner-login-2.ts",
      "ends in a bare number",
    ],
    [
      "another app-quality folder",
      "applications/web/products/analytics/app-quality/words.ts",
      'folder "app-quality": "app" is an abbreviation',
    ],
    ["a barrel file", "packages/sign-in/src/index.ts", "is a barrel file"],
    [
      "a test not named .test.ts",
      "packages/sign-in/src/tests/session.spec.ts",
      "is a test not named",
    ],
    [
      "a test outside a tests folder",
      "packages/sign-in/src/session.test.ts",
      "is a test outside a tests folder",
    ],
  ])("refuses %s", (_kind, path, expected) => {
    expect(
      pathProblems(path).some((problem) => problem.includes(expected)),
    ).toBe(true);
  });

  it("lets an abbreviation through when it is an allowed short word", () => {
    expect(pathProblems("packages/sign-in/src/api-url.ts")).toEqual([]);
  });
});
