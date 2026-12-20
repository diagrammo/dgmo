### Fixed

- Five inputs that drew a wrong diagram with no diagnostic now report one, with its line (diagrammo/diagrammo#3210):
  - `radar` with fewer than 3 axes raises `E_RADAR_TOO_FEW_AXES` instead of an empty SVG.
  - `funnel` warns `W_FUNNEL_RISING_STAGE` on the first stage larger than the one above it.
  - `wordcloud` reads `size <min> <max>` space-separated, as the language reference documents. **Breaking:** the comma form `size 14, 80` and any other malformed `size` are now an error, and the default range stays.
  - `boxes-and-lines`: a layout word with a direction value (`mode lr`, `layout TB`, `direction RL`) is an "Unknown option" error instead of a box named "mode lr".
  - `er`: `notation` other than `labels` warns; completion offers only `labels` (it offered `chen` and `crow`, which the renderer never read).
