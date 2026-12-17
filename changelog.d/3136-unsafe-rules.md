### Changed

- Internal: the lint rules `no-unsafe-assignment` and `no-unsafe-member-access`
  are now errors for `src/`. The diagnostics files stay exempt for good, and a
  shrink-only list holds the files not yet typed. The C4, boxes-and-lines,
  flowchart/state and class layouts read dagre positions through typed graphs;
  rendered output is unchanged (diagrammo/diagrammo#3136).
