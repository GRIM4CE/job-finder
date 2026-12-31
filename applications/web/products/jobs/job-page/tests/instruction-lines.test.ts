import type { Instruction } from "@job-finder/database/deep-read-queries";
import { describe, expect, test } from "vitest";
import { instructionLinesOf } from "../instruction-lines.ts";

const applyByEmail: Instruction = {
  kind: "how_to_apply",
  quote: "Email your resume to us.",
};
const applyWithCode: Instruction = {
  kind: "how_to_apply",
  quote: "Put the code in the subject.",
};
const payDeposit: Instruction = {
  kind: "suspicious",
  quote: "Send a deposit first.",
};

function linesOf(...instructions: readonly Instruction[]) {
  return instructionLinesOf(JSON.stringify(instructions));
}

describe("instructionLinesOf", () => {
  test("puts every how-to-apply line before the suspicious ones, each in the saved order", () => {
    const sendId: Instruction = { kind: "suspicious", quote: "Send your ID." };

    expect(linesOf(payDeposit, applyWithCode, sendId, applyByEmail)).toEqual([
      applyWithCode,
      applyByEmail,
      payDeposit,
      sendId,
    ]);
  });

  test("keeps a repeated text once, where it first stands", () => {
    expect(
      linesOf(applyByEmail, applyWithCode, applyByEmail, payDeposit),
    ).toEqual([applyByEmail, applyWithCode, payDeposit]);
    expect(linesOf(payDeposit, payDeposit)).toEqual([payDeposit]);
  });

  test("keeps a text saved as both kinds once, among the suspicious lines", () => {
    const applyAsSuspicious: Instruction = {
      kind: "suspicious",
      quote: applyByEmail.quote,
    };

    expect(linesOf(applyByEmail, applyWithCode, applyAsSuspicious)).toEqual([
      applyWithCode,
      applyAsSuspicious,
    ]);
  });

  test("gives no lines for no read, a read that is not done and a read with no instructions", () => {
    expect(instructionLinesOf(undefined)).toEqual([]);
    expect(instructionLinesOf(null)).toEqual([]);
    expect(linesOf()).toEqual([]);
  });
});
