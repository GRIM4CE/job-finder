import { expect } from "@playwright/test";
import {
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { pathOf } from "./access-state.ts";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import {
  EARLIER_PULL,
  posting,
  seedPostings,
  seedProfileVersion,
  setEarlierPullTime,
  test,
} from "./database-state.ts";
import { seedScore } from "./read-job-state.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import {
  bankPullSection,
  publishFakeResumeFile,
  pullBankOnPage,
} from "./portfolio-file.ts";
import {
  BODY_TEXT,
  bulletOf,
  CAN_LEAD_TINT,
  card,
  CARD_NAMES,
  expectAllBullets,
  expectKeystoneOnly,
  facts,
  headings,
  MUTED_TEXT,
  PAGE_PATH,
  part,
  parts,
  PARTS,
  pickPart,
  pullAndOpen,
  sentences,
  SKILL_TINT,
  tag,
  TECHNOLOGY_TINT,
  wordColors,
} from "./resume-material-screen.ts";
import { cardOf, tagsOf } from "./score-screen.ts";
import { PROFILE_LINKS } from "./page-links.ts";
import {
  boxOf,
  currentEntries,
  expectNoSidewaysScroll,
  LAPTOP,
  menuButton,
  openMenu,
  pagesMenu,
  PHONE,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { expectWholeInRow } from "./scrolling-row-screen.ts";
import { leaveSidebar } from "./sidebar-motion.ts";
import { SERVER_NUMBER } from "./test-server.ts";

test.describe(`Resume material at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("shows the pulled copy with its parts, and a pick is kept on reload and left with Back @smoke", async ({
    page,
  }) => {
    await pullAndOpen(page);
    // A time well in the past, so that a line showing today's date is seen.
    setEarlierPullTime();
    await page.reload();
    const pulled = shortDateText(EARLIER_PULL, serverTimeZone());
    await expect(
      page.getByRole("main").getByText(`Version 1.1.0, pulled ${pulled}.`),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
    await expect(parts(page).getByRole("link")).toHaveText(PARTS);
    await expect(page.getByRole("main").getByText("Harbor Print")).toHaveCount(
      0,
    );
    await expectAllBullets(page);
    const list = await boxOf(parts(page));
    const first = await boxOf(card(page, "Lumen Audio"));
    expect(list.x + list.width).toBeLessThanOrEqual(first.x);
    const divider = await boxOf(parts(page).getByRole("separator"));
    const projects = await boxOf(part(page, "Projects 1"));
    const summaries = await boxOf(part(page, "Summaries 16"));
    await expect(parts(page).getByRole("separator")).toHaveCount(1);
    expect(divider.y).toBeGreaterThan(projects.y + projects.height);
    expect(divider.y).toBeLessThan(summaries.y);

    await pickPart(page, "Keystone Realty 2");

    await page.waitForURL((url) => url.search === "?part=job-keystone");
    await expectKeystoneOnly(page);
    await page.reload();
    await expectKeystoneOnly(page);
    await page.goBack();
    await page.waitForURL((url) => url.search === "");
    await expectAllBullets(page);
  });

  test("a bullet's facts, a summary card, the education lines and the location are drawn", async ({
    page,
  }) => {
    await pullAndOpen(page);
    await expect(facts(bulletOf(page, "Created the design system"))).toHaveText(
      ["2024", "React", "Vue", "Design systems", "Can lead"],
    );

    await pickPart(page, "Summaries 16");
    await expect(sentences(card(page, "Role"))).toHaveText([
      "I build the components other teams start from.",
      "I lead small teams through large replacements.",
    ]);

    await pickPart(page, "Education 1");
    await expect(page.getByRole("main").getByRole("paragraph")).toHaveText([
      /^Version 1\.1\.0, pulled /,
      "Bachelor of Fine Arts, Graphic design",
      "Northfield State University, Springfield, IL",
    ]);
    await expect(
      tag(page.getByRole("main"), "Bachelor of Fine Arts, Graphic design"),
    ).toHaveCSS("color", BODY_TEXT);
    await expect(
      tag(
        page.getByRole("main"),
        "Northfield State University, Springfield, IL",
      ),
    ).toHaveCSS("color", MUTED_TEXT);

    await pickPart(page, "Location 1");
    await expect(page.getByRole("main").getByRole("paragraph")).toHaveText([
      /^Version 1\.1\.0, pulled /,
      "Springfield, IL, US",
    ]);
  });

  test("tags are tinted by kind, here and on a Search card", async ({
    page,
  }) => {
    const [row] = seedPostings([
      posting({ key: "tinted", title: "Tinted One", location: "Remote" }),
    ]);
    seedProfileVersion();
    seedScore(row.id, 88);
    // One the bank has, so that its tag is tinted and not dashed.
    seedTechnologyRead(row.id, ["TypeScript"]);
    await pullAndOpen(page);

    const bullet = bulletOf(page, "Created the design system");
    for (const [name, tint] of [
      ["React", TECHNOLOGY_TINT],
      ["Vue", TECHNOLOGY_TINT],
      ["Design systems", SKILL_TINT],
      ["Can lead", CAN_LEAD_TINT],
    ] as const) {
      await expect(tag(bullet, name)).toHaveCSS("background-color", tint);
      await expect(tag(bullet, name)).toHaveCSS("color", BODY_TEXT);
    }
    await expect(tag(bullet, "Can lead")).toHaveCSS("font-weight", "700");
    await expect(tag(bullet, "React")).toHaveCSS("font-weight", "400");

    await page.goto("/");

    const searchTag = tag(tagsOf(cardOf(page, "Tinted One")), "TypeScript");
    await expect(searchTag).toHaveCSS("background-color", TECHNOLOGY_TINT);
    await expect(searchTag).toHaveCSS("color", BODY_TEXT);
  });

  test("the first skills row is in the technology tint, and bracketed words are muted", async ({
    page,
  }) => {
    await pullAndOpen(page);

    const bullet = sentences(card(page, "Lumen Audio")).first();
    expect(await wordColors(bullet)).toEqual([
      [
        "Built a video feed that doubled conversion on the song page ",
        BODY_TEXT,
      ],
      ["[in React]", MUTED_TEXT],
      [".", BODY_TEXT],
    ]);

    await pickPart(page, "Skills 17");

    for (const [row, names, tint] of [
      [
        "Languages, frameworks and tools",
        [
          "React",
          "Vue",
          "TypeScript",
          "Playwright",
          "Webpack",
          "Vite",
          "Rollup",
          "Babel",
          "Sass",
          "Node.js",
          "PostCSS",
          "Brotli",
          "Nginx",
          "Cloudflare",
        ],
        TECHNOLOGY_TINT,
      ],
      ["Technical skills", ["Performance", "Testing", "Mentoring"], SKILL_TINT],
    ] as const) {
      for (const name of names) {
        await expect(tag(card(page, row), name)).toHaveCSS(
          "background-color",
          tint,
        );
      }
    }
  });

  test("About you and Resume material are listed under Profile only while Profile is open, and the open one is the only current link", async ({
    page,
  }) => {
    // Analytics is open, so its own pages are listed.
    const analyticsOpen = [
      "Search 0",
      "Analytics",
      "Overview",
      "App quality",
      "Profile",
      "Settings",
    ];
    const links = sidebar(page).getByRole("link");
    const current = sidebar(page).locator('[aria-current="page"]');
    const link = (name: string) =>
      sidebar(page).getByRole("link", { name, exact: true });
    seedConnectedGmail({ lastPolledAt: new Date().toISOString() });
    await startSignedIn(page);
    await page.goto("/analytics");
    await expect(links).toHaveText(analyticsOpen);

    await link("Profile").click();

    await page.waitForURL((url) => url.pathname === "/profile");
    await leaveSidebar(page);
    await expect(links).toHaveText(PROFILE_LINKS);
    await expect(current).toHaveText("About you");
    const profile = await boxOf(link("Profile"));
    const aboutYou = await boxOf(link("About you"));
    const material = await boxOf(link("Resume material"));
    expect(aboutYou.y).toBeGreaterThanOrEqual(profile.y + profile.height);
    expect(material.y).toBeGreaterThanOrEqual(aboutYou.y + aboutYou.height);

    await link("Resume material").click();

    await page.waitForURL((url) => url.pathname === PAGE_PATH);
    await expect(links).toHaveText(PROFILE_LINKS);
    await expect(current).toHaveText("Resume material");
    await expect(
      page.getByRole("complementary").getByText(/^Mail /),
    ).toBeVisible();

    await link("Analytics").click();

    await page.waitForURL((url) => url.pathname === "/analytics");
    await leaveSidebar(page);
    await expect(links).toHaveText(analyticsOpen);
  });

  test("the Bullets count on Bank pull opens Resume material", async ({
    page,
  }) => {
    publishFakeResumeFile(SERVER_NUMBER, "republished-resume");
    await startSignedIn(page);
    await pullBankOnPage(page);
    // The space between the form above and the rows, 0.5rem.
    await expect(bankPullSection(page).locator("dl")).toHaveCSS(
      "margin-top",
      "8px",
    );

    await bankPullSection(page)
      .getByRole("link", { name: "9", exact: true })
      .click();

    await page.waitForURL((url) => url.pathname === PAGE_PATH);
    await expect(headings(page)).toHaveText(CARD_NAMES);
  });

  test("before the first pull, it only says so and links to Bank pull", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto(PAGE_PATH);
    const main = page.getByRole("main");

    await expect(main).toHaveText("Nothing pulled yet.Bank pull");
    await expect(main.getByRole("link")).toHaveCount(1);

    await main.getByRole("link", { name: "Bank pull", exact: true }).click();

    await page.waitForURL((url) => url.pathname === "/settings/bank-pull");
    await expect(bankPullSection(page)).toBeVisible();
  });
});

test.describe("Resume material in a short window", () => {
  test.use({ viewport: { width: LAPTOP.width, height: 400 } });

  test("picking a part does not move the page", async ({ page }) => {
    const scrolled = 60;
    await pullAndOpen(page);
    await expect(headings(page)).toHaveText(CARD_NAMES);
    await page.evaluate((top) => {
      window.scrollTo(0, top);
    }, scrolled);

    await pickPart(page, "Lumen Audio 6");

    await expect(headings(page)).toHaveText(["Lumen Audio"]);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });
});

test.describe(`Resume material at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the parts are a row above the bullets, a pick works, and the page never scrolls sideways", async ({
    page,
  }) => {
    await pullAndOpen(page);

    await expect(menuButton(page, "Resume material")).toBeVisible();
    await openMenu(page);
    await expect(pagesMenu(page).getByRole("link")).toHaveText(PROFILE_LINKS);
    await expect(currentEntries(page)).toHaveText("Resume material");
    await expectNoSidewaysScroll(page, PHONE.width);
    await page.keyboard.press("Escape");
    await expect(parts(page).getByRole("link")).toHaveText(PARTS);
    const row = await boxOf(parts(page));
    const first = await boxOf(card(page, "Lumen Audio"));
    expect(row.y + row.height).toBeLessThanOrEqual(first.y);
    for (const link of await parts(page).getByRole("link").all()) {
      expect((await boxOf(link)).y).toBe((await boxOf(part(page, PARTS[0]))).y);
    }
    const isOverflowing = await parts(page).evaluate(
      (element) => element.scrollWidth > element.clientWidth,
    );
    expect(isOverflowing).toBe(true);
    await expectNoSidewaysScroll(page, PHONE.width);

    await pickPart(page, "Keystone Realty 2");

    await expectKeystoneOnly(page);
    await expectNoSidewaysScroll(page, PHONE.width);
    for (const name of PARTS) {
      await pickPart(page, name);
      await expectNoSidewaysScroll(page, PHONE.width);
    }
  });

  test("a page opened on the last part shows its chip in the row, and the page stays at its top", async ({
    page,
  }) => {
    await pullAndOpen(page);
    // Short enough that the page can scroll, so that moving it would be seen.
    await page.setViewportSize({ width: PHONE.width, height: 200 });

    await page.goto(`${PAGE_PATH}?part=location`);

    await expectWholeInRow(part(page, "Location 1"), parts(page));
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual(
      [0, 0],
    );
  });

  test("a page opened with no part leaves the row at its left end", async ({
    page,
  }) => {
    await pullAndOpen(page);
    await page.waitForLoadState("networkidle");

    await expect(parts(page)).toHaveJSProperty("scrollLeft", 0);
  });

  test("picking a part leaves the row where it was scrolled to", async ({
    page,
  }) => {
    await pullAndOpen(page);
    // The row's own move, on opening, is over once the scripts have run.
    await page.waitForLoadState("networkidle");
    const end = await parts(page).evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
      return element.scrollLeft;
    });
    expect(end).toBeGreaterThan(0);
    // Else the click itself would move the row.
    await expectWholeInRow(part(page, "Skills 17"), parts(page));

    await pickPart(page, "Skills 17");

    await expect(parts(page)).toHaveJSProperty("scrollLeft", end);
  });
});

test.describe("Resume material's access", () => {
  test("a new browser with no cookie that opens it ends on /signin @smoke", async ({
    page,
    browser,
  }) => {
    await startSignedIn(page);
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();
    await freshPage.goto(PAGE_PATH);
    expect(pathOf(freshPage)).toBe("/signin");
    await freshContext.close();
  });
});
