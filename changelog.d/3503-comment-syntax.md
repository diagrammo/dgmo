### Changed

- Comments are one syntax on every chart type: `//` at the start of a line (spec §1.2, decision #128). Bracket and clock no longer skip a `#` line, which is now content (an unrecognized `#` line's error names `//`). Clock, family, swimlane, map and header options no longer cut a trailing `//` note; it stays in the line, and a new warning, `W_INLINE_COMMENT`, names it. Swimlane no longer cuts a URL at its `//`. PERT is unchanged: it still reads `#` and `//` lines, and a trailing `#`.
