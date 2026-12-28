### Changed

- **`description:` means one thing wherever it is reserved** (spec §1.4.3, decision #112). On boxes-and-lines, cycle, kanban, pyramid, ring, tech-radar and raci an indented `description: X` line is the body line `X`; it no longer draws the literal text `description:`. A same-line `description:` on kanban cards, tech-radar blips and raci tasks now joins the body instead of being dropped or kept in the name.

### Removed

- **`description` is no longer reserved on sequence, er, gantt, pert and timeline.** None of them draws a description, so the key now warns `W_UNKNOWN_METADATA_KEY` instead of being parsed and silently dropped.
