import path from "node:path";
import type { Database } from "@job-finder/database/database-connection";
import { saveBankSource } from "@job-finder/database/bank-source-queries";
import { pullResumeBank } from "@job-finder/portfolio-client/pull-resume-bank";
import { daysBefore } from "@job-finder/utilities/moments";
import { daysAgo } from "./seed-time.ts";

const FIXTURE_FOLDER = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "packages",
  "portfolio-client",
  "fixtures",
);
// An invented address: the fake client ignores it.
const ADDRESS = "https://example.com/resume.json";
const PULLS = [
  { fileName: "first-published-resume.json", daysAgo: 30 },
  { fileName: "republished-resume.json", daysAgo: 3 },
] as const;

export async function seedBank(database: Database): Promise<void> {
  saveBankSource(database, ADDRESS, daysAgo(PULLS[0].daysAgo));
  for (const pull of PULLS) {
    await pullResumeBank(
      database,
      {
        PORTFOLIO_CLIENT: "fake",
        PORTFOLIO_FAKE_FILE_PATH: path.join(FIXTURE_FOLDER, pull.fileName),
      },
      daysBefore(new Date(), pull.daysAgo),
    );
  }
}
