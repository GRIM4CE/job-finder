import type { MetadataRoute } from "next";
import icon192 from "./icons/icon-192.png";
import icon512 from "./icons/icon-512.png";
import iconMaskable512 from "./icons/icon-maskable-512.png";

// Values from record 0023. The manifest cannot read the CSS tokens.
const PAGE_COLOR = "#fdfaf6";
const CONTROL_COLOR = "#20262b";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Job Finder",
    short_name: "Job Finder",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: PAGE_COLOR,
    theme_color: CONTROL_COLOR,
    icons: [
      { src: icon192.src, sizes: "192x192", type: "image/png" },
      { src: icon512.src, sizes: "512x512", type: "image/png" },
      {
        src: iconMaskable512.src,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
