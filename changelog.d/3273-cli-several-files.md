### Added

- The `dgmo` command renders several files in one run: `dgmo a.dgmo b.dgmo`, or a quoted glob such as `dgmo 'docs/**/*.dgmo'`, which dgmo expands itself so it works the same on every shell. Each file is written beside itself, or as `<dir>/<basename>.<ext>` under `-o <dir>`. Two files that would write the same output are refused before anything renders. `--json` returns an array of `{input, output, exit, diagnostics}`; the exit code is the worst of the run (1 if any file failed, else 2 if any warned, else 0), and every file is attempted. A single file behaves as before. (diagrammo/diagrammo#3273)
- `--format svg|png|pdf` picks the output format where `-o` names no extension, and for several files.

### Changed

- An unknown option is now an error naming it, rather than being read as a file name.
