"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { TextArea } from "@job-finder/design-system/text-area";
import { TextField } from "@job-finder/design-system/text-field";
import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import {
  type ComponentPropsWithRef,
  useActionState,
  useEffect,
  useId,
  useRef,
} from "react";
import { saveReplacement } from "./save-replacement-action";
import type { ReplacementFields } from "./replacement-fields";
import styles from "./replace-page.module.scss";

const DESCRIPTION_ROWS = 12;

type ReplaceFormProps = ReplacementFields & {
  readonly postingId: number;
  // The list the job was opened from, its page and its sort.
  readonly openedFrom: JobsView | undefined;
  readonly page: number;
  readonly sort: JobsSort;
};

type Fault = Pick<
  ComponentPropsWithRef<"input">,
  "aria-invalid" | "aria-describedby"
>;

// The three fields, each marked when the line under the form is about it.
function Fields({
  typed,
  faultOf,
}: {
  readonly typed: ReplacementFields;
  readonly faultOf: (name: keyof ReplacementFields) => Fault;
}) {
  return (
    <>
      <TextField
        label="Title"
        type="text"
        name="title"
        autoComplete="off"
        defaultValue={typed.title}
        {...faultOf("title")}
      />
      <TextField
        label="Company"
        type="text"
        name="company"
        autoComplete="off"
        defaultValue={typed.company}
        {...faultOf("company")}
      />
      <TextArea
        label="Description"
        rows={DESCRIPTION_ROWS}
        name="description"
        defaultValue={typed.description}
        {...faultOf("description")}
      />
    </>
  );
}

type ListFieldsProps = Pick<ReplaceFormProps, "openedFrom" | "page" | "sort">;

// Where the job's page is returned to: its list, page and sort.
export function ListFields({ openedFrom, page, sort }: ListFieldsProps) {
  return (
    <>
      <input type="hidden" name="openedFrom" value={openedFrom ?? ""} />
      <input type="hidden" name="page" value={page} />
      <input type="hidden" name="sort" value={sort} />
    </>
  );
}

// Always there, so that a screen reader says each new line.
export function RefusalLine({
  id,
  message,
}: {
  readonly id: string;
  readonly message: string | undefined;
}) {
  return (
    <div role="status" id={id}>
      {message === undefined ? null : (
        <Text as="p" variant="error" className={styles.line}>
          {message}
        </Text>
      )}
    </div>
  );
}

// The press leaves focus on nothing, so a refusal moves it to the first field
// the line is about.
export function useFocusOnFault(state: unknown) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  return form;
}

export function ReplaceForm({
  postingId,
  openedFrom,
  page,
  sort,
  ...fields
}: ReplaceFormProps) {
  const [state, save, isSaving] = useActionState(saveReplacement, undefined);
  const lineId = useId();
  const form = useFocusOnFault(state);
  const faultOf = (name: keyof ReplacementFields): Fault => {
    const isFaulty = state?.faulty.includes(name) ?? false;
    return {
      "aria-invalid": isFaulty,
      "aria-describedby": isFaulty ? lineId : undefined,
    };
  };
  return (
    <form ref={form} action={save}>
      <div className={styles.fields}>
        <input type="hidden" name="postingId" value={postingId} />
        <ListFields openedFrom={openedFrom} page={page} sort={sort} />
        <Fields typed={state?.typed ?? fields} faultOf={faultOf} />
        <Button
          variant="primary"
          type="submit"
          disabled={isSaving}
          className={styles.save}
        >
          {isSaving ? "Saving" : "Save"}
        </Button>
      </div>
      <RefusalLine
        id={lineId}
        message={isSaving ? undefined : state?.message}
      />
    </form>
  );
}
