### Fixed

- A large boxes-and-lines, flowchart, state or class diagram lays out much
  faster: the placement search no longer tests every point of a line against
  every other line and every box. An 80-node ring with chords took 18.5 s and
  now takes 10.9 s, and its layout is the same.
- A map stops redrawing its coastline rings when an edit leaves the coast as it
  was, such as adding a point or a label. The rings are traced again only when
  the canvas, the projection or the coastline style changes.
