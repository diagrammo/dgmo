### Changed

- `@diagrammo/dgmo/chart-meta` no longer carries the sequence parser. Chart-type detection asked `looksLikeSequence`, which sat in the parser, so importing `parseDgmoChartType` pulled the whole parser into an app's first load; the predicate now lives in its own module. Nothing an importer calls changes, and `looksLikeSequence` is still exported from `@diagrammo/dgmo/advanced` (diagrammo/diagrammo#2941).
