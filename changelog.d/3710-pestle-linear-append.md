### Fixed

- A pestle chart with many factors in one section, or many notes under one factor, no longer parses in time that grows with the square of the line count: 50,000 lines took about 19 s of CPU and now parse in linear time (diagrammo/diagrammo#3710).
