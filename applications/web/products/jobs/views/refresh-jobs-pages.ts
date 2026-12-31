import { revalidatePath } from "next/cache";

// The counts in the view links and in Settings come from the same rows.
export function refreshJobsPages(): void {
  revalidatePath("/");
  revalidatePath("/settings");
  revalidatePath("/jobs/[postingId]", "page");
}
