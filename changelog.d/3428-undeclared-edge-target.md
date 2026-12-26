### Changed

- An arrow to a name that is never declared follows one rule (diagrammo/diagrammo#3428). Free-form graph types (flowchart, state, boxes-and-lines, class, er, infra, sequence, sankey, arc, map) still create the node. Curated types (sitemap, cycle, c4, gantt, timeline, pert, swimlane bare tasks, ownership) now raise one error, `E_UNDECLARED_TARGET`, with a did-you-mean. On c4, gantt and timeline this was a warning before.

### Removed

- `E_SWIMLANE_UNKNOWN_NODE` and `E_OWNERSHIP_UNKNOWN_ENTITY`; both now report `E_UNDECLARED_TARGET`.
