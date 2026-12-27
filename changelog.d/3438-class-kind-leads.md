### Changed

- A class's kind has one form: the leading keyword (`interface Ship`, `abstract Vessel`, `enum Rank`). The undocumented `Ship [interface]` suffix no longer sets a kind; it is dropped with `W_UNKNOWN_DIRECTIVE`, which names the leading form. (diagrammo/diagrammo#3438)
