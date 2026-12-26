### Changed

- A misspelt or unknown option in the header (`no-legnd`) now gives one warning, `W_UNKNOWN_DIRECTIVE`, on every chart type, and the line is ignored. It names the nearest option, says when the word belongs to another chart type, and says when a known option was written with a colon. Before, some types said nothing, some reported an "Unexpected line" with no code, some refused to draw, and some drew the typo as a node (diagrammo/diagrammo#3419).
