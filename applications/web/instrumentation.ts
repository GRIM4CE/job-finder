import { validateSiteOriginSettings } from "@job-finder/sign-in/site-origin";
import { validateOwnerLoginSettings } from "@job-finder/sign-in/owner-login";
import { validateDatabaseSettings } from "@job-finder/database/database-settings";
import { validateGmailSettings } from "@job-finder/gmail-client/gmail-settings";
import { readDailyCapDollars } from "@job-finder/anthropic-client/anthropic-settings";
import { errorMessage } from "@job-finder/utilities/error-message";

// Next.js logs an error thrown here and keeps listening, so the process is
// ended by hand: a server with bad settings or failed migrations must not
// start.
export async function register(): Promise<void> {
  try {
    validateOwnerLoginSettings(process.env);
    validateDatabaseSettings(process.env);
    validateSiteOriginSettings(process.env);
    validateGmailSettings(process.env);
    readDailyCapDollars(process.env);
    if (process.env.NEXT_RUNTIME === "nodejs") {
      const { prepareDatabase } = await import("./prepare-database.ts");
      prepareDatabase();
    }
  } catch (error) {
    console.error(`Job Finder cannot start. ${errorMessage(error)}`);
    if (process.env.NEXT_RUNTIME === "nodejs") {
      process.exit(1);
    }
    throw error;
  }
}
