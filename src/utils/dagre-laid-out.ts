import dagre from '@dagrejs/dagre';
import type {
  EdgeLabel,
  Graph,
  GraphLabel,
  NodeLabel,
  Point,
} from '@dagrejs/dagre';

/** A dagre graph as the layouts build it: nodes have a size, not yet a place (a group node has neither). */
export type DagreInput = Graph<GraphLabel, Partial<NodeLabel>, EdgeLabel>;

/** The same graph after `dagre.layout()`, which sets every node's x and y. */
export type DagreLaidOut = Graph<GraphLabel, NodeLabel & Point, EdgeLabel>;

/** Runs `dagre.layout()` on `g`, which sets every node's x and y in place. */
export function layoutInPlace(
  g: DagreInput,
  config?: Parameters<typeof dagre.layout>[1]
): asserts g is DagreLaidOut {
  dagre.layout(g, config);
}
