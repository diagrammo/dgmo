### Fixed

- Gantt, sequence and timeline draw a `struck` label's strike as its own line,
  as kanban, org, ER, state, infra, C4 and boxes-and-lines have since #3228:
  the text's colour, at least 1.5px thick, and left at full strength when the
  label is also `faded`. Before, these three set `text-decoration`, which
  WebKit draws at about 1px and which faded with the words (#3346).
- A strike now moves with its text's `dy`, and a label wrapped onto several
  lines (a long sequence message) gets one strike per line.
