### Changed

- A name declared twice follows one rule (diagrammo/diagrammo#3429). Free-form graph types (flowchart, state, boxes-and-lines, class, er, infra, sequence) merge the repeat into the first node; boxes-and-lines no longer warns "Duplicate node" or draws a second box. Curated types (sitemap, cycle, c4, gantt, timeline, pert, swimlane, ownership) raise one error, `E_DUPLICATE_NAME`, naming the first line. On sitemap, cycle, gantt and timeline a repeat was silent before. Pert errors on any second estimate, not only a different one.

### Removed

- `E_SWIMLANE_DUPLICATE_NODE` and `E_OWNERSHIP_DUPLICATE_ENTITY`; both now report `E_DUPLICATE_NAME`. The `# allow-merge` annotation, which was documented but never read.
