### Security

- Every chart type's own parser (the per-type `parse…` functions in
  `@diagrammo/dgmo/advanced`) now normalizes U+2028, U+2029 and lone carriage
  returns itself, as `parseDgmo()` and `render()` already did. Called directly,
  16 of them grew superlinearly, arc close to quadratically, on a long line
  holding one of these characters: arc, bracket, C4, clock, flowchart,
  function, funnel, gantt, heatmap, journey map, kanban, PERT, RACI, scatter,
  sequence and timeline.
