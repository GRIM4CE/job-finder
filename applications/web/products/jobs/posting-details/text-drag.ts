const DRAG_DISTANCE_PIXELS = 3;

type Point = { readonly x: number; readonly y: number };

type ClickEnd = {
  // The click's `detail`: 0 for a click that did not come from a mouse.
  readonly detail: number;
  readonly pressedAt: Point | undefined;
  readonly releasedAt: Point;
  readonly selectedText: string;
};

// Whether a click ended a drag that selected text, which must not open the
// card's page.
export function isTextDrag(click: ClickEnd): boolean {
  const { pressedAt, releasedAt } = click;
  if (click.detail === 0 || pressedAt === undefined) {
    return false;
  }
  const distance = Math.hypot(
    releasedAt.x - pressedAt.x,
    releasedAt.y - pressedAt.y,
  );
  return distance > DRAG_DISTANCE_PIXELS && click.selectedText !== "";
}
