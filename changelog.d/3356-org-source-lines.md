### Fixed

- Org chart: a file with no `import` is no longer rebuilt before rendering, so every node's source line (`data-line-number`, click-to-source) matches the line it is written on. Before, the rebuild inserted blank lines after the header and after each tag block, and every node below them reported a line 1 or 2 too high. A tag block placed after the chart's people now reports "Tag groups must appear before org content", as the spec requires, instead of being moved silently.
