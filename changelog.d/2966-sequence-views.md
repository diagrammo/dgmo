### Added

- Sequence: a `view` block names a bundle of reader actions (`collapse`, `expand`, `fold`, `pick`, `hide`, `only`, `tag`). The `view` render option (and a link's `vw`) opens on one; a chip above the diagram reads "Overview · Show all", then "Overview, changed · Reset", and says when the view is gone. `resolveSequenceView`, `sequenceStateAsWritten`, `sequenceViewChanged` and `sequenceViewCompletion` are exported from `@diagrammo/dgmo/advanced`. Typing `view` offers the verbs, and each name completes from the diagram. (#2966)

### Changed

- A folded section or block band whose messages are partly hidden counts them honestly: `Place order (4 of 7 messages)`.
