import { describe, expect, test } from "vitest";
import { greenhouseAccountOf, jobLinkOf } from "../job-link.ts";

const UUID = "6f9d2b84-1c3e-4a5f-b7d8-9e0f1a2b3c4d";
const COMPANY = "maplelearning";
const GREENHOUSE = { board: "greenhouse", account: COMPANY, id: "7453081002" };

describe("the account and the id of a row's link", () => {
  test.each([
    [
      "https://job-boards.greenhouse.io/maplelearning/jobs/7453081002",
      GREENHOUSE,
    ],
    ["https://boards.greenhouse.io/maplelearning/jobs/7453081002", GREENHOUSE],
    ["https://job-boards.eu.greenhouse.io/another/jobs/7453081002", GREENHOUSE],
    ["https://maplelearning.example/careers?gh_jid=7453081002", GREENHOUSE],
    [
      `https://jobs.lever.co/maple-learning/${UUID}`,
      { board: "lever", account: "maple-learning", id: UUID },
    ],
    [
      `https://jobs.ashbyhq.com/Maple%20Learning/${UUID}`,
      { board: "ashby", account: "Maple%20Learning", id: UUID },
    ],
    [
      "https://apply.workable.com/j/A1B2C3D4E5",
      { board: "workable", id: "A1B2C3D4E5" },
    ],
  ])("are read from %s", (address, link) => {
    expect(jobLinkOf(address, COMPANY)).toEqual(link);
  });

  test.each([
    "https://maplelearning.example/careers/7453081002",
    "https://maplelearning.example/careers?gh_jid=senior",
    "https://job-boards.greenhouse.io/maplelearning",
    "https://job-boards.greenhouse.io/maplelearning/jobs/senior",
    `https://jobs.lever.co/${UUID}`,
    "https://jobs.lever.co/maplelearning/7453081002",
    `https://jobs.ashbyhq.com/maplelearning/${UUID}/application`,
    "https://apply.workable.com/maplelearning/j/A1B2C3D4E5",
    "https://apply.workable.com/j/A1-B2",
    "http://apply.workable.com/j/A1B2C3D4E5",
    "javascript:alert(1)//?gh_jid=7453081002",
    "not a link",
  ])("are not read from %s", (address) => {
    expect(jobLinkOf(address, COMPANY)).toBeUndefined();
  });
});

describe("the account in a Greenhouse link", () => {
  test.each([
    "https://job-boards.greenhouse.io/maplelearning/jobs/7453081002",
    "https://boards.greenhouse.io/maplelearning/jobs/7453081002?gh_src=a",
    "https://job-boards.eu.greenhouse.io/maplelearning/jobs/7453081002",
  ])("is the first part of the path of %s", (address) => {
    expect(greenhouseAccountOf(address)).toBe("maplelearning");
  });

  test.each([
    `https://jobs.lever.co/maplelearning/${UUID}`,
    "https://maplelearning.example/careers?gh_jid=7453081002",
    "https://job-boards.greenhouse.io/embed/job_app?gh_jid=7453081002",
    "not a link",
  ])("is nothing for %s", (address) => {
    expect(greenhouseAccountOf(address)).toBeUndefined();
  });
});
