import { LOWEST_NEW_SCORE } from "@job-finder/database/posting-limits";

export type ScoreBand = "green" | "gray" | "red";

const GREEN_FROM = 80;

export function scoreBand(worthApplying: number): ScoreBand {
  if (worthApplying >= GREEN_FROM) {
    return "green";
  }
  return worthApplying >= LOWEST_NEW_SCORE ? "gray" : "red";
}
