import {
  type ClientChoice,
  type Environment,
  readClientChoice,
  readVariable,
} from "@job-finder/utilities/environment";

export type TypeSafeSettings = {
  readonly typesafeClient: ClientChoice;
  readonly apiKey: string;
};

export function validateTypeSafeSettings(
  environment: Environment,
): TypeSafeSettings {
  const typesafeClient = readClientChoice(environment, "TYPESAFE_CLIENT");
  const apiKey = readVariable(environment, "TYPESAFE_API_KEY");
  if (typesafeClient === "real" && apiKey === "") {
    throw new Error(
      "TYPESAFE_API_KEY is not set. Set it to the TypeSafe API key, or set TYPESAFE_CLIENT to fake.",
    );
  }
  return { typesafeClient, apiKey };
}
