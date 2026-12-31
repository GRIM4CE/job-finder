import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";

export type Retry = {
  readonly action: (formData: FormData) => Promise<void>;
  // The hidden field that says what to try again. Left out where there is
  // only one thing to try.
  readonly name?: string;
  readonly value?: number;
};

// A card's line in place of what is not there, with Retry after the sentence
// where it can be asked for again. A form cannot sit inside a paragraph, so
// the form wraps the line.
export function RetryLine({
  text,
  isBad,
  retry,
  className,
}: {
  readonly text: string;
  readonly isBad: boolean;
  // Undefined for a line with no Retry.
  readonly retry: Retry | undefined;
  // For the card's layout only.
  readonly className: string;
}) {
  const variant = isBad ? "hint-bad" : "hint";
  if (retry === undefined) {
    return (
      <Text as="p" variant={variant} className={className}>
        {text}
      </Text>
    );
  }
  return (
    <form action={retry.action}>
      {retry.name === undefined ? null : (
        <input type="hidden" name={retry.name} value={retry.value} />
      )}
      <Text as="p" variant={variant} className={className}>
        {`${text} `}
        <Button variant="small-text" type="submit">
          Retry
        </Button>
      </Text>
    </form>
  );
}
