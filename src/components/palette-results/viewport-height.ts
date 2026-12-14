export const PALETTE_VIEWPORT_HEIGHT = Object.freeze({
  minimum: 200,
  maximum: 2000,
  initial: 600,
});

/**
 * Validate a manual viewport-height draft.
 *
 * Product limits, not experimental scene constraints.
 * Fractional CSS pixel values are allowed.
 *
 * Does not round, clamp or substitute a default for invalid input.
 */
export function validPaletteViewportHeight(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= PALETTE_VIEWPORT_HEIGHT.minimum &&
    value <= PALETTE_VIEWPORT_HEIGHT.maximum
  );
}

/**
 * null selects the automatic CSS mode.
 * A valid manual value limits the scroll viewport only.
 */
export function paletteViewportHeightCSS(value: number | null): string | null {
  if (value === null) return null;

  if (!validPaletteViewportHeight(value)) {
    throw new Error("invalid-palette-viewport-height");
  }

  return `${value}px`;
}
