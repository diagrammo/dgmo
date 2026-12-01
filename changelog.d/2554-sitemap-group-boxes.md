### Changed

- **sitemap: a group is a box that holds its pages.** The dashed section node with an elbow line to each page is gone. The pages stack down inside the box, and a group nested in a group draws as a box in the box, side by side with its siblings under the parent's pages (diagrammo/diagrammo#2554).
- **sitemap: `steps` numbers the pages down the box.** It no longer turns the group into a row: it changes the connector, not the direction. Groups nested in a `steps` group are branches under the last step, not further steps. `direction-lr` swaps the axes.
- **sitemap: arrows draw over the group boxes and end on the page they name.** An arrow to the next thing down is a short straight line, an arrow from a page to the group box under it is one straight line, and an arrow that skips a step leaves from the side of its card. An unlabelled arrow that only repeats a step is not drawn twice.

### Fixed

- Edge labels in a dense column could stay stacked: the label separation pass now runs up to 16 rounds, not 8 (sitemap and boxes-and-lines).
