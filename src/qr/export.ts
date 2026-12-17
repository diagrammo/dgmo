// ============================================================
// qr/export.ts — this chart's export handler (#3056). d3.ts dispatches to it
// through DIAGRAM_EXPORT_HANDLERS.
// ============================================================

import {
  createExportContainer,
  finalizeSvgExport,
  resolveExportPalette,
} from '../utils/d3-helpers';
import type { ExportContext } from '../utils/export-context';

export async function exportQr(ctx: ExportContext): Promise<string> {
  const { content, theme, palette } = ctx;
  const { parseQr } = await import('./parser');
  const { encodeQr } = await import('./matrix');
  const { renderQr } = await import('./renderer');

  const parsed = parseQr(content);
  // No payload, no card: a card around nothing would look like a code.
  if (parsed.payload === null) return '';

  const matrix = await encodeQr(parsed.payload);
  const effectivePalette = await resolveExportPalette(theme, palette);
  const container = createExportContainer(ctx.width, ctx.height);
  // The card sizes itself, so only a size the caller asked for is passed.
  renderQr(container, parsed, matrix, effectivePalette, {
    ...(ctx.requestedWidth !== undefined && { width: ctx.requestedWidth }),
    ...(ctx.requestedHeight !== undefined && { height: ctx.requestedHeight }),
  });
  return finalizeSvgExport(container, theme, effectivePalette);
}
