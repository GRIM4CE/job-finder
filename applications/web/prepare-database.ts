import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  MIGRATIONS_FOLDER,
  migrateDatabase,
} from "@job-finder/database/migration-runner";

export function prepareDatabase(): void {
  const applied = migrateDatabase(
    getSharedDatabase(process.env),
    MIGRATIONS_FOLDER,
  );
  if (applied.length > 0) {
    console.info(`Applied migrations: ${applied.join(", ")}`);
  }
}
