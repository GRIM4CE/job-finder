"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { useActionState, useId } from "react";
import { faultOf, NameField, RefusalLine, useFocusAfterAdd } from "./add-row";
import { addTermSwap } from "./add-term-swap-action";
import styles from "./technology-rules.module.scss";

// What a row holds until an add is refused.
const NOTHING_TYPED = { term: "", equalTerm: "" };

// The add row under the list: two spellings and Add.
export function SwapForm() {
  const [state, add] = useActionState(addTermSwap, { isRefused: false });
  const refusalId = useId();
  const first = useFocusAfterAdd(state);
  const typed = state.isRefused ? state.typed : NOTHING_TYPED;
  return (
    <form action={add} className={styles.addRow}>
      <div className={styles.half}>
        <NameField
          ref={first}
          label="First spelling"
          placeholder="Term"
          name="term"
          defaultValue={typed.term}
          {...faultOf(state, "term", refusalId)}
        />
        <Text as="span" variant="small-body">
          is the same as
        </Text>
      </div>
      <div className={styles.half}>
        <NameField
          label="Second spelling"
          placeholder="Term"
          name="equalTerm"
          defaultValue={typed.equalTerm}
          {...faultOf(state, "equalTerm", refusalId)}
        />
        <Button variant="secondary" type="submit">
          Add
        </Button>
      </div>
      <RefusalLine id={refusalId} state={state} />
    </form>
  );
}
