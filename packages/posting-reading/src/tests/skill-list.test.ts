import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type Skill, SKILL_LIST, SKILL_LIST_VERSION } from "../skill-list.ts";
import { TESTED_PROMPT } from "./tested-wording.ts";

describe("the skill list", () => {
  test("is version 1, with 52 different names in lowercase", () => {
    const names = SKILL_LIST.map((skill) => skill.name);

    expect(SKILL_LIST_VERSION).toBe(1);
    expect(names).toHaveLength(52);
    expect(new Set(names).size).toBe(52);
    expect(names).toEqual(names.map((name) => name.toLowerCase()));
  });

  test("holds each name with its meaning as they were tested, in order", () => {
    const tested = TESTED_PROMPT.split("\n")
      .slice(-SKILL_LIST.length)
      .map((line) => line.slice("- ".length));

    expect(
      SKILL_LIST.map(({ name, meaning }) => `${name}: ${meaning}`),
    ).toEqual(tested);
  });
});

// The prompts that hold the skill list, as the modules now loaded write them.
async function promptsNow(): Promise<string[]> {
  const { SYSTEM_PROMPT, SAVE_READ_SYSTEM_PROMPT } =
    await import("../reading-prompt.ts");
  const { suggestSkillNames } = await import("../suggest-skill-names.ts");
  const database = openTestDatabase();
  const prompts = [SYSTEM_PROMPT, SAVE_READ_SYSTEM_PROMPT];
  const client: ClaudeClient = {
    context: { database, now: new Date(), postingId: undefined },
    messages: {
      create({ system }) {
        prompts.push(system);
        return Promise.resolve({
          stop_reason: "end_turn",
          content: [{ type: "text", text: '{"groups":[],"covered":[]}' }],
          usage: { input_tokens: 1, output_tokens: 1 },
        });
      },
    },
  };
  await suggestSkillNames(client, []);
  database.close();
  return prompts;
}

describe("a skill's suggested names", () => {
  afterEach(() => {
    vi.doUnmock("../skill-list.ts");
    vi.resetModules();
  });

  test("go into no prompt that holds the list", async () => {
    const without = await promptsNow();
    vi.resetModules();
    vi.doMock("../skill-list.ts", async (importOriginal) => {
      const original = await importOriginal<{
        readonly SKILL_LIST: readonly Skill[];
      }>();
      return {
        ...original,
        SKILL_LIST: original.SKILL_LIST.map((skill) => ({
          ...skill,
          suggestedAs: [`another word for ${skill.name}`],
        })),
      };
    });
    const mocked = await import("../skill-list.ts");

    expect(mocked.SKILL_LIST[0].suggestedAs).toHaveLength(1);
    expect(without).toHaveLength(3);
    expect(await promptsNow()).toEqual(without);
  });
});
