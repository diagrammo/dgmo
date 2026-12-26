### Changed

- A `[` with no `]` on its line is one error, `E_UNCLOSED_BRACKET`, on every
  chart type (#3424). `[Outer` used to be silent on boxes-and-lines,
  event-line, pert and sitemap, an error that did not name the bracket on
  kanban, c4 and gantt, and a node or step named "[Outer" on journey-map,
  raci, sequence, state and infra. The line is read closed, so the error is
  the only diagnostic on it.
- org's `W_UNCLOSED_BRACKET` warning, block's uncoded unclosed-row warning
  and wireframe's auto-close warning are now `E_UNCLOSED_BRACKET`.
  `W_UNCLOSED_BRACKET` is retired.
