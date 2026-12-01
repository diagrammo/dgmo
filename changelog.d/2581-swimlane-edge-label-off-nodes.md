### Fixed

- Swimlane: an edge label whose box lands on a task box, gateway or gateway caption now slides along its own edge to the nearest clear spot, instead of being drawn across the box. Only if no spot along the edge is clear is it cut with `…` to the width that clears, keeping the full text as its tooltip. Labels that never touched a box do not move (diagrammo/diagrammo#2581).
