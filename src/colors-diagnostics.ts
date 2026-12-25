import type { DiagnosticSpec } from './diagnostics';

/**
 * Declarative metadata for color diagnostics emitted as inline literals in
 * src/colors.ts. Color parsing is shared by every chart type, so these are
 * GLOBAL (chartType: null). Additive only — colors.ts remains the source of
 * truth for emission; this mirrors the wording + ACTUAL runtime severity.
 *
 * Two codes, one per runtime severity, so the prefix predicts it (#3426):
 * - `E_INVALID_COLOR` (error): a hex / rgb() / hsl() literal in a colour slot
 *   (`resolveColorWithDiagnostic`). Registered here.
 * - `W_INVALID_COLOR` (warning): an unknown word, or an invalid trailing
 *   colour token (`invalidColorDiagnostic`). Registered in
 *   language-rule-diagnostics.ts, as spec §26.9's bad-colour code.
 * The MCP render gate blocks on both.
 */
export const COLOR_DIAGNOSTICS: DiagnosticSpec[] = [
  {
    // src/colors.ts resolveColorWithDiagnostic — makeDgmoError(..., 'error', INVALID_COLOR_LITERAL_CODE)
    code: 'E_INVALID_COLOR',
    severity: 'error',
    chartType: null,
    title: 'Colour literal not supported',
    message: (p) =>
      `Color "${String(
        p.color ?? p.token ?? '#e6194b'
      )}" is not supported — DGMO does not accept hex or CSS color values. Use a named palette color: <names>.`,
    hint: 'Use one of the 11 named palette colors instead of a hex, rgb() or hsl() value.',
    example: `class
Shape
  + area(): number
[Shapes] #e6194b
`,
  },
];
