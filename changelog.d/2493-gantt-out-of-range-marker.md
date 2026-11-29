### Fixed

- gantt: a marker outside the tasks' dates, or an era that does not overlap them, is now dropped with a warning naming it. Before, it was drawn far off the canvas and PNG export crashed (diagrammo/diagrammo#2493). Validation (CLI, MCP, editor) now also reports gantt's scheduling warnings.
