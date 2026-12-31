import { describe, expect, test } from "vitest";
import { parseBuiltInAlert } from "../built-in-alert.ts";
import { splitEmail } from "../split-email.ts";
import { htmlOf, readAlertEmail } from "./alert-emails.ts";

const FIXTURE = "built-in-job-alert.eml";
const TRACKER = "https://example.r.us-west-2.awstrack.me/L0/";
const TRACKING_TAIL = "/1/PLACEHOLDER-000000/PLACEHOLDER=000";

function wrapped(target: string): string {
  return `${TRACKER}${encodeURIComponent(target)}${TRACKING_TAIL}`;
}

function jobLink(href: string, ...texts: string[]): string {
  const spans = texts.map((text) => `<div><span>${text}</span></div>`);
  return `<a href="${href}">${spans.join(" ")}</a>`;
}

describe("splitEmail on the Built In fixture", () => {
  test("gives the sender address and the subject", async () => {
    const email = await splitEmail(readAlertEmail(FIXTURE));

    expect(email.fromAddress).toBe("noreply@builtin.com");
    expect(email.subject).toBe("New Senior Frontend Engineer Job Matches");
  });
});

describe("parseBuiltInAlert", () => {
  test("reads the three jobs of the fixture in order", async () => {
    const postings = parseBuiltInAlert(await htmlOf(FIXTURE));

    expect(postings).toEqual([
      {
        title: "Senior Frontend Engineer, Scheduling & Intake",
        company: "Bramble Health",
        location: "Remote, Multiple Locations",
        url: "https://builtin.com/job/senior-frontend-engineer-scheduling-intake/9100001",
      },
      {
        title: "Senior Frontend Engineer, Clinical Tools",
        company: "Bramble Health",
        location: "Remote, Multiple Locations",
        url: "https://builtin.com/job/senior-frontend-engineer-clinical-tools/9100002",
      },
      {
        title: "Product Engineer",
        company: "Harbor & Finch",
        location: "Remote, United States",
        url: "https://builtin.com/job/product-engineer/9100003",
      },
    ]);
  });

  test("gives the same url for a link that is not wrapped, without the query and the last slash", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123/?utm=x",
      "Acme",
      "Some Role",
      "Remote",
    );

    expect(parseBuiltInAlert(html)).toEqual([
      {
        title: "Some Role",
        company: "Acme",
        location: "Remote",
        url: "https://builtin.com/job/some-role/123",
      },
    ]);
  });

  test("gives a location of undefined for a link with only a company and a title", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123",
      "Acme",
      "Some Role",
    );

    expect(parseBuiltInAlert(html)[0]).toMatchObject({
      company: "Acme",
      title: "Some Role",
      location: undefined,
    });
  });

  test("collapses white space in each text and drops the blank ones", () => {
    const html = `<a href="https://builtin.com/job/some-role/123"> Acme\n Corp <b> </b><i>  Some   Role </i> Paris </a>`;

    expect(parseBuiltInAlert(html)).toMatchObject([
      { company: "Acme Corp", title: "Some Role", location: "Paris" },
    ]);
  });

  test("throws for HTML with no job link", () => {
    expect(() => parseBuiltInAlert("<p>Hello</p>")).toThrow(/no link to a job/);
  });

  test("throws for a job link with one text", () => {
    const html = jobLink("https://builtin.com/job/some-role/123", "Acme");

    expect(() => parseBuiltInAlert(html)).toThrow(/fewer than two texts/);
  });

  test("fails the whole alert when one job link is bad", () => {
    const good = jobLink("https://builtin.com/job/a/1", "Acme", "Role");
    const bad = jobLink("https://builtin.com/job/b/2", "Acme");

    expect(() => parseBuiltInAlert(good + bad)).toThrow();
  });

  test("does not count a wrapped link to /jobs or one that cannot be decoded as a job link", () => {
    const html =
      jobLink(wrapped("https://builtin.com/jobs"), "More", "Jobs") +
      jobLink(
        `${TRACKER}https:%2F%2Fbuiltin.com%2Fjob%2Fsome-role%2F123%ZZ${TRACKING_TAIL}`,
        "Acme",
        "Some Role",
      );

    expect(() => parseBuiltInAlert(html)).toThrow(/no link to a job/);
  });

  test("skips an a with no href, a relative href and a link on another host", () => {
    const html =
      `<a>Acme<br>Role</a>` +
      jobLink("/job/some-role/123", "Acme", "Role") +
      jobLink("https://www.builtin.com/job/some-role/123", "Acme", "Role") +
      jobLink("https://builtin.com/job/some-role/", "Acme", "Role") +
      jobLink("https://builtin.com/job/some/role/123", "Acme", "Role") +
      jobLink("https://builtin.com/job/some-role/12x", "Acme", "Role") +
      jobLink("https://builtin.com/job/ok/9", "Acme", "Role");

    expect(parseBuiltInAlert(html).map((posting) => posting.url)).toEqual([
      "https://builtin.com/job/ok/9",
    ]);
  });

  test("reads a wrapped target that runs to the end of the path", () => {
    const target = encodeURIComponent("https://builtin.com/job/some-role/123");
    const html = jobLink(`${TRACKER}${target}`, "Acme", "Some Role");

    expect(parseBuiltInAlert(html)[0]?.url).toBe(
      "https://builtin.com/job/some-role/123",
    );
  });

  test("throws for a title longer than the limit", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123",
      "Acme",
      "T".repeat(301),
    );

    expect(() => parseBuiltInAlert(html)).toThrow(/title longer than 300/);
  });

  test("throws for a company longer than the limit", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123",
      "C".repeat(301),
      "Some Role",
    );

    expect(() => parseBuiltInAlert(html)).toThrow(/company longer than 300/);
  });

  test("throws for a location longer than the limit", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123",
      "Acme",
      "Some Role",
      "L".repeat(301),
    );

    expect(() => parseBuiltInAlert(html)).toThrow(/location longer than 300/);
  });

  test("throws for a job link with more location texts than the limit", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123",
      "Acme",
      "Some Role",
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
    );

    expect(() => parseBuiltInAlert(html)).toThrow(/more than 4 location texts/);
  });

  test("accepts a job link with exactly the limit of location texts", () => {
    const html = jobLink(
      "https://builtin.com/job/some-role/123",
      "Acme",
      "Some Role",
      "One",
      "Two",
      "Three",
      "Four",
    );

    expect(parseBuiltInAlert(html)[0]?.location).toBe("One, Two, Three, Four");
  });
});
