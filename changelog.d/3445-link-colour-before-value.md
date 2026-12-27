### Changed

- **Breaking:** a sankey link's colour goes before its value, as on arc: `Source -> Target red 3500`. The old order `Source -> Target 3500 red` is `E_UNRECOGNIZED_LINE`, whose fix names the new order, and the line is not read. A colour word just before the value now colours the link, not the target node; colour a node on a bare line (`Target red`) or after the source. On arc, `A -> C 8 red` is the same error instead of a target named `C 8 red`. Indented sankey child rows are unchanged. (diagrammo/diagrammo#3445)
