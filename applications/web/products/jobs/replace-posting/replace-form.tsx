"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { TextArea } from "@job-finder/design-system/text-area";
import { TextField } from "@job-finder/design-system/text-field";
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

// Where a form is sent from: a pop-up, which stays on its screen, or a page,
// which returns to the job opened from this list and page.
export type FormPlace =
  | { readonly isInPlace: true }
  | {
      readonly isInPlace?: false;
      readonly openedFrom: JobsView | undefined;
      readonly page: number;
    };

type ReplaceFormProps = ReplacementFields &
  FormPlace & {
    readonly postingId: number;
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

// Tells the action where to go: nowhere, or the job's page with its list.
export function PlaceFields(place: FormPlace) {
  return place.isInPlace === true ? (
    <input type="hidden" name="inPlace" value="true" />
  ) : (
    <>
      <input type="hidden" name="openedFrom" value={place.openedFrom ?? ""} />
      <input type="hidden" name="page" value={place.page} />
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

export function ReplaceForm(props: ReplaceFormProps) {
  const { postingId, title, company, description } = props;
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
        <PlaceFields {...props} />
        <Fields
          typed={state?.typed ?? { title, company, description }}
          faultOf={faultOf}
        />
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
