### Changed

- One duration grammar (spec §2B.7, decision #119). Timeline `duration:` now takes `bd` (Mon–Fri), `q` and any number of decimals. A duration in words (`Design 3 days`, `duration: 2 weeks`) is the new error `E_DURATION_WORDS`, naming the fix (`3d`); the fixed value applies. A timeline has no sprints: `duration: 2sprint` warns and names weeks. Countdown `every 2w` hints `every 2 weeks`.

### Fixed

- A timeline arrow line `5s` no longer suggests `5sprint`: it warns that an arrow line counts from minutes up. A `2sprint` length or a `-5s->` lag there warns too.
- A pert activity with two numbers no longer suggests `Did you mean '3 NaN days'?`.
