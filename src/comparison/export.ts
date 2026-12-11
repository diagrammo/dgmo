// ============================================================
// comparison/export.ts — this chart's export handler (#2819). d3.ts
// dispatches to it through DIAGRAM_EXPORT_HANDLERS.
// ============================================================

import { finalizeSvgExport, resolveExportPalette } from '../utils/d3-helpers';
import { ctxTagOverride, type ExportContext } from '../utils/export-context';
import { resolveActiveTagGroup } from '../utils/tag-groups';

export async function exportComparison(ctx: ExportContext): Promise<string> {
  const { content, theme, palette, exportMode, viewState } = ctx;
  const { parseComparison } = await import('./parser');
  const { renderComparison } = await import('./renderer');
  const { collapsedComparisonGroupsFromSource } = await import('./collapse');

  const effectivePalette = await resolveExportPalette(theme, palette);
  const parsed = parseComparison(content, effectivePalette);
  if (parsed.error) return '';

  // The renderer sizes itself from its content, so no width or height is passed.
  const container = document.createElement('div');
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  document.body.appendChild(container);

  renderComparison(container, parsed, effectivePalette, ctx.isDark, {
    activeTagGroup: resolveActiveTagGroup(
      parsed.tagGroups,
      parsed.settings['active-tag'],
      ctxTagOverride(ctx)
    ),
    exportMode,
    // Fold from the source `collapsed` markers ∪ any runtime group header
    // lines (share link `viewState.cs`) (#2875).
    collapsedGroups: collapsedComparisonGroupsFromSource(parsed, viewState?.cs),
  });
  return finalizeSvgExport(container, theme, effectivePalette);
}
