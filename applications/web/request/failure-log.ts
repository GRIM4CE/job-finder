import { errorMessage } from "@job-finder/utilities/error-message";

// Writes the message only: an error object would also write its stack and
// cause, which can hold request data.
export function logFailure(summary: string, error: unknown): void {
  console.error(`${summary}: ${errorMessage(error)}`);
}
