import type { DgmoError } from '../diagnostics';
import type { ChartFrame } from '../utils/chart-frame-parse';
import type { FillMode } from '../utils/parsing';
import type { CountUnits, Field, RecurRule, RoundMode } from './resolve';

// ============================================================
// Countdown chart — Parsed Types
// ============================================================
//
// The only *dynamic* dgmo chart: "N days until X", recomputed against the
// viewer's clock on every load and ticking every second on live surfaces.
// Distinct from `goal` (static) — see docs/spikes/countdown-live-rendering-spike.md.
//
// A block has EITHER a one-shot `target` OR a recurring `every` rule, never
// both. Recurring blocks resolve to the NEXT matching instant and roll forward
// automatically (birthdays, anniversaries, standing meetings — never go stale).
//
// The renderer bakes a `<text data-dgmo-countdown*>` marker (the no-JS floor)
// plus a footer resolution line and an "as of" stamp; the page-level ticker
// (src/countdown/ticker.ts) overwrites them live. NEVER a `<script>` in the
// SVG — every sanitizer strips it.

export interface ParsedCountdown {
  readonly type: 'countdown';
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly title: string | null;
  readonly titleLineNumber: number | null;

  // ── Target (one-shot) ──
  /**
   * Canonical one-shot target string emitted verbatim into `data-dgmo-countdown`.
   * A bare `YYYY-MM-DD` stays a date (ticker resolves it to viewer-local
   * midnight); a datetime keeps its authored form; `now` resolves to a fixed
   * render-time instant. Null for recurring blocks.
   */
  readonly target: string | null;
  /**
   * The one-shot target resolved to absolute epoch ms (bare date → local
   * midnight; `now` → the render-time instant). Null for recurring blocks or an
   * unparseable target. For one-shot blocks this equals `resolvedMs`.
   */
  readonly targetMs: number | null;

  // ── Recurrence (recurring) ──
  /** The recurrence rule, or null for one-shot blocks. */
  readonly rule: RecurRule | null;

  /**
   * The resolved next instant (epoch ms). For one-shot == the target; for
   * recurring == `resolveNext(rule, renderTime)`. Null when unresolvable.
   */
  readonly resolvedMs: number | null;
  /** Whether the resolved instant carries a meaningful time-of-day (drives footer). */
  readonly hasTime: boolean;

  // ── Ordinal / since ──
  /**
   * The recurrence anchor — the origin instant every calendar field is derived
   * from (epoch ms), or null for a one-shot `target` block. Also the ordinal's
   * zero point: the anchor occurrence is the 0th (decision #56).
   */
  readonly sinceMs: number | null;
  /**
   * Eyebrow template: `Nth` → ordinal word, `N` → the number. Null → NO eyebrow.
   * The ordinal is opt-in, because `since` is now mandatory on every recurring
   * block and numbering a standing meeting nobody asked to number is noise.
   */
  readonly sinceLabel: string | null;

  /**
   * IANA zone (`America/New_York`) the authored wall-clock times resolve in, so
   * a bare date / offset-free datetime / recurring `at` pins to an absolute
   * instant instead of drifting with the viewer's OS clock (spec §36 tz slot).
   * Null → viewer-local (v1 default). An explicit ISO offset always wins.
   */
  readonly tz: string | null;

  // ── Display ──
  readonly units: CountUnits;
  readonly round: RoundMode;
  readonly fields: readonly Field[];
  readonly lang: string;
  /** Text shown on the occurrence day (recurring only). */
  readonly onDay: string | null;
  /** Explicit text shown once a one-shot target passes; null → count UP ("N ago"). */
  readonly expired: string | null;

  /**
   * Free-text note under the ancillary line — inline (`note buy flowers`) or a
   * `note` header + indented body lines. Simple markdown (**bold** / *italic* /
   * `code` / links / `- ` bullets), like `goal`'s caption.
   */
  readonly note: string | null;

  /**
   * Suppress the "you-are-here → event" calendar band. The band is **default-on**
   * for every date-bearing countdown (the renderer auto-picks the tier from the
   * span to the target — §36.6); `no-visual` collapses the chart to the header.
   */
  readonly noVisual: boolean;

  /** §1.9 `no-title` — the title is not drawn; `title` is kept for hover and aria. */
  readonly noTitle: boolean;

  /**
   * Draw the compact one-row shape (§36.6): title and date, the hero, and a mini
   * calendar on the right — about 80px against the full chart's ~180px. With
   * `no-visual` it is the title and hero alone.
   */
  readonly compact: boolean;

  /**
   * Resolved trailing-token / `color:` hex, if any. Sets the gradient's HOT
   * endpoint (the target color); defaults to red when unset.
   */
  readonly color?: string;

  /**
   * §1.9 fill family (`fill-solid` / `fill-outline`; absent ⇒ the legacy
   * saturated chips). Restyles the calendar-band chips only — the final-day
   * ring gauges are meters and stay saturated in every mode (§36.6).
   */
  readonly fillMode?: FillMode;
  readonly diagnostics: readonly DgmoError[];
  readonly error: string | null;
}
