### Changed

- One table says what an edge carries (spec §1.10.2). Any other `key:` after an edge's target is the new warning `W_EDGE_METADATA`, which names what that chart type's edges take. The edge is drawn to its real target and the key is dropped. Before, the key made a phantom node (state, boxes-and-lines), an undeclared-target error (sitemap, ownership, pert, c4), a node-shape message (flowchart), an uncoded error (er, sequence) or nothing (c4 `color:`, sequence `color:`) (diagrammo/diagrammo#3444).
