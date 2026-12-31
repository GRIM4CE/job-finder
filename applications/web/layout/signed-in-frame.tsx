import type { ReactNode } from "react";
import { PageHeader } from "./header/page-header";
import { Sidebar } from "./sidebar/sidebar";
import { SkipLink } from "./skip-link";
import styles from "./signed-in-frame.module.scss";

type SignedInFrameProps = {
  readonly children: ReactNode;
  // The route passes these, because the layout never imports a product.
  readonly sectionLinks: ReactNode;
  readonly pageName: string;
  readonly headerLine?: ReactNode;
  readonly sidebarLine?: ReactNode;
};

// Each route renders this itself, because a layout is not rendered again when
// the owner moves between pages.
export function SignedInFrame({
  children,
  sectionLinks,
  pageName,
  headerLine,
  sidebarLine,
}: SignedInFrameProps) {
  return (
    <div className={styles.frame}>
      <SkipLink />
      <Sidebar sectionLinks={sectionLinks} line={sidebarLine} />
      <div className={styles.content}>
        <PageHeader
          pageName={pageName}
          sectionLinks={sectionLinks}
          line={headerLine}
        />
        {children}
      </div>
    </div>
  );
}
