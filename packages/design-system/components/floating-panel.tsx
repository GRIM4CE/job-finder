import type { ComponentPropsWithRef } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./floating-panel.module.scss";

export type FloatingPanelProps = Omit<ComponentPropsWithRef<"div">, "popover">;

// A card in the browser's top layer, with no title. The screen shows it, gives
// it its top, left and height, and sets data-side, data-glide and data-closing.
export function FloatingPanel({
  className,
  ...panelProps
}: FloatingPanelProps) {
  return (
    <div
      popover="manual"
      className={joinClassNames(styles.panel, className)}
      {...panelProps}
    />
  );
}
