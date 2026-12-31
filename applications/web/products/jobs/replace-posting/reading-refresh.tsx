"use client";

import type { OwnerListingRow } from "@job-finder/database/owner-listing-queries";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

type ReadingRefreshProps = {
  readonly readStatus: OwnerListingRow["read_status"] | undefined;
  readonly jobAddress: string;
};

// Draws nothing. A page that saw a link's read end goes to the job's page in
// place of itself.
export function ReadingRefresh({
  readStatus,
  jobAddress,
}: ReadingRefreshProps) {
  const router = useRouter();
  const wasReading = useRef(false);
  useEffect(() => {
    if (readStatus === "waiting") {
      wasReading.current = true;
    } else if (wasReading.current && readStatus === "read") {
      router.replace(jobAddress);
    }
  }, [readStatus, jobAddress, router]);
  return null;
}
