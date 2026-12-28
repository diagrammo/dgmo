### Changed

- A nested `[Group]` follows one rule on every chart type (spec §1.8,
  decision #105, diagrammo/diagrammo#3468). Groups nest 4 deep
  (`MAX_GROUP_DEPTH`) on boxes-and-lines, gantt, org, sequence and sitemap; a
  fifth level warns `W_GROUP_TOO_DEEP` and its members join the group above.
  On state, pert, event-line, kanban and infra, a group inside a group warns
  `W_GROUP_NESTING_UNSUPPORTED` and its members join the outer group.

### Removed

- `E_SEQ_GROUP_DEPTH`. Sequence groups now nest 4 deep, not 2, and the fifth
  level warns `W_GROUP_TOO_DEEP`.
