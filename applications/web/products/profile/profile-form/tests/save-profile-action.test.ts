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
  formData.set("body", "What I want");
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
