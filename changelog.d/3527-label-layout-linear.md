### Fixed

- Scatter, quadrant and radar label placement no longer slows down quadratically as points are added: each candidate spot is now tested only against the labels and points near it, not against every one placed so far. Placement is unchanged (diagrammo/diagrammo#3527).
