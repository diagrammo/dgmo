### Changed

- Comparison: a criteria group is now a band in its colour across the whole table, with a rail of the same colour down its rows, instead of a small pill, so the rows read as inside their group. Under `direction-tb` the band tops the group's columns and the rail runs along its foot. A long group name no longer widens the label column (diagrammo/diagrammo#2875).

### Added

- Comparison: a criteria group folds. `[People] purple collapsed` (or `collapsed: true`) draws the group as its band alone, with the collapse bar and the number of criteria it hides; under `direction-tb` it keeps one empty column under its band. The band is the fold toggle (`data-group-toggle`, the group's name), `foldAtLine` writes the marker back to the header line, a share link's `viewState.cs` folds a group by its header line, and `renderComparison` takes a `collapsedGroups` set for a host's runtime state (diagrammo/diagrammo#2875).
