### Added

- A timeline can place events event after event with gantt's dependency arrow: an undated root `Kickoff 1w` and indented `-> Build 4w` lines, scheduled by gantt's own scheduler. With no dated start the axis reads `Week N` / `Month N` / `Quarter N`; a dated first event anchors the chain to real dates. A trailing duration on an undated line is a length only in a chart that has an arrow line. Eras and markers can name the events (diagrammo/diagrammo#3278).
