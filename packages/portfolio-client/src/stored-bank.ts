import {
  type BankVersionRow,
  getNewestBankVersion,
} from "@job-finder/database/bank-version-queries";
import type { Database } from "@job-finder/database/database-connection";
import { type ResumeBank, readResumeBank } from "./resume-bank.ts";

// Every stored copy passed this check when it was pulled.
export function readStoredBank(version: BankVersionRow): ResumeBank {
  const reading = readResumeBank(version.body);
  if (!reading.isRead) {
    throw new Error(`The stored resume bank is ${reading.failure}.`);
  }
  return reading.bank;
}

// Undefined with no copy of the bank.
export function readNewestBank(database: Database): ResumeBank | undefined {
  const version = getNewestBankVersion(database);
  return version === undefined ? undefined : readStoredBank(version);
}
