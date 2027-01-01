import type { JobDetails } from "@job-finder/database/job-details-queries";
import type { OwnerListingRow } from "@job-finder/database/owner-listing-queries";
import { LinkForm } from "./link-form";
import { failedLinkLine } from "./link-words";
import { type FormPlace, ReplaceForm } from "./replace-form";

// What the forms show of the link given or the posting typed last.
export type GivenListing = Pick<
  OwnerListingRow,
  "url" | "read_status" | "last_error" | "description"
>;

// A row from the database has a null prototype, which a server component cannot
// pass to a client one.
export function givenListingOf(
  row: OwnerListingRow | undefined,
): GivenListing | undefined {
  return row === undefined
    ? undefined
    : {
        url: row.url,
        read_status: row.read_status,
        last_error: row.last_error,
        description: row.description,
      };
}

type ReplaceFormsProps = FormPlace & {
  readonly job: Pick<JobDetails, "id" | "title" | "company">;
  readonly listing: GivenListing | undefined;
};

// The form to type the posting in, once a link failed or after one was typed.
function TypedForm({ job, listing, ...place }: ReplaceFormsProps) {
  const status = listing?.read_status;
  return status === "missing" || status === "typed" ? (
    <ReplaceForm
      {...place}
      postingId={job.id}
      title={job.title}
      company={job.company}
      description={listing?.description ?? ""}
    />
  ) : null;
}

// The link's form, and under it the form to type the posting in when it shows.
export function ReplaceForms(props: ReplaceFormsProps) {
  const { job, listing, ...place } = props;
  const status = listing?.read_status;
  return (
    <>
      <LinkForm
        {...place}
        postingId={job.id}
        url={listing?.url ?? ""}
        isReading={status === "waiting"}
        failedLine={
          status === "missing"
            ? failedLinkLine(listing?.last_error ?? null)
            : undefined
        }
      />
      <TypedForm {...props} />
    </>
  );
}
