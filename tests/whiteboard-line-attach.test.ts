import { describe, expect, it } from 'vitest';

import {
  clipWhiteboardConnector,
  whiteboardNearestOnSegment,
  whiteboardSegmentNormal,
  whiteboardSegmentPoint,
} from '../src/whiteboard/geometry';
import { parseWhiteboard } from '../src/whiteboard/parser';
import {
  whiteboardConnectorLabelBox,
  whiteboardConnectorLabelPoints,
  whiteboardHopStops,
  whiteboardLineAttachments,
} from '../src/whiteboard/renderer';
import type { WhiteboardElement } from '../src/whiteboard/types';

// #2688: an arrow or line end dropped on another connector, or on its label,
// attaches to it — and the label it points at stays where it was.

function board(src: string): WhiteboardElement[] {
  return parseWhiteboard(src).elements as WhiteboardElement[];
}

/** A labelled horizontal line from (0,200) to (400,200), plus `extra`. */
function withLine(extra: string): WhiteboardElement[] {
  return board(`whiteboard T
line Toolchain Updates from: 0 200, to: 400 200
${extra}`);
}

describe('whiteboard segment helpers', () => {
  it('finds the nearest point on a straight segment', () => {
    const s = { x1: 0, y1: 0, x2: 100, y2: 0 };
    const n = whiteboardNearestOnSegment(s, { x: 25, y: 7 });
    expect(n.t).toBeCloseTo(0.25, 6);
    expect(n.d).toBeCloseTo(7, 6);
  });

  it('finds the nearest point on a curve', () => {
    const s = { x1: 0, y1: 0, x2: 100, y2: 0, cx: 50, cy: 50 };
    const apex = whiteboardSegmentPoint(s, 0.5);
    const n = whiteboardNearestOnSegment(s, { x: apex.x, y: apex.y + 3 });
    expect(n.t).toBeCloseTo(0.5, 3);
    expect(n.d).toBeCloseTo(3, 3);
  });

  it('gives the normal to the right of travel, y down', () => {
    const nrm = whiteboardSegmentNormal({ x1: 0, y1: 0, x2: 10, y2: 0 }, 0.5);
    expect(nrm.x).toBeCloseTo(0, 9);
    expect(nrm.y).toBeCloseTo(1, 9);
  });
});

describe('whiteboardLineAttachments', () => {
  it('attaches an end that sits on another line', () => {
    const els = withLine('arrow from: 100 50, to: 100 200');
    expect(whiteboardLineAttachments(els[1]!, els)).toEqual({
      from: -1,
      to: 0,
    });
  });

  it('attaches an end inside another line’s label box', () => {
    const els = withLine('arrow from: 200 40, to: 200 160');
    const box = whiteboardConnectorLabelBox(els[0]!, els)!;
    expect(box).not.toBeNull();
    // Point the arrow just inside the label box's top edge.
    const arrow = {
      ...els[1]!,
      y2: Math.ceil(box.y0) + 1,
    } as WhiteboardElement;
    const next = [els[0]!, arrow];
    expect(whiteboardLineAttachments(arrow, next).to).toBe(0);
  });

  it('leaves an end short of the line free', () => {
    const els = withLine('arrow from: 100 50, to: 100 180');
    expect(whiteboardLineAttachments(els[1]!, els)).toEqual({
      from: -1,
      to: -1,
    });
  });

  it('lets a shape own an end that lies in it', () => {
    const els = withLine(
      'rectangle Box at: 60 180, size: 80 40\narrow from: 100 50, to: 100 200'
    );
    expect(whiteboardLineAttachments(els[2]!, els).to).toBe(-1);
  });

  it('joins nothing when both ends lie on the same line', () => {
    const els = withLine('line from: 50 200, to: 150 200');
    expect(whiteboardLineAttachments(els[1]!, els)).toEqual({
      from: -1,
      to: -1,
    });
  });
});

describe('a label an arrow points at stays put', () => {
  it('keeps the label at the midpoint when an arrow ends in it', () => {
    const alone = withLine('');
    const at = whiteboardConnectorLabelPoints(alone).get(alone[0]!)!;
    const box = whiteboardConnectorLabelBox(alone[0]!, alone)!;
    const els = withLine(
      `arrow from: ${Math.round(at.x)} 40, to: ${Math.round(at.x)} ${Math.ceil(box.y0) + 1}`
    );
    const moved = whiteboardConnectorLabelPoints(els).get(els[0]!)!;
    expect(moved).toEqual(at);
    expect(whiteboardLineAttachments(els[1]!, els).to).toBe(0);
  });

  it('still steps a label off an arrow that crosses it', () => {
    const alone = withLine('');
    const at = whiteboardConnectorLabelPoints(alone).get(alone[0]!)!;
    const els = withLine(
      `arrow from: ${Math.round(at.x)} 40, to: ${Math.round(at.x)} 360`
    );
    const moved = whiteboardConnectorLabelPoints(els).get(els[0]!)!;
    expect(moved).not.toEqual(at);
  });
});

describe('a stroke ending on another does not make it hop', () => {
  it('drops the hop at a junction but keeps one at a crossing', () => {
    const line = { x1: 0, y1: 200, x2: 400, y2: 200 };
    const ends = { x1: 100, y1: 50, x2: 100, y2: 200 };
    const crosses = { x1: 300, y1: 50, x2: 300, y2: 350 };
    expect(whiteboardHopStops(line, [ends])).toEqual([]);
    expect(whiteboardHopStops(line, [crosses])).toHaveLength(1);
  });
});

describe('the drawn stroke an end attaches to', () => {
  it('is the bent one, so an end on a curve attaches', () => {
    const line = board(`whiteboard T
line from: 0 200, to: 400 200, bend: 60`);
    const s = clipWhiteboardConnector(line[0] as never, line);
    const p = whiteboardSegmentPoint(s, 0.3);
    const els = board(`whiteboard T
line from: 0 200, to: 400 200, bend: 60
arrow from: ${Math.round(p.x)} 20, to: ${Math.round(p.x)} ${Math.round(p.y)}`);
    expect(whiteboardLineAttachments(els[1]!, els).to).toBe(0);
  });
});
