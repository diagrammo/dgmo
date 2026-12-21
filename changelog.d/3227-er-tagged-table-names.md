### Fixed

- ER: the completion symbol reader (`extractSymbols`) now cuts a tag value off a
  table line (`orders st: Live`) and skips `tag` / `active-tag` lines, so the
  editor no longer warns that every tagged table is undefined. A misspelt
  table name still warns (diagrammo/diagrammo#3227).
