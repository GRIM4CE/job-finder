import { type Database, runInTransaction } from "../database-connection.ts";
import { queueRatingTask } from "../resumes/skill-rating-queries.ts";

export type BankVersionRow = {
  readonly id: number;
  readonly file_version: string;
  readonly file_modified_at: string;
  readonly pulled_at: string;
  readonly body: string;
};

export type NewBankVersion = {
  readonly fileVersion: string;
  readonly fileModifiedAt: string;
  readonly pulledAt: string;
  readonly body: string;
};

export function getNewestBankVersion(
  database: Database,
): BankVersionRow | undefined {
  return database
    .prepare("SELECT * FROM bank_version ORDER BY id DESC LIMIT 1")
    .get() as BankVersionRow | undefined;
}

export function findBankVersion(
  database: Database,
  id: number,
): BankVersionRow | undefined {
  return database.prepare("SELECT * FROM bank_version WHERE id = ?").get(id) as
    BankVersionRow | undefined;
}

function insertBankVersion(
  database: Database,
  version: NewBankVersion,
): BankVersionRow {
  return database
    .prepare(
      `INSERT INTO bank_version
         (file_version, file_modified_at, pulled_at, body)
       VALUES (?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      version.fileVersion,
      version.fileModifiedAt,
      version.pulledAt,
      version.body,
    ) as BankVersionRow;
}

// Numeric collation puts 1.10.0 after 1.9.0, and reads 1.01.0 as 1.1.0.
function compareFileVersions(first: string, second: string): number {
  return first.localeCompare(second, "en", { numeric: true });
}

export type BankVersionAddition =
  | {
      readonly outcome: "added";
      readonly newest: BankVersionRow;
      readonly previous: BankVersionRow | undefined;
    }
  | { readonly outcome: "same" | "older"; readonly newest: BankVersionRow };

export function addBankVersionIfNewer(
  database: Database,
  newVersion: NewBankVersion,
): BankVersionAddition {
  return runInTransaction(database, () => {
    const previous = getNewestBankVersion(database);
    if (previous !== undefined) {
      const order = compareFileVersions(
        newVersion.fileVersion,
        previous.file_version,
      );
      if (order <= 0) {
        return { outcome: order === 0 ? "same" : "older", newest: previous };
      }
    }
    const newest = insertBankVersion(database, newVersion);
    // Its new wordings are rated (record 0178).
    queueRatingTask(database, new Date(newVersion.pulledAt), {
      isBudgetIgnored: false,
    });
    return { outcome: "added", newest, previous };
  });
}
