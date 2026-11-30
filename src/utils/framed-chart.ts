// Shared setup for a single-canvas chart that carries a frame (dot,
// waterfall). Its own module so neither chart-frame nor d3-helpers imports
// the other: that edge merged chunks and grew the bundle (#2539).

import type * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import type { ChartFrame } from './chart-frame-parse';
import { reserveChartFrame, type ChartFrameReserve } from './chart-frame';
import { initD3Chart, renderChartTitle } from './d3-helpers';
import type { D3ExportDimensions } from './d3-types';

type Svg = d3Selection.Selection<SVGSVGElement, unknown, null, undefined>;

/**
 * The root svg, the frame's bands reserved out of the canvas so
 * the chart comes back at exactly the size asked for (as `bar` does, §1.15),
 * the root attributes, and the title. `height` is the body height after the
 * reserve; `canvasHeight` is what `applyChartFrame` needs at the end.
 */
export function initFramedChart(
  container: HTMLDivElement,
  palette: PaletteColors,
  exportDims: D3ExportDimensions | undefined,
  frame: ChartFrame | undefined,
  title: string | null | undefined,
  titleLineNumber: number | undefined,
  onClickItem?: (lineNumber: number) => void
): {
  svg: Svg;
  width: number;
  height: number;
  canvasHeight: number;
  reserve: ChartFrameReserve | undefined;
  titleExtra: number;
} | null {
  const init = initD3Chart(container, palette, exportDims);
  if (!init) return null;
  const { svg, width, height: canvasHeight } = init;
  const reserve = reserveChartFrame(frame, width);
  const height = canvasHeight - (reserve ? reserve.top + reserve.bottom : 0);
  svg
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .attr('font-family', FONT_FAMILY)
    .attr('preserveAspectRatio', 'xMidYMin meet');
  const titleExtra = renderChartTitle(
    svg,
    title,
    titleLineNumber,
    width,
    palette.text,
    onClickItem,
    2
  );
  return { svg, width, height, canvasHeight, reserve, titleExtra };
}
