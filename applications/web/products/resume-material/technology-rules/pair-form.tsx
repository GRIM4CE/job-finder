"use client";

import { Button } from "@job-finder/design-system/button";
import { Select } from "@job-finder/design-system/select";
import { Text } from "@job-finder/design-system/text";
import { useActionState, useId } from "react";
import { addTechnologyPair } from "./add-technology-pair-action";
import { faultOf, NameField, RefusalLine, useFocusAfterAdd } from "./add-row";
import type { TypedPair } from "./pair-fields";
import styles from "./technology-rules.module.scss";

// What a row holds until an add is refused.
const NOTHING_TYPED: TypedPair = {
  technology: "",
  countsFor: "",
  relation: "one-way",
};

const SECOND_LABELS = {
  proof: "Technology it proves",
  close: "Technology it comes close to",
} as const;

// Between the two names: the word for a proof, or how one comes close.
function Relation({
  strength,
  chosen,
}: {
  readonly strength: "proof" | "close";
  readonly chosen: string;
}) {
  if (strength === "proof") {
    return (
      <>
        <input type="hidden" name="relation" value="proof" />
        <Text as="span" variant="small-body">
          proves
        </Text>
      </>
    );
  }
  // Keyed, because a form that is reset goes back to what a select first had.
  return (
    <Select
      key={chosen}
      label="Which way"
      name="relation"
      defaultValue={chosen}
    >
      <option value="one-way">comes close to</option>
      <option value="both-ways">and, both ways</option>
    </Select>
  );
}

// The add row under a list: two names and Add.
export function PairForm({
  strength,
}: {
  readonly strength: "proof" | "close";
}) {
  const [state, add] = useActionState(addTechnologyPair, { isRefused: false });
  const refusalId = useId();
  const first = useFocusAfterAdd(state);
  const typed = state.isRefused ? state.typed : NOTHING_TYPED;
  return (
    <form action={add} className={styles.addRow}>
      <div className={styles.half}>
        <NameField
          ref={first}
          label="Technology you have"
          placeholder="Technology"
          name="technology"
          defaultValue={typed.technology}
          {...faultOf(state, "technology", refusalId)}
        />
        <Relation strength={strength} chosen={typed.relation} />
      </div>
      <div className={styles.half}>
        <NameField
          label={SECOND_LABELS[strength]}
          placeholder="Technology"
          name="countsFor"
          defaultValue={typed.countsFor}
          {...faultOf(state, "countsFor", refusalId)}
        />
        <Button variant="secondary" type="submit">
          Add
        </Button>
      </div>
      <RefusalLine id={refusalId} state={state} />
    </form>
  );
}
