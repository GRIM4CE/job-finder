// What the add rows of Technology pairs and Term swaps have in common.

const LONGEST_NAME = 60;

// The line under the row, and the fields it is about.
export type Refusal<Field extends string> = {
  readonly refusal: string;
  readonly faulty: readonly Field[];
};

// A refused add hands back what was typed, for the row to keep.
export type AddState<Typed, Field extends string> =
  | { readonly isRefused: false }
  | ({ readonly isRefused: true; readonly typed: Typed } & Refusal<Field>);

// The fields that are empty or hold too long a name.
export function unusableFieldsOf<Field extends string>(
  names: Readonly<Record<Field, string>>,
  fields: readonly Field[],
): Field[] {
  return fields.filter(
    (field) => names[field] === "" || names[field].length > LONGEST_NAME,
  );
}
