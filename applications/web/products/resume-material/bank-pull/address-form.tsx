"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { TextField } from "@job-finder/design-system/text-field";
import { useActionState, useId } from "react";
import { saveAddress } from "./save-address-action";
import styles from "./bank-pull-section.module.scss";

function Refusal({ id }: { readonly id: string }) {
  return (
    <Text as="p" variant="error" id={id} role="alert" className={styles.line}>
      Enter an address that starts with https://.
    </Text>
  );
}

export function AddressForm({
  savedAddress,
}: {
  readonly savedAddress: string;
}) {
  const [state, save] = useActionState(saveAddress, { isRefused: false });
  const refusalId = useId();
  return (
    <form action={save} className={styles.form}>
      <div className={styles.addressRow}>
        <TextField
          label="Resume file address"
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          name="address"
          className={styles.address}
          defaultValue={state.isRefused ? state.typed : savedAddress}
          aria-invalid={state.isRefused}
          aria-describedby={state.isRefused ? refusalId : undefined}
        />
        <Button variant="secondary" type="submit" className={styles.save}>
          Save
        </Button>
      </div>
      {state.isRefused ? <Refusal id={refusalId} /> : undefined}
    </form>
  );
}
