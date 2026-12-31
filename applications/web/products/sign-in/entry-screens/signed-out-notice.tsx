"use client";

import { Text } from "@job-finder/design-system/text";
import { useEffect } from "react";
import styles from "./entry-column.module.scss";

// The parameter is removed from the address, so reloading shows no notice.
export function SignedOutNotice() {
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  return (
    <Text as="p" variant="notice" className={styles.notice} role="status">
      You signed out. Your session on this device is gone.
    </Text>
  );
}
