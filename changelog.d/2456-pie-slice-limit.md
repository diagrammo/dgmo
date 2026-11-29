### Changed

- Pie: a pie (and its waffle) draws at most 12 slices (`MAX_PIE_SLICES`). Past that the 11 largest keep their order and the rest fold into one trailing "Other" slice, with the warning `W_PIE_TOO_MANY_SLICES`. A 200-row paste no longer draws a fan of hairline wedges. (diagrammo/diagrammo#2456)
