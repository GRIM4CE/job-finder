export type Environment = Readonly<Record<string, string | undefined>>;

/** Reads an environment variable trimmed, or an empty string when it is unset. */
export function readVariable(environment: Environment, name: string): string {
  return (environment[name] ?? "").trim();
}

export type ClientChoice = "real" | "fake";

/** Reads whether a client is real or fake, real when unset, and throws on any other value. */
export function readClientChoice(
  environment: Environment,
  name: string,
): ClientChoice {
  const choice = readVariable(environment, name);
  if (choice === "" || choice === "real") {
    return "real";
  }
  if (choice === "fake") {
    return "fake";
  }
  throw new Error(
    `${name} must be real or fake, or left unset. It is "${choice}".`,
  );
}
