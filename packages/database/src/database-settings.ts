import {
  type Environment,
  readVariable,
} from "@job-finder/utilities/environment";

export type DatabaseSettings = {
  readonly databasePath: string;
};

export function readDatabaseSettings(
  environment: Environment,
): DatabaseSettings {
  return { databasePath: readVariable(environment, "DATABASE_PATH") };
}

export function validateDatabaseSettings(
  environment: Environment,
): DatabaseSettings {
  const settings = readDatabaseSettings(environment);
  if (settings.databasePath.length === 0) {
    throw new Error(
      "DATABASE_PATH is not set. Set it to the SQLite file, for example ./data/job-finder.sqlite.",
    );
  }
  return settings;
}
