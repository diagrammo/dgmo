### Fixed

- PERT: editing a diagram no longer re-runs the 10,000-trial Monte Carlo
  simulation on every keystroke. The analysis reuses the last result while the
  schedule it simulates (activities, estimates, edges, trials, seed) is
  unchanged, so typing a comment, label or tag costs about 1 ms instead of
  about 30 ms a key. Results are identical to an uncached run.
