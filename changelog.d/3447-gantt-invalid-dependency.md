### Changed

- **Breaking:** a gantt or timeline arrow's slot holds a lag (`-3w->`) or a lead (`--2w->`) and nothing else. Other text, such as `-SS+2d->` or `-blocks->`, is the error `E_INVALID_DEPENDENCY` and the line is not read; before, gantt dropped it in silence. Gantt's undocumented free-text arrow label is removed. PERT's "Invalid edge label" error now carries the same code. (diagrammo/diagrammo#3447)
