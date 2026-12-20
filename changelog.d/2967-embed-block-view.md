### Added

- `renderDgmoBlock` (`@diagrammo/dgmo/block`) takes `view`: a sequence diagram
  is drawn in its `view` block of that name, as an export draws it, with no
  view chip. A name the diagram does not carry, or a chart with no views, draws
  the diagram as written and warns through `onWarn`. This is what lets
  remark-dgmo's fence token `view=Overview` reach the picture (#2967).
