### Changed

- line: a faceted chart's notes no longer touch any plot. Each note is a numbered tick under its panel's x axis, joined to its date by a hairline, numbered across the chart in the series colour; the text goes to one notes list under the grid, above the chart `footnote`, replacing the per-panel keys. Every panel is the same height; the grid makes room for the list within the canvas. Lines indented under a `note` are its body, laid out like a `footnote` and drawn in full. Hovering a tick shows a dashed rule, a ring on the point and the note (CSS inside the SVG); static exports draw the same layout without hover (diagrammo/diagrammo#2491).

### Added

- `W_NOTES_TALLER_THAN_CHART`: warns when a faceted line chart's notes list is taller than the chart above it.
