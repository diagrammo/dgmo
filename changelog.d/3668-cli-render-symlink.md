### Security

- The CLI no longer writes a render through a symbolic link. `dgmo foo.dgmo`
  in a directory holding a `foo.png` symlink (a cloned repo can commit one that
  points at a file of yours) used to replace the link's target with PNG bytes;
  it now exits 1 with `refusing to write through a symlink: <path>`. The same
  holds for `-o`, `--json` and several inputs at once. A regular file at the
  destination is still overwritten, and a missing one created
  (diagrammo/diagrammo#3668).
