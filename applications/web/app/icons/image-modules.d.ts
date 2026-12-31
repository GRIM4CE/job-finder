// Next.js writes the types for image imports only when it builds or runs
// `typegen`, and lint runs before that.
declare module "*.png" {
  import type { StaticImageData } from "next/image";

  const image: StaticImageData;
  export = image;
}

declare module "*.svg" {
  import type { StaticImageData } from "next/image";

  const image: StaticImageData;
  export = image;
}
