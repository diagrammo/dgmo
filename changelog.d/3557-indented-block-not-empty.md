### Fixed

- A diagram indented as a whole — a fence inside a list item, or an indented
  code block — is no longer reported as `E_EMPTY_DIAGRAM`. Header-only
  detection now measures indentation from the chart-type line's own indent,
  so the block reads as it does at column 0 (diagrammo/diagrammo#3557).
