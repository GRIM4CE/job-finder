import NextLink from "next/link";
import type { ComponentPropsWithRef } from "react";

type RouteLinkProps = Omit<ComponentPropsWithRef<"a">, "href"> & {
  readonly href: string;
  // False keeps the page where it is, instead of scrolling to its top.
  readonly shouldScroll?: boolean;
  // Called when a press moves this tab there, not when it opens another.
  readonly onNavigate?: () => void;
};

export function RouteLink({ shouldScroll, ...routeLinkProps }: RouteLinkProps) {
  return <NextLink scroll={shouldScroll} {...routeLinkProps} />;
}
