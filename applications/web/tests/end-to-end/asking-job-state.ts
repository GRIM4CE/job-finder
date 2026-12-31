// A read job whose posting asks for skills, for the tests of Improve your resume.
import { withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { sentenceOf } from "./rated-bank-state.ts";
import { seedReadJob } from "./read-job-state.ts";

type AskingJob = {
  readonly company: string;
  readonly title?: string;
  // A line of the posting before the sentences that ask.
  readonly words?: string;
  readonly technologies?: readonly string[];
  readonly duties?: readonly {
    readonly name: string;
    readonly isOther?: boolean;
  }[];
  readonly isSaved?: boolean;
};

// Each technology and duty is asked for in a sentence of its own, stored as the
// worker would leave it. It returns the posting's id.
export function seedAskingJob({
  company,
  title = `Engineer at ${company}`,
  words,
  technologies = [],
  duties = [],
  isSaved = true,
}: AskingJob): number {
  const asked = [
    ...technologies.map((name) => ({ name, kind: "technology" as const })),
    ...duties.map((duty) => ({ ...duty, kind: "duty" as const })),
  ];
  const sentences = asked.map(({ name }) => `- ${sentenceOf(name, company)}`);
  const { id } = seedReadJob({
    key: company,
    title,
    company,
    description: [...(words === undefined ? [] : [words]), ...sentences].join(
      "\n",
    ),
    isSaved,
  });
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: asked.map((ask) => ({
        ...ask,
        label: "required",
        quotes: [sentenceOf(ask.name, company)],
      })),
    });
  });
  return id;
}
