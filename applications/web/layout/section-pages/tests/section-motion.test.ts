import { describe, expect, test } from "vitest";
import {
  sectionChange,
  sectionMotion,
  shownSections,
  withoutSection,
} from "../section-motion";

const NOTHING_DRAWN = { hasDrawn: false, paths: [] };

describe("sectionChange", () => {
  test("slides nothing on the first menu drawn", () => {
    expect(sectionChange(NOTHING_DRAWN, "/profile")).toEqual({
      openPath: "/profile",
      closingPaths: [],
      isOpening: false,
    });
  });

  test("slides a section open after a menu that had none open", () => {
    const change = sectionChange({ hasDrawn: true, paths: [] }, "/profile");

    expect(change).toEqual({
      openPath: "/profile",
      closingPaths: [],
      isOpening: true,
    });
  });

  test("slides the old section shut and the new one open", () => {
    const change = sectionChange(
      { hasDrawn: true, paths: ["/analytics"] },
      "/profile",
    );

    expect(change).toEqual({
      openPath: "/profile",
      closingPaths: ["/analytics"],
      isOpening: true,
    });
  });

  test("slides nothing between two pages of one section", () => {
    const change = sectionChange(
      { hasDrawn: true, paths: ["/settings"] },
      "/settings",
    );

    expect(change).toEqual({
      openPath: "/settings",
      closingPaths: [],
      isOpening: false,
    });
  });

  test("keeps every list still shown, so a second click moves nothing", () => {
    const change = sectionChange(
      { hasDrawn: true, paths: ["/profile", "/analytics"] },
      "/settings",
    );

    expect(change.closingPaths).toEqual(["/profile", "/analytics"]);
  });

  test("does not slide open a section whose list was still shown", () => {
    const change = sectionChange(
      { hasDrawn: true, paths: ["/profile", "/analytics"] },
      "/analytics",
    );

    expect(change).toEqual({
      openPath: "/analytics",
      closingPaths: ["/profile"],
      isOpening: false,
    });
  });

  test("slides the open section shut on a page outside every section", () => {
    const change = sectionChange(
      { hasDrawn: true, paths: ["/settings"] },
      undefined,
    );

    expect(change).toEqual({
      openPath: undefined,
      closingPaths: ["/settings"],
      isOpening: false,
    });
  });
});

describe("shownSections", () => {
  test("lists the open section first, then the ones closing", () => {
    const shown = shownSections({
      openPath: "/settings",
      closingPaths: ["/profile"],
      isOpening: true,
    });

    expect(shown).toEqual({ hasDrawn: true, paths: ["/settings", "/profile"] });
  });

  test("lists only the ones closing when no section is open", () => {
    const shown = shownSections({
      openPath: undefined,
      closingPaths: ["/profile"],
      isOpening: false,
    });

    expect(shown).toEqual({ hasDrawn: true, paths: ["/profile"] });
  });
});

describe("withoutSection", () => {
  test("drops a list that started to slide shut", () => {
    const shown = withoutSection(
      { hasDrawn: true, paths: ["/settings", "/profile"] },
      "/profile",
    );

    expect(shown).toEqual({ hasDrawn: true, paths: ["/settings"] });
  });
});

describe("sectionMotion", () => {
  const change = {
    openPath: "/settings",
    closingPaths: ["/profile"],
    isOpening: true,
  };

  test("is closing for a section the change slides shut", () => {
    expect(sectionMotion("/profile", change)).toBe("closing");
  });

  test("is opening for the open section of a change that slides it open", () => {
    expect(sectionMotion("/settings", change)).toBe("opening");
  });

  test("is none for the open section of a change that slides nothing", () => {
    const still = { ...change, closingPaths: [], isOpening: false };

    expect(sectionMotion("/settings", still)).toBeUndefined();
  });
});
