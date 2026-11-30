### Fixed

- Empty-body hints for `bar`, `funnel`, `scatter`, `heatmap`, `function`, `sankey`, `histogram`, `wordcloud`, `arc` and `quadrant` quote the current syntax (`Item A 3 4`, `columns Jan, Feb`), and a test parses each one.
- The CLI exits 1 whenever it writes an error card (a `cycle` with no nodes, a `bar` with an empty `mirror`), not only for an empty diagram.
- The CLI no longer adds "nothing reported why" after warnings that already say why.
