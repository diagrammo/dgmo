### Fixed

- Mindmap: a node's trailing colour word (`Beta red`) now draws the node in
  that colour. It parsed but was never drawn. It wins over the active `tag`
  group's colour (diagrammo/diagrammo#2579).

### Added

- Mindmap: the preview legend shows the colours that no `tag` entry names
  as unnamed entries, drawn faint as on the whiteboard. With a `tag` group
  active they appear after its values. With no `tag` block they appear under
  `Meaning`, but only when two or more colours are in use, which is the
  whiteboard's rule (diagrammo/diagrammo#2579).
