### Fixed

- Gantt: an unparseable `start-date` (`start-date abc`) is now an error on its
  line, and the chart draws undated. Before, a task with a duration made the
  render never return (#3522).
- Quadrant and scatter: a point far outside the plot (a 25-digit value such as
  `A 0.5 1000000000000000000000000`) no longer hangs the render. Its label goes
  to the fallback spot instead of walking toward the plot (#3522).
