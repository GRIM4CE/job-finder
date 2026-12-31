import type { NewList } from "../views/jobs-views";

export const LIST_NAMES: Readonly<Record<NewList, string>> = {
  new: "Matches",
  unverified: "Unverified",
  low: "Low scores",
};
