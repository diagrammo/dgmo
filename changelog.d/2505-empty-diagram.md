### Changed

- A diagram with only its chart-type line now behaves the same in every chart type: it reports one `E_EMPTY_DIAGRAM` error naming what is missing ("No links found", "No tasks found"), draws the error card, and the CLI exits 1. Before, some types exited 1 with no reason, some wrote a blank image, and some drew the card but exited 0. `live-link` and `whiteboard` are exempt, as before.
