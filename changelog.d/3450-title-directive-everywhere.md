### Removed

- The `title` directive on every chart type (diagrammo/diagrammo#3450). A `title` line in the header is now the error `E_TITLE_DIRECTIVE` everywhere, as on data charts since decision #48: put the title on line 1 (`gantt My Plan`). Gantt's `title` option and sequence's `title:` header key are gone; org no longer draws the line as a node and kanban no longer drops it silently.
