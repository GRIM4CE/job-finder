import { describe, expect, test } from "vitest";
import { isOnlyAnExample, labelOf, placesOf } from "../ask-label.ts";
import type { ReaderAsk } from "../read-posting.ts";

function technology(
  name: string,
  quotes: readonly string[],
  label: ReaderAsk["label"] = "required",
): ReaderAsk {
  return { name, kind: "technology", isOther: false, label, quotes };
}

function skill(
  quotes: readonly string[],
  label: ReaderAsk["label"] = "required",
): ReaderAsk {
  return { name: "testing", kind: "duty", isOther: false, label, quotes };
}

describe("labelOf, how often a skill is named", () => {
  test("gives critical for a skill named on three different lines", () => {
    const description = [
      "Build screens in React.",
      "Test React components.",
      "Deep knowledge of React.",
    ].join("\n");

    expect(labelOf(technology("React", ["in React"]), description)).toBe(
      "critical",
    );
  });

  test("counts a line the description repeats three times once", () => {
    const line = "Build screens in React.";
    const description = [line, line, `  ${line.toUpperCase()}`].join("\n");
    const ask = technology("React", ["in React"]);

    expect(labelOf(ask, description)).toBe("required");
    expect(placesOf(ask, description).size).toBe(1);
  });

  test("counts the lines of a skill's quotes, and not the lines that name it", () => {
    const description = [
      "Write tests.",
      "Own testing.",
      "Testing matters.",
    ].join("\n");

    expect(labelOf(skill(["Write tests"]), description)).toBe("required");
    expect(
      labelOf(
        skill(["Write tests", "Own testing", "Testing matters"]),
        description,
      ),
    ).toBe("critical");
  });

  test("keeps an ask the reader called only mentioned, however often it is named", () => {
    const description = "Kafka here.\nKafka there.\nKafka everywhere.";

    expect(
      labelOf(technology("Kafka", ["Kafka here"], "mentioned"), description),
    ).toBe("mentioned");
  });

  test.each(["required", "preferred"] as const)(
    "keeps the reader's %s for a technology whose lines never name it",
    (label) => {
      const description = "Store data in Postgres or similar databases.";

      expect(
        labelOf(technology("PostgreSQL", ["Postgres"], label), description),
      ).toBe(label);
    },
  );
});

describe("labelOf, a name as a whole word", () => {
  test('does not find "Go" in "go-to-market", or in a longer word', () => {
    const description = [
      "Write services in Go.",
      "Shape the go-to-market plan.",
      "Google Cloud is where we run.",
      "Go2 is our old tool.",
    ].join("\n");

    expect([
      ...placesOf(technology("Go", ["in Go"]), description),
    ]).toHaveLength(1);
  });

  test("finds a name of more than three letters in any case, and a shorter one only as written", () => {
    const description = "We use react.\nWe love REACT.\naws and Aws\nOn AWS.";

    expect(placesOf(technology("React", []), description).size).toBe(2);
    expect(placesOf(technology("AWS", []), description).size).toBe(1);
  });

  test("finds a name that holds punctuation", () => {
    const description = "Ship C++ code.\nNode.js services.\nNodeXjs is not it.";

    expect(placesOf(technology("C++", []), description).size).toBe(1);
    expect(placesOf(technology("Node.js", []), description).size).toBe(1);
  });
});

describe("labelOf and isOnlyAnExample, tools named as examples", () => {
  test.each([
    "Message queues such as RabbitMQ.",
    "Queues like RabbitMQ",
    "A message broker (e.g., RabbitMQ).",
    "Some broker, for example RabbitMQ.",
    "Experience with tools such as Redis, RabbitMQ.",
    "RabbitMQ or similar.",
    "RabbitMQ, Redis or other brokers.",
    "RabbitMQ or equivalent.",
    "RabbitMQ or comparable.",
  ])("gives mentioned for a tool that is only an example in: %s", (line) => {
    const ask = technology("RabbitMQ", ["RabbitMQ"]);

    expect(isOnlyAnExample(ask, line)).toBe(true);
    expect(labelOf(ask, line)).toBe("mentioned");
  });

  test("gives the reader's label for a tool that is an example on one line and asked for on another", () => {
    const description =
      "Brokers such as RabbitMQ.\nRun RabbitMQ in production.";
    const ask = technology("RabbitMQ", ["such as RabbitMQ"], "preferred");

    expect(isOnlyAnExample(ask, description)).toBe(false);
    expect(labelOf(ask, description)).toBe("preferred");
  });

  test("is not an example when one naming on the line is not one", () => {
    const line = "Run RabbitMQ. Know brokers such as RabbitMQ.";

    expect(isOnlyAnExample(technology("RabbitMQ", ["RabbitMQ"]), line)).toBe(
      false,
    );
  });

  test("is never true of a skill that is not a technology", () => {
    expect(isOnlyAnExample(skill(["testing"]), "Habits such as testing.")).toBe(
      false,
    );
  });
});
