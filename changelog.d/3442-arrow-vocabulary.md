### Changed

- One arrow table for every chart type (spec §1.10.1, decision #90). `~>` keeps its meaning per type (async on sequence, infra and c4; a message flow between pools on swimlane; an arc on map), `<->` stays boxes-and-lines only and `--` map and sankey only. Class now refuses an unindented `A <-> C`, `A ~> C` or `A -- C` with `E_UNSUPPORTED_ARROW`; before, it named a class "A <" or drew nothing. ER refuses `->`, `~>` and `<->`, which it read as table names. The unreachable c4 `bidirectional` arrow types are gone: `C4ArrowType` is `'sync' | 'async'` (diagrammo/diagrammo#3442).
