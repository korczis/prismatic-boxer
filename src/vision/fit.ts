/** How a picture that covers a box (CSS object-fit: cover) is scaled past the box's edges. */
export interface Fit {
  x: number;
  y: number;
}

export const FULL: Fit = { x: 1, y: 1 };

/**
 * The scale from a frame's normalised coordinates to the box the cropped picture covers. A 16:9
 * camera in a 4:3 box loses its sides, so a wrist near the picture's edge lies further out in
 * the box than in the frame; without this the overlay drew wrists away from the hands.
 */
export function coverFit(videoW: number, videoH: number, boxW: number, boxH: number): Fit {
  if (!(videoW > 0 && videoH > 0 && boxW > 0 && boxH > 0)) return FULL;
  const ratio = videoW / videoH / (boxW / boxH);
  return ratio > 1 ? { x: ratio, y: 1 } : { x: 1, y: 1 / ratio };
}

/** The same scale for a picture shown whole inside the box (object-fit: contain): nothing of it
 *  is cropped, the box keeps empty bars. */
export function containFit(videoW: number, videoH: number, boxW: number, boxH: number): Fit {
  if (!(videoW > 0 && videoH > 0 && boxW > 0 && boxH > 0)) return FULL;
  const ratio = videoW / videoH / (boxW / boxH);
  return ratio > 1 ? { x: 1, y: 1 / ratio } : { x: ratio, y: 1 };
}

/** A normalised coordinate placed in the box: scaled around the centre. */
export const place = (v: number, scale: number): number => 0.5 + (v - 0.5) * scale;
