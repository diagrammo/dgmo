// ============================================================
// QR code — the colours of the squares, and their contrast (spec §45.6)
// ============================================================

import { emit, type DgmoError } from '../diagnostics';
import { relativeLuminance } from '../palettes/color-utils';
import type { PaletteDirective, PaletteMode } from '../palettes/directive';
import type { PaletteColors } from '../palettes/types';
import { QR_DX } from './diagnostics';
import { parseQr } from './parser';

/** The lowest passing grade of ISO/IEC 15415. */
const MIN_SYMBOL_CONTRAST = 0.4;

export interface QrSquares {
  readonly dark: string;
  readonly light: string;
  /** A dark palette: the code sits on a plate of its light colour. */
  readonly plate: boolean;
}

/**
 * The palette's text colour on its background. On a dark palette the two swap:
 * many scanners cannot read a code printed light on dark.
 */
export function qrSquares(
  palette: Pick<PaletteColors, 'text' | 'bg'>
): QrSquares {
  const { text, bg } = palette;
  return relativeLuminance(text) > relativeLuminance(bg)
    ? { dark: bg, light: text, plate: true }
    : { dark: text, light: bg, plate: false };
}

/** Luminance of the light squares minus that of the dark ones, 0 to 1. */
export function symbolContrast(squares: QrSquares): number {
  return relativeLuminance(squares.light) - relativeLuminance(squares.dark);
}

/**
 * The low-contrast warning for each of `modes`, on the `text` line of the
 * palette block. Only an embedded palette can raise it: every built-in one
 * clears the threshold.
 */
export function qrContrastWarnings(
  content: string,
  directive: PaletteDirective,
  modes: readonly PaletteMode[]
): DgmoError[] {
  const { palette, textLines } = directive;
  if (!palette || parseQr(content).payload === null) return [];
  return modes.flatMap((mode) => {
    const contrast = symbolContrast(qrSquares(palette[mode]));
    return contrast < MIN_SYMBOL_CONTRAST
      ? [
          emit(QR_DX.LOW_CONTRAST, textLines?.[mode] ?? 1, {
            // A failing contrast never rounds up to the pass mark.
            percent: Math.min(Math.round(contrast * 100), 39),
          }),
        ]
      : [];
  });
}
