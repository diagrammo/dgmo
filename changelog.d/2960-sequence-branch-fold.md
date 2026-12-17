### Added

- Sequence: one branch of an `if` folds on its own. A trailing `collapsed` on an `else` or `else if` line (`else collapsed`, `else if stock out collapsed`) folds only that branch: the frame stays and the branch becomes a strip inside it, labelled `else (2 messages)`, with the per-lifeline marks and the collapse bar of a folded block. An open branch's label is a fold toggle with the same hover control as the block's (`data-block-toggle`, `data-fold-key`). `foldAtLine` writes and removes the flag on those lines (#2960).
- Sequence: the `if` arm, which has no label line, folds with the negative of its block's line in `collapsedBlocks` and `cb`; the block's top toggle names it in `data-if-arm-key`, for Alt-click. When every branch that holds a message is folded, the block draws as the one whole-block band (`data-fold-arm-keys` lists the branch keys a host clears to open it) (#2960).
- Share links: `cb` carries branches too: a whole block by its line, an `else` / `else if` branch by the line of its label, the `if` arm by the negative of its block's line (#2960).
- Step-through: a folded branch is a step of its own and opens on the next (#2960).

### Changed

- Sequence: `else if` and `else <label>` read a quoted label without its quotes (`else if "stock collapsed"`), as an `if` line does (#2960).
