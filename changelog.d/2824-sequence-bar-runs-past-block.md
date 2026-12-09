### Fixed

- Sequence: an activation bar that starts inside an `if` block now runs on past the block when its participant sends a later call while the bar is still open, and the callers waiting on it run on with it. Before, the bar stopped at the block's edge and the later call left from a bare lifeline. A bar whose participant sends nothing later still stops inside its block (diagrammo/diagrammo#2824).
