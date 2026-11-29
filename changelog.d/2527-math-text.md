### Added

- `$…$` math in any text on any chart type — labels, notes, descriptions, titles — draws as plain Unicode: `$O(10^4)$` → O(10⁴), `$x_2 \times y$` → x₂ × y, Greek letters, relations and arrows. Dollar amounts stay money. A span with no plain-text form (`\frac`, a `q` superscript) is drawn as typed with warning `W_MATH_UNSUPPORTED`. New export `rewriteMathText` for hosts that call the per-type renderers (diagrammo/diagrammo#2527).
