import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "./database-connection.ts";
import { MIGRATIONS_FOLDER, migrateDatabase } from "./migration-runner.ts";

// Data functions are tested against a real database, never a fake (record
// 0022).
export function openTestDatabase(): Database {
  const database = openDatabase(IN_MEMORY_DATABASE);
  migrateDatabase(database, MIGRATIONS_FOLDER);
  return database;
}
