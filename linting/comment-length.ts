import type { Rule, SourceCode } from "eslint";

type Comment = ReturnType<SourceCode["getAllComments"]>[number];

const COMMENT_LINE_LIMIT = 3;
const DIRECTIVE =
  /^\s*(eslint-(disable|enable)(-next-line|-line)?|@ts-(expect-error|ignore|nocheck))(\s|$)/;

function lineCount({ loc }: Comment): number {
  return loc ? loc.end.line - loc.start.line + 1 : 1;
}

// A comment after code on its own line belongs to that code, so it never
// joins the comment on the lines below it.
function isTrailing(sourceCode: SourceCode, comment: Comment): boolean {
  const before = sourceCode.getTokenBefore(comment);
  return before !== null && before.loc.end.line === comment.loc?.start.line;
}

// Comments with no code between them count as one, or a blank line would
// step around the limit.
function groupComments(sourceCode: SourceCode): Comment[][] {
  const groups: Comment[][] = [];
  let tokenAfterLast: ReturnType<SourceCode["getTokenAfter"]> = null;
  for (const comment of sourceCode.getAllComments()) {
    if (DIRECTIVE.test(comment.value)) {
      continue;
    }
    const tokenAfter = sourceCode.getTokenAfter(comment);
    const last = groups.at(-1);
    if (
      last === undefined ||
      tokenAfter !== tokenAfterLast ||
      isTrailing(sourceCode, last[0])
    ) {
      groups.push([comment]);
    } else {
      last.push(comment);
    }
    tokenAfterLast = tokenAfter;
  }
  return groups;
}

export const commentLength: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      tooLong:
        "A comment of {{count}} lines; the limit is {{limit}}. Keep only what an editor would get wrong without it, and cut what the code already says.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        for (const group of groupComments(sourceCode)) {
          const count = group.reduce(
            (sum, comment) => sum + lineCount(comment),
            0,
          );
          const loc = group[0]?.loc;
          if (count > COMMENT_LINE_LIMIT && loc) {
            context.report({
              loc,
              messageId: "tooLong",
              data: {
                count: String(count),
                limit: String(COMMENT_LINE_LIMIT),
              },
            });
          }
        }
      },
    };
  },
};
