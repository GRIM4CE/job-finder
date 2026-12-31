import { findOwnerPhone } from "@job-finder/database/owner-contact-queries";
import {
  findLatestProfileVersion,
  insertProfileVersion,
} from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { saveProfile } from "../save-profile-action";

const shared = vi.hoisted((): { database: unknown } => ({
  database: undefined,
}));

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInAction: () => Promise.resolve({ id: 1 }),
}));

let database: ReturnType<typeof openTestDatabase>;

beforeEach(() => {
  database = openTestDatabase();
  shared.database = database;
});

function save(role: string): Promise<void> {
  const formData = new FormData();
  formData.set("rolesWanted", role);
  return saveProfile(formData);
}

const sortTasks = () =>
  database
    .prepare("SELECT 1 FROM task WHERE kind = 'sort_by_profile_filters'")
    .all().length;

describe("saveProfile and the sorting under the profile's filters", () => {
  test("queues one task for a new version, and none for an unchanged profile", async () => {
    await save("Frontend");
    expect(sortTasks()).toBe(1);

    database.exec("DELETE FROM task");
    await save("Frontend");
    expect(sortTasks()).toBe(0);

    await save("Design systems");
    expect(sortTasks()).toBe(1);
  });
});

describe("saveProfile and the salary looked for", () => {
  function saveWanted(targetSalary: string): Promise<void> {
    const formData = new FormData();
    formData.set("minimumSalary", "$150,000");
    formData.set("targetSalary", targetSalary);
    formData.set("phoneNumber", "(555) 010-0142");
    return saveProfile(formData);
  }

  test("saves nothing when it cannot be read", async () => {
    await saveWanted("120k");

    expect(findLatestProfileVersion(database)).toBeUndefined();
    expect(findOwnerPhone(database)).toBeUndefined();
  });

  test("saves it as typed when it is under the lowest one", async () => {
    await saveWanted("$100,000");

    const version = findLatestProfileVersion(database);
    expect(version?.minimum_salary_cents).toBe(15_000_000);
    expect(JSON.parse(version?.picks ?? "{}")).toMatchObject({
      targetSalaryCents: 10_000_000,
    });
  });
});

describe("saveProfile and the text of an old version", () => {
  const OLD_TEXT = "  What I do\n\nWhat I want  ";

  const versions = () =>
    database.prepare("SELECT * FROM profile_version ORDER BY id").all();

  beforeEach(() => {
    insertProfileVersion(database, {
      body: OLD_TEXT,
      minimumSalaryCents: undefined,
      createdAt: "2026-12-12T08:00:00.000Z",
    });
  });

  test("adds no version when nothing is picked", async () => {
    const before = versions();

    await saveProfile(new FormData());

    expect(versions()).toEqual(before);
  });

  test("adds a version with picks and an empty text when something changed, and leaves the old text", async () => {
    const formData = new FormData();
    formData.set("minimumSalary", "$150,000");

    await saveProfile(formData);

    expect(versions()).toMatchObject([
      { body: OLD_TEXT, picks: null },
      { body: "", minimum_salary_cents: 15_000_000 },
    ]);
    expect(
      JSON.parse(findLatestProfileVersion(database)?.picks ?? "null"),
    ).toMatchObject({ rolesWanted: [] });
  });
});
