// ============================================================
// QR code — parsed form (spec §45)
// ============================================================

import type { DgmoError } from '../diagnostics';
import type { ChartFrame } from '../utils/chart-frame-parse';
import type { FillMode } from '../utils/parsing';

export type QrKind =
  'link' | 'wifi' | 'contact' | 'event' | 'place' | 'payload';

/** One `field: value` line under the kind. */
export interface QrField {
  readonly value: string;
  readonly lineNumber: number;
}

/** The option words (§45.5). `palette` and `aspect` are lifted by `render()`. */
export interface QrOptions {
  readonly direction: 'tb' | 'lr';
  /** Absent: the tinted title band. */
  readonly fillMode?: FillMode;
  readonly noDetails: boolean;
  readonly noTitle: boolean;
  /** Absent: a place opens the phone's own map app (`geo:`). */
  readonly maps?: 'google' | 'apple';
  readonly mecard: boolean;
}

export interface ParsedQr {
  readonly type: 'qr';
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  /** `subtitle`, `footnote`, `align` … */
  readonly frame?: ChartFrame;
  readonly kind: QrKind | null;
  readonly kindLineNumber: number | null;
  /** The text of a `link` or `payload`, as written. */
  readonly text: string | null;
  /** The kind's fields as written, by name; an empty one is left out. */
  readonly fields: Readonly<Record<string, QrField>>;
  readonly options: QrOptions;
  /** Exactly what the code holds, or null when no code can be drawn. */
  readonly payload: string | null;
  readonly diagnostics: readonly DgmoError[];
  /** Why there is no code, or null. */
  readonly error: string | null;
}
