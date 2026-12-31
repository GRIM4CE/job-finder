import type { Database } from "@job-finder/database/database-connection";
import {
  countJobsByView,
  type JobsView,
} from "@job-finder/database/saved-job-queries";
import type { ReactNode } from "react";
import { MailCheckLine } from "../../../../products/gmail-connection/mail-status/mail-check-line";
import {
  sectionOfView,
  viewName,
} from "../../../../products/jobs/views/jobs-views";
import { SectionLinks } from "../../../../products/jobs/views/section-links";
import { SignedInFrame } from "../../../../layout/signed-in-frame";

// The frame of a job's pages, with the section the job is in shown as open.
export function JobFrame({
  database,
  view,
  children,
}: {
  readonly database: Database;
  readonly view: JobsView;
  readonly children: ReactNode;
}) {
  return (
    <SignedInFrame
      headerLine={<MailCheckLine />}
      sidebarLine={<MailCheckLine />}
      pageName={viewName(sectionOfView(view))}
      sectionLinks={
        <SectionLinks
          counts={countJobsByView(database, new Date())}
          currentSection={sectionOfView(view)}
        />
      }
    >
      {children}
    </SignedInFrame>
  );
}
