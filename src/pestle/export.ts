// ============================================================
// pestle/export.ts — this chart's export handler. d3.ts dispatches to it
// through DIAGRAM_EXPORT_HANDLERS.
// ============================================================

import { finalizeSvgExport, resolveExportPalette } from '../utils/d3-helpers';
import type { ExportContext } from '../utils/export-context';

export async function exportPestle(ctx: ExportContext): Promise<string> {
  const { content, theme, palette, exportMode } = ctx;
  const { parsePestle } = await import('./parser');
  const { renderPestle } = await import('./renderer');

  const effectivePalette = await resolveExportPalette(theme, palette);
  const parsed = parsePestle(content, effectivePalette);
  if (parsed.error) return '';

  // The renderer sizes itself from its content, so no width or height is passed.
  const container = document.createElement('div');
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  document.body.appendChild(container);

  renderPestle(container, parsed, effectivePalette, ctx.isDark, {
    exportMode,
  });
  return finalizeSvgExport(container, theme, effectivePalette);
}
