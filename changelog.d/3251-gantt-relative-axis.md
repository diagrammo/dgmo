### Changed

- A gantt with no `start-date` now labels its axis `Week N` / `Month N` / `Quarter N` (unit chosen from the span) instead of fake year-2000 dates. Weekend shading is off; `now-marker`, dated `holiday`, dated `marker` and dated `era` warn and are dropped; sprints anchor to the chart start, not today (diagrammo/diagrammo#3251).
