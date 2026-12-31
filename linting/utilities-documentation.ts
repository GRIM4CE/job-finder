import type { Rule, SourceCode } from "eslint";

type Comment = ReturnType<SourceCode["getAllComments"]>[number];
type ProgramNode = Parameters<NonNullable<Rule.RuleListener["Program"]>>[0];
type Statement = ProgramNode["body"][number];

const DIRECTIVE =
  /^\s*(eslint-(disable|enable)(-next-line|-line)?|@ts-(expect-error|ignore|nocheck))(\s|$)/;
const GUTTER = /^[\s*]+/;

function isDocumentationBlock(comment: Comment): boolean {
  return comment.type === "Block" && comment.value.startsWith("*");
}

function textLines(comment: Comment): string[] {
  return comment.value
    .split("\n")
    .map((line) => line.replace(GUTTER, "").trim())
    .filter((line) => line !== "");
}

function isOneLine(comment: Comment): boolean {
  const [first, ...rest] = textLines(comment);
  return first !== undefined && rest.length === 0 && !first.startsWith("@");
}

function isTrailing(sourceCode: SourceCode, comment: Comment): boolean {
  const before = sourceCode.getTokenBefore(comment);
  return before !== null && before.loc.end.line === comment.loc?.start.line;
}

const TYPE_DECLARATIONS = new Set([
  "TSTypeAliasDeclaration",
  "TSInterfaceDeclaration",
]);

function declarationOf(statement: Statement) {
  return (statement.type === "ExportNamedDeclaration" ||
    statement.type === "ExportDefaultDeclaration") &&
    statement.declaration
    ? statement.declaration
    : statement;
}

function isFunctionStatement(statement: Statement): boolean {
  const node = declarationOf(statement);
  return (
    node.type === "FunctionDeclaration" ||
    (node.type === "VariableDeclaration" &&
      node.declarations.some(
        (declarator) =>
          declarator.init?.type === "FunctionExpression" ||
          declarator.init?.type === "ArrowFunctionExpression",
      ))
  );
}

function canBeDocumented(statement: Statement): boolean {
  const node = declarationOf(statement);
  const type: string = node.type;
  return (
    node.type === "FunctionDeclaration" ||
    TYPE_DECLARATIONS.has(type) ||
    (node.type === "VariableDeclaration" && node.kind === "const")
  );
}

// Directly above: no blank line between the block and what it documents,
// where a directive comment may sit between them.
function isDirectlyAbove(
  sourceCode: SourceCode,
  comment: Comment,
  statement: Statement,
): boolean {
  const above = sourceCode.getCommentsBefore(statement);
  const following = above[above.indexOf(comment) + 1];
  const nextLine = following?.loc?.start.line ?? statement.loc?.start.line;
  const endLine = comment.loc?.end.line;
  return (
    nextLine !== undefined && endLine !== undefined && nextLine - endLine <= 1
  );
}

// The block that documents a statement is the last comment above it that is
// not a directive and does not trail earlier code.
function documentationOf(
  sourceCode: SourceCode,
  statement: Statement,
): Comment | undefined {
  return sourceCode
    .getCommentsBefore(statement)
    .filter(
      (comment) =>
        !DIRECTIVE.test(comment.value) && !isTrailing(sourceCode, comment),
    )
    .at(-1);
}

export const utilitiesDocumentation: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      missing:
        "A function here needs a JSDoc block directly above it: `/** What it does. */`. Write one line of text and no tags.",
      notOneLine:
        "A JSDoc block holds one line of text and no tag at the start of it. Write `/** What it does. */`, and move a longer reason into the name of the test that checks it.",
      otherComment:
        "Only a one-line JSDoc block directly above a top-level function, type or const is allowed here. Delete this comment, or turn it into that line.",
    },
  },
  create(context) {
    const { sourceCode } = context;

    function reportComment(
      comment: Comment,
      messageId: "notOneLine" | "otherComment",
    ): void {
      if (comment.loc) {
        context.report({ loc: comment.loc, messageId });
      }
    }

    function checkStatement(statement: Statement, documented: Set<Comment>) {
      const comment = documentationOf(sourceCode, statement);
      if (
        comment !== undefined &&
        isDocumentationBlock(comment) &&
        canBeDocumented(statement) &&
        isDirectlyAbove(sourceCode, comment, statement)
      ) {
        documented.add(comment);
        if (!isOneLine(comment)) {
          reportComment(comment, "notOneLine");
        }
      } else if (isFunctionStatement(statement)) {
        context.report({ node: statement, messageId: "missing" });
      }
    }

    return {
      Program(program) {
        const documented = new Set<Comment>();
        for (const statement of program.body) {
          checkStatement(statement, documented);
        }
        for (const comment of sourceCode.getAllComments()) {
          if (!documented.has(comment) && !DIRECTIVE.test(comment.value)) {
            reportComment(comment, "otherComment");
          }
        }
      },
    };
  },
};
