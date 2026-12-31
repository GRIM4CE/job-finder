import { describe, expect, it } from "vitest";
import { lintSource } from "./lint-source.ts";

const LINT_TIMEOUT_MILLISECONDS = 60_000;
const WEB_TEST = "applications/web/tests/end-to-end/add-device.test.ts";
const PACKAGE_TEST = "packages/sign-in/src/tests/owner-login.test.ts";
const GMAIL_CLIENT_TEST =
  "packages/gmail-client/src/tests/token-encryption.test.ts";
const PACKAGE_FILE = "packages/sign-in/src/owner-login.ts";
const UTILITIES_FILE = "packages/utilities/src/type-checks.ts";
const UTILITIES_TEST = "packages/utilities/src/tests/type-checks.test.ts";
const DESIGN_SYSTEM_FILE = "packages/design-system/components/button.tsx";
const WEB_PRODUCT_FILE =
  "applications/web/products/jobs/jobs-screen/jobs-page.tsx";
const WORKER_FILE = "applications/worker/tick.ts";

async function reports(
  source: string,
  repositoryPath: string,
  expected: string,
): Promise<boolean> {
  const messages = await lintSource(source, repositoryPath);
  return messages.some((message) => message.includes(expected));
}

describe(
  "the tests-never-call-outside-services guard",
  {
    timeout: LINT_TIMEOUT_MILLISECONDS,
  },
  () => {
    it.each([
      [
        "googleapis",
        "import { google } from 'googleapis';\nexport const a = google;",
      ],
      [
        "the Anthropic SDK",
        "import Anthropic from '@anthropic-ai/sdk';\nexport const a = Anthropic;",
      ],
    ])("refuses %s in every test", async (_name, source) => {
      for (const file of [WEB_TEST, PACKAGE_TEST, GMAIL_CLIENT_TEST]) {
        expect(await reports(source, file, "Tests never call")).toBe(true);
      }
    });

    it.each([
      "@job-finder/gmail-client/real-gmail-client",
      "../../../packages/gmail-client/src/real-gmail-client.ts",
      "../../../packages/gmail-client/src/real-gmail-client",
    ])(
      "refuses the real Gmail client at %s outside its package",
      async (from) => {
        const source = `import * as real from '${from}';\nexport const a = real;`;
        expect(await reports(source, WEB_TEST, "real client")).toBe(true);
        expect(await reports(source, PACKAGE_TEST, "real client")).toBe(true);
      },
    );

    it("lets a test use the fake Gmail client", async () => {
      const source =
        "import { createFakeGmailClient } from '@job-finder/gmail-client/fake-gmail-client';\nexport const a = createFakeGmailClient;";
      expect(await lintSource(source, WEB_TEST)).toEqual([]);
    });

    it("lets the gmail-client package's own tests use the real client", async () => {
      const source =
        "import * as real from '../real-gmail-client.ts';\nexport const a = real;";
      expect(await lintSource(source, GMAIL_CLIENT_TEST)).toEqual([]);
    });
  },
);

describe("the package guards", { timeout: LINT_TIMEOUT_MILLISECONDS }, () => {
  it.each([
    [
      "next",
      "import { cookies } from 'next/headers';\nexport const a = cookies;",
      "package does not import Next",
    ],
    [
      "next itself",
      "import next from 'next';\nexport const a = next;",
      "package does not import Next",
    ],
    [
      "react",
      "import { useState } from 'react';\nexport const a = useState;",
      "Only packages/design-system",
    ],
  ])("refuses %s in a package", async (_name, source, expected) => {
    expect(await reports(source, PACKAGE_FILE, expected)).toBe(true);
  });

  it("lets the design system import react but not next", async () => {
    const react =
      "import { useState } from 'react';\nexport const a = useState;";
    const next =
      "import { cookies } from 'next/headers';\nexport const a = cookies;";
    expect(await lintSource(react, DESIGN_SYSTEM_FILE)).toEqual([]);
    expect(await reports(next, DESIGN_SYSTEM_FILE, "Next.js")).toBe(true);
  });

  it("lets a package import another package", async () => {
    const source =
      "import { x } from '@job-finder/database/database-connection';\nexport const a = x;";
    expect(await lintSource(source, PACKAGE_FILE)).toEqual([]);
  });
});

