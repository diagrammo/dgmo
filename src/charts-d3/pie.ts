// ============================================================
// Hand-built pie / doughnut renderer — SPIKE.
// ECharts-style: 25% tint fill + full-strength border, external leader-line
// labels ("Name — value (pct%)"), doughnut center total.
// ============================================================

import { pie as d3pie, arc as d3arc } from 'd3-shape';
import type { ParsedChart } from '../chart';
import type { PaletteColors } from '../palettes';
import { getSegmentColors, shapeFill } from '../palettes/color-utils';
import { FONT_FAMILY } from '../fonts';
import { type Svg, chartFormatter, tagDatum } from './shared';
import { setLabelText } from '../utils/label-lines';
import { splitLabelBreaks } from '../utils/text-measure';
import { tabularText } from '../utils/tabular-figures';
import { renderWaffle } from './waffle';
import {
  EMPHASIS_DIM_OPACITY,
  EMPHASIS_DIM_TEXT_OPACITY,
  resolveEmphasis,
  storyPaint,
} from '../utils/emphasis';

const LABEL_FONT = 14;

export function renderPie(
  svg: Svg,
  chart: ParsedChart,
  width: number,
  height: number,
  palette: PaletteColors,
  isDark: boolean,
  textColor: string,
  topInset: number
): void {
  // `pie` + bare `waffle` draws the same rows as a 10×10 grid (#1983).
  if (chart.waffle) {
    renderWaffle(svg, chart, width, height, palette, isDark, topInset);
    return;
  }
  const data = chart.data.filter((d) => d.value > 0);
  if (data.length === 0) return;
  // The author's `format` / `unit` / `locale` (#1831); under `format compact`
  // every value prints in one unit (#2036).
  const fmt = chartFormatter(
    chart,
    data.map((d) => d.value)
  );
  // A hole turns the pie into a ring — `pie` + a `hole` directive. (#23)
  const holeRatio = chart.hole;
  const hasHole = holeRatio !== undefined;
  const fillMode = chart.fillMode;
  const total = data.reduce((a, d) => a + d.value, 0);

  const cx = width / 2;
  const top = topInset + 8;
  const availH = height - top;

  // Precompute the external label strings up front so the radius can reserve
  // horizontal room for the ACTUAL longest one. The elbow gutter alone (~1.2r)
  // doesn't account for the rendered TEXT width, so a long label like
  // "Cooks & Surgeons — 5 (5%)" overruns the canvas edge.
  const labels = data.map((d) => {
    const pct = Math.round((d.value / total) * 100);
    const nm = chart.noName ? '' : d.label;
    const tail = [
      chart.noValue ? '' : fmt(d.value),
      chart.noPercent ? '' : `(${pct}%)`,
    ]
      .filter(Boolean)
      .join(' ');
    return [nm, tail].filter(Boolean).join(' — ');
  });
  const maxLabelLen = labels.reduce(
    (m, s) => Math.max(m, ...splitLabelBreaks(s).map((x) => x.length)),
    0
  );

  // Radius scales with the available box rather than reserving a FIXED pixel
  // gutter — a fixed gutter (e.g. width/2 - 220) collapses the pie to nothing on
  // a narrow canvas while the labels keep their pixel size and pile up. The
  // horizontal extent of the whole figure is, as a multiple of the radius:
  //   1 (arc) + 0.245 (elbow out+run) + 0.023 (text pad) + text width.
  // Text width per side ≈ maxLabelLen · font · 0.55, and font = 0.078·r, so it
  // is itself ∝ r — the extent is linear in r and solves directly. Reserving it
  // both sides keeps even the longest label inside the canvas.
  const MARGIN = 6;
  const halfW = width / 2 - MARGIN;
  const rH = availH / 2 - availH * 0.06;
  // Labels are decluttered onto a fixed column (radius·1.245) rather than sitting
  // at each slice's own angle, so EVERY label — not just equatorial ones — now
  // consumes the full horizontal extent. Reserve for that worst case.
  const labelExtent = 1.27 + 0.06 * maxLabelLen;
  const rLabeled = Math.min(rH, halfW / labelExtent);
  // Below this the leader-line labels can't separate legibly around the arc (or
  // there are none) — drop them and let the pie fill the box instead.
  const showLabels = maxLabelLen > 0 && rLabeled >= 45;
  const rPlain = Math.min(rH, halfW * 0.94);
  const radius = Math.max(8, showLabels ? rLabeled : rPlain);

  // Everything label-related scales off the radius (180 = the export-size
  // reference radius that the previous fixed constants were tuned for).
  const labelScale = radius / 180;
  const font = Math.max(7, LABEL_FONT * labelScale);
  const elbowOut = radius * 0.09; // radial stub off the arc
  const elbowRun = radius * 0.155; // horizontal run to the text

  const segColors = getSegmentColors(palette, data.length);
  const strokeFor = (i: number, override?: string) =>
    override ?? segColors[i % segColors.length]!;

  const arcs = d3pie<{ value: number }>()
    .sort(null)
    .value((d) => d.value)(data.map((d) => ({ value: d.value })));

  const arcGen = d3arc<(typeof arcs)[number]>()
    .innerRadius(hasHole ? radius * holeRatio : 0)
    .outerRadius(radius);

  // Top-aligned on the body band, not centred in the canvas (#1838). A label
  // led off a slice near 12 o'clock stands above the arc; drop the pie until
  // that label's ink is on the band too (#2111). Text ink rises 0.7 em over
  // the label's anchor (its baseline is 0.3 em under it).
  const LABEL_INK_UP = 0.7;
  const labelLift = showLabels
    ? Math.max(
        0,
        ...arcs.map((a, i) =>
          labels[i]
            ? -Math.sin((a.startAngle + a.endAngle) / 2 - Math.PI / 2) *
                (radius + elbowOut) +
              font * LABEL_INK_UP
            : 0
        )
      )
    : 0;
  const cy = top + Math.max(radius, labelLift);
  const g = svg.append('g').attr('transform', `translate(${cx},${cy})`);

  // Collected label placements — deferred so we can run a vertical
  // declutter pass per side before drawing (small slices bunched near a pole
  // have near-identical y and would otherwise pile up horizontally).
  type LabelInfo = {
    rightSide: boolean;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    idealY: number;
    y: number;
    label: string;
    stroke: string;
    dim: boolean;
    tag: Record<string, unknown>;
  };
  const labelInfos: LabelInfo[] = [];

  // §1.11 emphasis (#1829): `highlight` names slices. Every other slice, its
  // leader line and its label recede.
  const emphasis = resolveEmphasis(
    chart.emphasis,
    data.map((d) => d.label)
  );
  const { dimmed } = emphasis;
  // Story view (#2046): the subject slice solid, the rest one grey ground.
  const story = storyPaint(emphasis, palette, isDark);

  arcs.forEach((a, i) => {
    const own = strokeFor(i, data[i]!.color);
    const recede = dimmed.has(data[i]!.label);
    const stroke = !story.active
      ? own
      : recede
        ? story.groundStroke
        : story.subject(own);
    const fill = !story.active
      ? shapeFill(palette, own, isDark, { mode: fillMode })
      : recede
        ? story.groundFill
        : stroke;
    const pct = Math.round((data[i]!.value / total) * 100);
    const slice = g
      .append('path')
      .attr('d', arcGen(a) ?? '')
      .attr('fill', fill)
      .attr('stroke', stroke)
      .attr('stroke-width', 1.5);
    // Story view bakes the grey into the paint; only `dim` uses opacity.
    const dim = recede && !story.active;
    if (dim) slice.attr('opacity', EMPHASIS_DIM_OPACITY);
    tagDatum(slice, {
      line: data[i]!.lineNumber,
      key: data[i]!.label,
      name: data[i]!.label,
      value: `${fmt(data[i]!.value)} (${pct}%)`,
      color: own,
    });

    if (!showLabels) return;
    const label = labels[i]!;
    if (!label) return;
    const mid = (a.startAngle + a.endAngle) / 2 - Math.PI / 2;
    const rightSide = Math.cos(mid) >= 0;
    labelInfos.push({
      rightSide,
      x0: Math.cos(mid) * radius,
      y0: Math.sin(mid) * radius,
      // Radial stub end — meets the arc at 90° to the circle edge.
      x1: Math.cos(mid) * (radius + elbowOut),
      y1: Math.sin(mid) * (radius + elbowOut),
      idealY: Math.sin(mid) * (radius + elbowOut),
      y: 0,
      label,
      stroke,
      dim,
      // Tag the leader-line + label with the same emph-key as the wedge so
      // hover (baked-CSS :has() and the app's JS dim) emphasizes all three
      // together; colour the label text to match its segment.
      tag: {
        line: data[i]!.lineNumber,
        key: data[i]!.label,
        name: data[i]!.label,
        value: `${fmt(data[i]!.value)} (${pct}%)`,
        color: own,
      },
    });
  });

  // Label avoidance. Each leader is a straight RADIAL line off the arc that
  // ends where a flat horizontal to the text begins — the label's only bend.
  // Crowded labels are separated by riding the radial ray OUTWARD (longer
  // stubs), so top labels fan up and bottom labels fan down; they stagger at
  // their own heights rather than sharing a column.
  if (showLabels && labelInfos.length > 0) {
    const labelX = radius + elbowOut + elbowRun;
    const bound = availH / 2 - font * 0.5;
    // A side with more labels than its height holds at the normal gap gets a
    // smaller font, so the labels shrink rather than stack. The font is shared
    // by both sides so the figure reads as one piece.
    const perSide = Math.max(
      ...[true, false].map(
        (s) => labelInfos.filter((l) => l.rightSide === s).length
      )
    );
    const fitFont =
      perSide > 1 ? (2 * bound) / ((perSide - 1) * 1.18 + 0.01) : font;
    const labelFont = Math.min(font, fitFont);
    const minGap = labelFont * 1.18;
    for (const side of [true, false]) {
      const group = labelInfos
        .filter((l) => l.rightSide === side)
        .sort((a, b) => a.idealY - b.idealY); // top to bottom
      if (group.length === 0) continue;

      // One top-to-bottom pass per side, inside [-bound, bound]. The forward
      // pass pushes each label down off the one above it. The backward pass
      // pulls the column up where the bottom overran the bound. Clamping each
      // half separately (the old way) stacked every overrun label on the same
      // row at the bound (#1941).
      group.forEach((l, i) => {
        const floor =
          i === 0
            ? Math.max(-bound, top - cy + labelFont * LABEL_INK_UP)
            : group[i - 1]!.y + minGap;
        l.y = Math.max(l.idealY, floor);
      });
      for (let i = group.length - 1; i >= 0; i--) {
        const ceil = i === group.length - 1 ? bound : group[i + 1]!.y - minGap;
        group[i]!.y = Math.min(group[i]!.y, ceil);
      }

      const sx = side ? 1 : -1;
      const tx = sx * labelX;
      for (const l of group) {
        // Bend point rides the radial ray (collinear with the centre) at the
        // label's height — keeps the stub perfectly radial. That only works
        // when the label moved AWAY from the equator and the ray reaches the
        // label's height before the text column. Otherwise keep the fixed
        // radial stub and run a straight segment from its tip to the label.
        const rayX = Math.abs(l.y0) < 0.001 ? NaN : (l.y * l.x0) / l.y0;
        const onRay =
          Number.isFinite(rayX) &&
          Math.sign(l.y) === Math.sign(l.y0) &&
          Math.abs(l.y) >= Math.abs(l.y1) &&
          Math.abs(rayX) <= labelX - elbowRun * 0.25;
        const points = onRay
          ? `${l.x0},${l.y0} ${rayX},${l.y} ${tx},${l.y}`
          : `${l.x0},${l.y0} ${l.x1},${l.y1} ${tx},${l.y}`;
        tagDatum(
          g
            .append('polyline')
            .attr('points', points)
            .attr('fill', 'none')
            .attr('stroke', l.stroke)
            .attr('stroke-width', 1)
            .attr('opacity', l.dim ? EMPHASIS_DIM_OPACITY : null),
          l.tag
        );
        tagDatum(
          g
            .append('text')
            .attr('x', tx + sx * labelFont * 0.3)
            .attr('y', l.y + labelFont * 0.3)
            .attr('text-anchor', side ? 'start' : 'end')
            .attr('fill', l.stroke)
            .attr('font-size', labelFont)
            .attr('font-family', FONT_FAMILY)
            .attr('opacity', l.dim ? EMPHASIS_DIM_TEXT_OPACITY : null)
            .call(setLabelText, l.label),
          l.tag
        );
      }
    }
  }

  // Center total — shown by default whenever there is a hole, unless suppressed
  // with `no-center-total`. (#23)
  if (hasHole && !chart.noCenterTotal) {
    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('y', Math.max(4, 8 * labelScale))
      .attr('fill', textColor)
      .attr('font-size', Math.max(11, 26 * labelScale))
      .attr('font-weight', 'bold')
      .attr('font-family', FONT_FAMILY)
      .call(
        tabularText(fmt(total), Math.max(11, 26 * labelScale), { bold: true })
      );
  }
}
