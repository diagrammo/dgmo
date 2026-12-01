### Fixed

- boxes-and-lines: an edge no longer runs through an expanded group's title anywhere along its path. The earlier fix moved only an edge's final vertical drop; a diagonal last segment, or a crossing earlier in the route (leaving a group upward through its own title, or entering a lower group from above), now passes beside the title too. Diagrams whose edges crossed no title lay out exactly as before. (diagrammo/diagrammo#2582)