describe(
  "the utilities package guards",
  { timeout: LINT_TIMEOUT_MILLISECONDS },
  () => {
    it.each([
      [
        "an @job-finder package",
        "import { x } from '@job-finder/database/database-connection';\nexport const a = x;",
      ],
      [
        "a node: module",
        "import { readFileSync } from 'node:fs';\nexport const a = readFileSync;",
      ],
    ])("refuses %s in its files and its tests", async (_name, source) => {
      for (const file of [UTILITIES_FILE, UTILITIES_TEST]) {
        expect(
          await reports(source, file, "packages/utilities imports no other"),
        ).toBe(true);
      }
    });

    it.each([
      [
        "an @job-finder package",
        "export const a = () => import('@job-finder/database/database-connection');",
      ],
      ["a node: module", "export const a = () => import('node:fs');"],
    ])(
      "refuses a dynamic import of %s in its files and its tests",
      async (_name, source) => {
        for (const file of [UTILITIES_FILE, UTILITIES_TEST]) {
          expect(
            await reports(source, file, "packages/utilities imports no other"),
          ).toBe(true);
        }
      },
    );

    it("still refuses a re-export in its files and its tests", async () => {
      const source =
        "export { x } from '@job-finder/database/database-connection';";
      for (const file of [UTILITIES_FILE, UTILITIES_TEST]) {
        expect(await reports(source, file, "No re-exports")).toBe(true);
      }
    });

    it("lets another package import a node: module dynamically", async () => {
      const source = "export const a = () => import('node:fs');";
      expect(await lintSource(source, PACKAGE_FILE)).toEqual([]);
    });

    it.each([
      [UTILITIES_FILE, "../../sign-in"],
      [UTILITIES_TEST, "../../../sign-in"],
    ])(
      "refuses another folder of packages by a relative path in %s",
      async (file, folder) => {
        const source = `import { x } from '${folder}/src/owner-login.ts';\nexport const a = x;`;
        expect(
          await reports(source, file, "packages/utilities imports no other"),
        ).toBe(true);
      },
    );

    it("lets packages/sign-in import @job-finder/database", async () => {
      const source =
        "import { x } from '@job-finder/database/database-connection';\nexport const a = x;";
      expect(await lintSource(source, PACKAGE_FILE)).toEqual([]);
    });

    it("still refuses next, react and the Anthropic SDK in its tests", async () => {
      const next =
        "import { cookies } from 'next/headers';\nexport const a = cookies;";
      const react =
        "import { useState } from 'react';\nexport const a = useState;";
      const anthropic =
        "import Anthropic from '@anthropic-ai/sdk';\nexport const a = Anthropic;";
      expect(await reports(next, UTILITIES_TEST, "Next.js")).toBe(true);
      expect(await reports(react, UTILITIES_TEST, "React")).toBe(true);
      expect(await reports(anthropic, UTILITIES_TEST, "Tests never call")).toBe(
        true,
      );
    });

    const bareNodeImport =
      "import { readFileSync } from 'fs';\nexport const a = readFileSync;";

    it("refuses a Node module written without node: in its files and its tests", async () => {
      for (const file of [UTILITIES_FILE, UTILITIES_TEST]) {
        expect(
          await reports(bareNodeImport, file, "Prefer `node:fs` over `fs`"),
        ).toBe(true);
      }
    });

    it("refuses a comment that switches that check off", async () => {
      const source = `// eslint-disable-next-line unicorn/prefer-node-protocol -- a reason\n${bareNodeImport}`;
      expect(
        await reports(
          source,
          UTILITIES_FILE,
          "Disabling 'unicorn/prefer-node-protocol' is not allowed",
        ),
      ).toBe(true);
    });
  },
);

describe("the layout guards", { timeout: LINT_TIMEOUT_MILLISECONDS }, () => {
  it("refuses a package that imports from applications", async () => {
    const source =
      "import { RouteLink } from '../../../applications/web/layout/route-link.tsx';\nexport const a = RouteLink;";
    expect(
      await reports(source, PACKAGE_FILE, "never imports from applications"),
    ).toBe(true);
  });

  it("refuses the worker importing the web app", async () => {
    const source =
      "import { RouteLink } from '../web/layout/route-link.tsx';\nexport const a = RouteLink;";
    expect(
      await reports(source, WORKER_FILE, "worker never imports the web app"),
    ).toBe(true);
  });

  it("refuses a product importing another product", async () => {
    const source =
      "import { SignInScreen } from '../../sign-in/entry-screens/entry-screens.tsx';\nexport const a = SignInScreen;";
    expect(
      await reports(source, WEB_PRODUCT_FILE, "never imports another product"),
    ).toBe(true);
  });

  it("lets a product import the layout and its own files", async () => {
    const source =
      "import { RouteLink } from '../../../layout/route-link.tsx';\nimport { x } from './closed-line-text.ts';\nexport const a = [RouteLink, x];";
    expect(await lintSource(source, WEB_PRODUCT_FILE)).toEqual([]);
  });

  it("lets the worker import a package", async () => {
    const source =
      "import { x } from '@job-finder/database/database-connection';\nexport const a = x;";
    expect(await lintSource(source, WORKER_FILE)).toEqual([]);
  });
});
