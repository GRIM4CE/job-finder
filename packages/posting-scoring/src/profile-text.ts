import type { ProfilePicks } from "@job-finder/database/profile-picks";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { isFilled } from "@job-finder/utilities/text-checks";
import { picksText } from "./picks-text.ts";
import { profileFactsText } from "./profile-facts-text.ts";

// What the owner picked, then what their resume says. It is written for each
// score and never stored.
export function profileTextOf(picks: ProfilePicks, bank: ResumeBank): string {
  return [picksText(picks), profileFactsText(bank)]
    .filter(isFilled)
    .join("\n\n");
}
