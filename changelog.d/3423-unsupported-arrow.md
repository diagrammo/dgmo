### Changed

- An arrow a chart type does not draw is one error, `E_UNSUPPORTED_ARROW`, on
  every chart type with edges (#3423). `A => B`, `A <-> B` off boxes-and-lines,
  `A ~> B` off the async types, and on graph types a left arrow (`B <- A`) or
  `A -- B`, used to be read as a node name, an uncoded error, or nothing. The
  message names the arrows the type reads. The line is read as `->`, so the
  error is the only diagnostic on it.
- The sequence and c4 bidirectional and left-arrow errors, and sankey's
  wrong-arrow `E_UNRECOGNIZED_LINE`, are now `E_UNSUPPORTED_ARROW`.
