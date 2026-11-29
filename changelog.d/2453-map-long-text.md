### Fixed

- **Map: long text stays on the canvas (diagrammo/diagrammo#2453).** The title
  and subtitle wrap to two lines at word breaks, then end in `…`; the legend
  and everything below the banner move down by the extra lines. POI and route
  labels are cut to 40% of the canvas width (between 120 and 320 px) and end
  in `…`, because every placement path lays them out as one line. Any cut
  text keeps the whole string in `data-full-text`.
