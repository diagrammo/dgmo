### Added

- Sequence step-through, the library half (diagrammo/diagrammo#2970): a
  `step` render option draws a sequence diagram at one step — every later
  message absent, nothing already drawn moved — and `sequenceSteps()` lists
  the steps (one per message the author wrote; a folded section or block is
  one step more and opens on the next; a message hidden by tag is none). A
  share link's view state carries the step as `st`, the source line of the
  last message shown, and an export draws that step.
