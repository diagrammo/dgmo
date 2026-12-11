### Changed

- `dgmo put --folder <path>` help now says that folders missing from the path are created. Diagrammo Cloud creates them now (diagrammo/diagrammo#2920). A path deeper than the folder-depth limit, or one needing more folders than the space has left, is refused and creates none of them. The error names the limit.
