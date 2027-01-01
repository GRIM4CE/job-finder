import type { CompanyBoardClient } from "../company-board-client.ts";

// Two files, made at the tests' present moment.
const MANIFEST = {
  last_updated: "2026-12-10T12:00:00.000Z",
  chunks: ["a", "b"],
};

// A collection that gives the files' bytes, and reads no job from a board.
export function clientOf(
  readChunk: CompanyBoardClient["readChunk"],
  manifest: unknown = MANIFEST,
): CompanyBoardClient {
  return {
    readManifest: () => Promise.resolve(manifest),
    readChunk,
    readJob: () => Promise.reject(new Error("No job is read here.")),
  };
}

export async function* whole(bytes: Uint8Array) {
  yield await Promise.resolve(bytes);
}
