### Security

- pert: `trials` is capped at 100000. A larger value is an error, so a two-line diagram can no longer ask the Monte Carlo run for millions of synchronous trials and stall or exhaust the renderer (diagrammo/diagrammo#2792).
