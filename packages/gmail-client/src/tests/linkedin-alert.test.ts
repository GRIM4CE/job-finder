import { describe, expect, test } from "vitest";
import { parseLinkedinAlert } from "../linkedin-alert.ts";
import { htmlOf } from "./alert-emails.ts";

const LOCATION = "United States (Remote)";

function jobLink(id: string, text: string): string {
  return `<a href="https://www.linkedin.com/comm/jobs/view/${id}/?trk=PLACEHOLDER">${text}</a>`;
}

function card(inner: string): string {
  return `<table data-test-id="job-card"><tr><td>${inner}</td></tr></table>`;
}

describe("parseLinkedinAlert", () => {
  test("reads the six jobs of the first fixture in order", async () => {
    const postings = parseLinkedinAlert(await htmlOf("linkedin-job-alert.eml"));

    expect(postings).toEqual(
      [
        ["Design Engineer, Design Systems", "Northwind Labs", "9000000001"],
        ["Product Engineer", "Harbor & Finch", "9000000002"],
        ["Design Engineer", "Lumen Staffing", "9000000003"],
        [
          "Senior Frontend Engineer / Design Engineer",
          "Copperline",
          "9000000004",
        ],
        ["Systems Engineer", "Tallgrass Analytics", "9000000005"],
        ["Project Engineer", "MÜLLER ROBOTIK", "9000000006"],
      ].map(([title, company, id]) => ({
        title,
        company,
        location: LOCATION,
        url: `https://www.linkedin.com/jobs/view/${String(id)}/`,
      })),
    );
  });

  test("reads the two jobs of the second fixture", async () => {
    const postings = parseLinkedinAlert(
      await htmlOf("linkedin-job-alert-second.eml"),
    );

    expect(postings).toHaveLength(2);
    expect(postings.map((posting) => posting.title)).toContain(
      "Product Engineer",
    );
  });

  test("throws for HTML with no job card", () => {
    expect(() => parseLinkedinAlert("<p>Hello</p>")).toThrow(/no job card/);
  });

  test("throws for a card whose title link is removed", () => {
    const html = card("<p>Northwind Labs · Remote</p>");

    expect(() => parseLinkedinAlert(html)).toThrow(/no link to the job/);
  });

  test("throws for a card whose p is blank, or that has no p", () => {
    const blank = card(`${jobLink("9000000001", "Engineer")}<p>  </p>`);
    const missing = card(jobLink("9000000001", "Engineer"));

    expect(() => parseLinkedinAlert(blank)).toThrow(/no company/);
    expect(() => parseLinkedinAlert(missing)).toThrow(/no company/);
  });

  test("fails the whole alert when one card is bad", () => {
    const good = card(`${jobLink("9000000001", "Engineer")}<p>Acme · Here</p>`);
    const bad = card("<p>Acme · Here</p>");

    expect(() => parseLinkedinAlert(good + bad)).toThrow();
  });

  test("gives a p with no middle dot as the company and no location", () => {
    const html = card(
      `${jobLink("9000000001", "Engineer")}<p> Acme   Corp </p>`,
    );

    expect(parseLinkedinAlert(html)).toEqual([
      {
        title: "Engineer",
        company: "Acme Corp",
        location: undefined,
        url: "https://www.linkedin.com/jobs/view/9000000001/",
      },
    ]);
  });

  test("splits the company from the location at the first separator only", () => {
    const html = card(
      `${jobLink("9000000001", "Engineer")}<p>Acme · Paris · France</p>`,
    );

    expect(parseLinkedinAlert(html)[0]).toMatchObject({
      company: "Acme",
      location: "Paris · France",
    });
  });

  test("takes the title from the first link to the job with text of its own", () => {
    const html = card(
      `<a href="https://www.linkedin.com/jobs/view/9000000001/"><img src="x"></a>` +
        `<a href="https://www.linkedin.com/jobs/view/9000000001"><span>wrapped</span></a>` +
        `<a href="https://www.linkedin.com/in/someone">Not a job</a>` +
        `${jobLink("9000000001", "  Real   title ")}<p>Acme</p>`,
    );

    expect(parseLinkedinAlert(html)[0]).toMatchObject({
      title: "Real title",
      url: "https://www.linkedin.com/jobs/view/9000000001/",
    });
  });

  test("ignores a link to another host that has a job path", () => {
    const html = card(
      `<a href="https://example.test/jobs/view/9000000001/">Engineer</a><p>Acme</p>`,
    );

    expect(() => parseLinkedinAlert(html)).toThrow(/no link to the job/);
  });

  test("throws for a title longer than the limit", () => {
    const html = card(
      `${jobLink("9000000001", "T".repeat(301))}<p>Acme · Here</p>`,
    );

    expect(() => parseLinkedinAlert(html)).toThrow(/title longer than 300/);
  });

  test("throws for a company longer than the limit", () => {
    const html = card(
      `${jobLink("9000000001", "Engineer")}<p>${"C".repeat(301)} · Here</p>`,
    );

    expect(() => parseLinkedinAlert(html)).toThrow(/company longer than 300/);
  });

  test("throws for a location longer than the limit", () => {
    const html = card(
      `${jobLink("9000000001", "Engineer")}<p>Acme · ${"L".repeat(301)}</p>`,
    );

    expect(() => parseLinkedinAlert(html)).toThrow(/location longer than 300/);
  });

  test("accepts a title of exactly the limit", () => {
    const html = card(
      `${jobLink("9000000001", "T".repeat(300))}<p>Acme · Here</p>`,
    );

    expect(parseLinkedinAlert(html)).toHaveLength(1);
  });
});
