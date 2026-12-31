import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@job-finder/design-system/tokens.css";
import "@job-finder/design-system/base.scss";

export const metadata: Metadata = {
  title: "Job Finder",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>{children}</body>
    </html>
  );
}
