import { findPostingReader } from "@job-finder/database/posting-reader-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { savePostingReader } from "../save-posting-reader-action";

const shared = vi.hoisted((): { database: unknown; session: unknown } => ({
  database: undefined,
  session: undefined,
}));

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInAction: () => Promise.resolve(shared.session),
}));

let database: ReturnType<typeof openTestDatabase>;

beforeEach(() => {
  database = openTestDatabase();
  shared.database = database;
  shared.session = { id: 1 };
});

function press(reader?: string): Promise<void> {
  const formData = new FormData();
  if (reader !== undefined) {
    formData.set("reader", reader);
  }
  return savePostingReader(formData);
}

describe("savePostingReader", () => {
  test("saves the reader pressed", async () => {
    await press("sonnet");

    expect(findPostingReader(database).reader).toBe("sonnet");
  });

  test.each(["opus", "claude-sonnet-5-6", "Sonnet", "", undefined])(
    "refuses %j, which is neither reader",
    async (value) => {
      await press(value);

      expect(findPostingReader(database)).toEqual({
        reader: "haiku",
        savedAt: undefined,
      });
    },
  );

  test("saves nothing with no session", async () => {
    shared.session = undefined;

    await press("sonnet");

    expect(findPostingReader(database).savedAt).toBeUndefined();
  });
});
