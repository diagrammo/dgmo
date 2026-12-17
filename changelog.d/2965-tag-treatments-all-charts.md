### Added

- Tag treatments (`bold`, `faded`, `struck`, `dashed`) now draw on boxes-and-lines, infra, C4, kanban, gantt, timeline, org, ER and state, only while their tag group is active, and the legend entry wears them. Infra and C4 refuse `dashed` (a dashed border already marks an open circuit breaker or an external element) and org refuses it (a dashed card is a team); the parser warns and keeps the value's other treatments (diagrammo/diagrammo#2965).
