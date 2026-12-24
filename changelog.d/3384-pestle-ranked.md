### Added

- `pestle` draws `view: ranked`: a table for reports with one row per factor across all sections, sorted by score (impact × likely), highest first. Its columns are rank, score, the section's letter in the section colour, the factor with its notes, direction, when and trend. Tied scores share a rank and the next rank skips; an unscored factor comes last with no rank. A key under the table names the letters (diagrammo/diagrammo#3384).

### Removed

- `W_PESTLE_VIEW_NOT_DRAWN`: every `pestle` view now draws, so no view is left for it to warn about (diagrammo/diagrammo#3384).
