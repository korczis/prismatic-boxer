/**
 * Where the values drawn in the scene stand on the screen. Values of one joint share a box, and
 * a box is put as near its joint as it can be without covering another: never two on each other,
 * at any angle and any width. A box with no room left is not shown; the table has its values.
 */

/** Space between a joint and its box, and between two boxes (px). */
export const LABEL_GAP = 8;
/** Step of the search for a free place (px). */
const STEP = 6;

/** A joint on the screen and the size of its box (px). */
export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placed {
  left: number;
  top: number;
  /** Which side of its joint it stands on: 1 right, -1 left. */
  side: 1 | -1;
}

const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));

/**
 * The place of every box in a picture of W x H, in the order given (the first choose first);
 * null for one that has no free place or is larger than the picture. `before` holds the sides of
 * the last frame: a box keeps its side while there is room, so it does not jump as the body moves.
 */
export function placeBoxes(boxes: readonly LabelBox[], W: number, H: number,
  before: ReadonlyArray<1 | -1 | undefined> = []): Array<Placed | null> {
  const taken: Array<{ left: number; top: number; w: number; h: number }> = [];
  const free = (left: number, top: number, b: LabelBox) => taken.every((o) =>
    left + b.w + LABEL_GAP <= o.left || o.left + o.w + LABEL_GAP <= left
    || top + b.h + LABEL_GAP <= o.top || o.top + o.h + LABEL_GAP <= top);
  return boxes.map((b, i) => {
    if (b.w > W || b.h > H) return null;
    const first = before[i] ?? (b.x * 2 < W ? -1 : 1);
    for (let d = 0; d <= H; d += STEP) {
      for (const side of [first, -first] as Array<1 | -1>) {
        for (const dy of d ? [-d, d] : [0]) {
          const left = clamp(side > 0 ? b.x + LABEL_GAP : b.x - LABEL_GAP - b.w, W - b.w);
          const top = clamp(b.y - b.h / 2 + dy, H - b.h);
          if (!free(left, top, b)) continue;
          taken.push({ left, top, w: b.w, h: b.h });
          return { left, top, side };
        }
      }
    }
    return null;
  });
}
