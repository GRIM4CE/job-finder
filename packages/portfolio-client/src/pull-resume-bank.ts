import type { Database } from "@job-finder/database/database-connection";
import { getBankSource } from "@job-finder/database/bank-source-queries";
import {
  addBankVersionIfNewer,
  type BankVersionAddition,
} from "@job-finder/database/bank-version-queries";
import type { Environment } from "@job-finder/utilities/environment";
import { fetchResumeFile } from "./fetch-resume-file.ts";
import { type PullFailure, readResumeBank } from "./resume-bank.ts";

export type PullOutcome =
  | { readonly kind: "no_address" }
  | {
      readonly kind: "added";
      readonly version: string;
      readonly previousVersion?: string;
    }
  | { readonly kind: "same"; readonly savedVersion: string }
  | {
      readonly kind: "older";
      readonly version: string;
      readonly savedVersion: string;
    }
  | { readonly kind: "failed"; readonly failure: PullFailure };

function outcomeOf(
  addition: BankVersionAddition,
  version: string,
): PullOutcome {
  switch (addition.outcome) {
    case "added": {
      const previousVersion = addition.previous?.file_version;
      return { kind: "added", version, previousVersion };
    }
    case "same": {
      return { kind: "same", savedVersion: addition.newest.file_version };
    }
    case "older": {
      const savedVersion = addition.newest.file_version;
      return { kind: "older", version, savedVersion };
    }
  }
}

export async function pullResumeBank(
  database: Database,
  environment: Environment,
  now: Date,
): Promise<PullOutcome> {
  const source = getBankSource(database);
  if (source === undefined) {
    return { kind: "no_address" };
  }
  const file = await fetchResumeFile(source.address, environment);
  if (!file.isFetched) {
    return { kind: "failed", failure: file.failure };
  }
  const reading = readResumeBank(file.body);
  if (!reading.isRead) {
    return { kind: "failed", failure: reading.failure };
  }
  const addition = addBankVersionIfNewer(database, {
    fileVersion: reading.bank.version,
    fileModifiedAt: reading.bank.modifiedAt,
    pulledAt: now.toISOString(),
    body: file.body,
  });
  return outcomeOf(addition, reading.bank.version);
}
