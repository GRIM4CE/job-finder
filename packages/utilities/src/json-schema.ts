/** The JSON schema of a string. */
export const TEXT = { type: "string" } as const;

/** The JSON schema of an object that lists all its fields as required and takes no other. */
export function objectOf(properties: Readonly<Record<string, unknown>>) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}
