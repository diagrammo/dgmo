### Fixed

- A bracket's boxes now widen to fit the longest entrant name, up to 260 px, so ordinary 16 to 20 character team names ("Riverside Rovers", "Harbour Town Juniors") are drawn whole instead of cut with `…`. Every box in the chart keeps one width. A name past the cap is still cut, and its box carries the full name in `data-full-text`. A chart whose names already fit draws exactly as before. (diagrammo/diagrammo#3594)
