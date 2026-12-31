import { downloadResumePdf } from "../../../../../products/jobs/resume-tab/resume-pdf-download";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ postingId: string }> },
): Promise<Response> {
  const { postingId } = await params;
  return downloadResumePdf(postingId);
}
