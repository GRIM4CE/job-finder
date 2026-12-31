"use client";

import { Button } from "@job-finder/design-system/button";
import { ButtonFaces } from "@job-finder/design-system/button-faces";
import {
  COPIED_TEXT,
  COPY_FAILED_TEXT,
  CopyAnnouncement,
  useCopyResult,
} from "@job-finder/design-system/clipboard-result";
import { writeToClipboard } from "@job-finder/utilities/clipboard";

// Its words for each result of a press, none of them among them.
const FACES = [
  { kind: undefined, words: "Copy" },
  { kind: "copied", words: COPIED_TEXT },
  { kind: "failed", words: COPY_FAILED_TEXT },
] as const;

const FACE_WORDS = FACES.map(({ words }) => words);

export function ClipboardTextButton({ text }: { readonly text: string }) {
  const [result, show] = useCopyResult();
  const shown = FACES.find(({ kind }) => kind === result?.kind) ?? FACES[0];
  return (
    <>
      <Button
        variant={result?.kind === "failed" ? "failed" : "secondary"}
        onClick={() => void show(writeToClipboard(text))}
      >
        <ButtonFaces faces={FACE_WORDS} shown={shown.words} />
      </Button>
      <CopyAnnouncement result={result} />
    </>
  );
}
