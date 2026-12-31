import { streamChanges } from "../../../products/jobs/live-updates/change-stream";

export async function GET(request: Request): Promise<Response> {
  return streamChanges(request);
}
