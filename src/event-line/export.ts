// ============================================================
// event-line/export.ts — this chart's export handler, moved out of d3.ts (#1362).
// d3.ts dispatches to it through DIAGRAM_EXPORT_HANDLERS.
// ============================================================

import {
  createExportContainer,
  finalizeSvgExport,
  resolveExportPalette,
} from '../utils/d3-helpers';
import { ctxTagOverride, type ExportContext } from '../utils/export-context';

export async function exportEventLine(ctx: ExportContext): Promise<string> {
  const { content, theme, palette } = ctx;
  const { parseEventLine } = await import('./parser');
  const { renderEventLineForExport } = await import('./renderer');

  const effectivePalette = await resolveExportPalette(theme, palette);
  const parsed = parseEventLine(content, effectivePalette);
  if (parsed.error || parsed.events.length === 0) return '';

  // An export draws what the reader sees (#2963): `htv`, as sequence reads it.
  // A hand-edited link can carry anything: only lists of strings count.
  const htv = ctx.viewState?.htv;
  const hidden = htv
    ? new Map(
        Object.entries(htv).map(
          ([k, v]) =>
            [
              k,
              new Set(
                Array.isArray(v)
                  ? v.filter((x): x is string => typeof x === 'string')
                  : []
              ),
            ] as const
        )
      )
    : undefined;

  const container = createExportContainer(ctx.width, ctx.height);
  renderEventLineForExport(
    container,
    parsed,
    effectivePalette,
    ctx.isDark,
    { width: ctx.width, height: ctx.height },
    ctxTagOverride(ctx),
    new Date(),
    hidden
  );
  return finalizeSvgExport(container, theme, effectivePalette);
}
