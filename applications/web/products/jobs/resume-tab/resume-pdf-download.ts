// The download of the PDF of the resume a job's Resume tab shows (record 0146).
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { findJobDetails } from "@job-finder/database/job-details-queries";
import { findResumePdf } from "@job-finder/database/resume-pdf-queries";
import { findShownResume } from "@job-finder/database/resume-queries";
import { readRecordId } from "../../../request/read-record-id";
import { requireSignedInSession } from "../../../request/signed-in-session";

const NOT_FOUND = 404;
const NOT_LETTERS_OR_DIGITS = /[^\p{L}\p{M}\p{N}]+/gu;
const NOT_PLAIN = /[^ -~]/g;

// "Sample Person" gives "Sample-Person-Resume.pdf".
function fileNameOf(name: string | undefined): string {
  return name
    ? `${name.replaceAll(NOT_LETTERS_OR_DIGITS, "-")}-Resume.pdf`
    : "Resume.pdf";
}

// A header takes plain characters alone, so another name is also given encoded.
function dispositionOf(fileName: string): string {
  const plain = fileName.replaceAll(NOT_PLAIN, "_");
  const disposition = `attachment; filename="${plain}"`;
  return plain === fileName
    ? disposition
    : `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// Undefined for an address with no resume with a PDF behind it. A dismissed
// job's page is not found, and neither is its file.
function resumeFileOf(database: Database, postingId: string) {
  const id = readRecordId(postingId);
  const job =
    id === undefined ? undefined : findJobDetails(database, id)?.savedJob;
  if (job === undefined) {
    return undefined;
  }
  const built = findShownResume(database, job.id)?.built;
  const pdf =
    built === undefined ? undefined : findResumePdf(database, built.id);
  return pdf && { pdf, name: fileNameOf(built?.content.header?.name) };
}

export async function downloadResumePdf(postingId: string): Promise<Response> {
  await requireSignedInSession();
  const file = resumeFileOf(getSharedDatabase(process.env), postingId);
  if (file === undefined) {
    return new Response("Not found.", { status: NOT_FOUND });
  }
  return new Response(new Uint8Array(file.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "no-store",
      "Content-Disposition": dispositionOf(file.name),
    },
  });
}
