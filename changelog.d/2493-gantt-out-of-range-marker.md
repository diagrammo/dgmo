### Fixed

- gantt: a marker more than the chart's own length outside the tasks' dates, or an era that does not come within that distance of them, is now dropped with a warning naming it. Before, it was drawn far off the canvas and PNG export crashed (diagrammo/diagrammo#2493). Nearer markers and eras are drawn as before. Validation (CLI, MCP, editor) now also reports gantt's scheduling warnings.
