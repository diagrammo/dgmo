### Fixed

- Comparison: a `tag` line with a long run of whitespace no longer takes
  quadratic time to parse. The `marks` match now enters a whitespace run only
  at its start (diagrammo/diagrammo#2878).
- Tags: the check for a `Value(colour)` tag entry no longer takes quadratic
  time on an entry with a long run of whitespace (diagrammo/diagrammo#2878).
