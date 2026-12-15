### Added

- `foldAtLine` folds and unfolds a sequence `if`, `loop` or `parallel` block from its own line, writing the bare trailing `collapsed` the block line reads. A host that calls it for a `data-block-toggle` no longer needs its own writer. A `parallel` with no label returns null, because `parallel collapsed` names the block "collapsed" (#3022).
