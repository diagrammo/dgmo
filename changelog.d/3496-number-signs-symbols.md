### Changed

- **One number token on every chart type** (decision #122). A value may start
  with `+`, `-` or `−` (U+2212, the true minus) everywhere: sankey, boxplot,
  histogram, slope, quadrant and the heat keys used to reject one sign or the
  other. A value written with `%`, a currency sign or a `k`/`M`/`B` suffix is
  now reported with its fix (`format percent`, `format currency USD`,
  `format compact`) on every chart. Goal read `actual 12%` as 12 and
  `actual 1.5k` as 1.5; both are now errors. Scatter no longer drops such a
  row in silence, heatmap no longer welds it into the label, sankey no longer
  makes it a node and arc no longer makes it part of the target name.
