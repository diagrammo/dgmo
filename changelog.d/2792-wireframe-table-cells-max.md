### Security

- wireframe: a wireframe draws at most 2500 table cells, counted across all its tables. More is an error (`E_WIREFRAME_TABLE_TOO_LARGE`) and nothing is drawn, so a two-line diagram such as `table 400x400` can no longer exhaust the renderer's memory — whether the cells come from the `RxC` shorthand, a header row that widens it, a header row over data rows, or a header row alone (diagrammo/diagrammo#2792).
