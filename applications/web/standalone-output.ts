import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const WEB_FOLDER = realpathSync(import.meta.dirname);
const REPOSITORY_ROOT = path.join(WEB_FOLDER, "..", "..");
const NEXT_PACKAGE_FOLDER = realpathSync(
  path.dirname(createRequire(import.meta.url).resolve("next/package.json")),
);

function commonParentFolder(first: string, second: string): string {
  const firstParts = first.split(path.sep);
  const secondParts = second.split(path.sep);
  const firstDifference = firstParts.findIndex(
    (part, position) => part !== secondParts[position],
  );
  const sharedParts =
    firstDifference === -1 ? firstParts : firstParts.slice(0, firstDifference);
  return sharedParts.join(path.sep) || path.parse(first).root;
}

// pnpm's global virtual store (record 0021) keeps installed packages outside
// the repository, and Next.js traces nothing outside its root, so the root must
// hold both.
export const TRACING_ROOT = commonParentFolder(
  REPOSITORY_ROOT,
  NEXT_PACKAGE_FOLDER,
);

// Next.js writes the standalone server under the path from the tracing root to
// this package.
export const STANDALONE_SERVER_FOLDER = path.join(
  WEB_FOLDER,
  ".next",
  "standalone",
  path.relative(TRACING_ROOT, WEB_FOLDER),
);

export const STANDALONE_STATIC_FOLDER = path.join(
  STANDALONE_SERVER_FOLDER,
  ".next",
  "static",
);
