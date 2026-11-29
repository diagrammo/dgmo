### Fixed

- CLI PNG, PDF and `--outline-text` output: a label holding a symbol the bundled Inter font lacks (such as ⏻) no longer draws as a row of empty boxes. When the only font on the machine that has the symbol would redraw the whole label, the symbol is left out with a warning, as emoji already are; SVG output keeps it (diagrammo/diagrammo#2489).
