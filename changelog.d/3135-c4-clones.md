### Changed

- The seven copied blocks in the C4 layout and renderer are now one function
  each. Nothing C4 draws or computes changes. `check:duplication` also fails
  when the count of 30-line clones in `src/` rises above the number recorded in
  `scripts/check-clones.mjs` (diagrammo/diagrammo#3135).
