### Changed

- `as <alias>` means one thing on every chart type (diagrammo/diagrammo#3433, spec §2A.7):
  - cycle steps and timeline events bind their alias, so `-> p` reaches `Plan as p`.
  - flowchart, state, pert, family and swimlane gateways report the alias errors (`E_ALIAS_COLLISION` and the rest) that other chart types already did.
  - state reads an alias before a state name: `[*] -> Idle as i` then `i -> Run` leaves `Idle`, not a new state `i`.
  - **Breaking:** mindmap, pyramid, ring, treemap, journey-map and event-line keep `as …` in the name, because nothing there can reference an alias.
  - **Breaking:** family aliases are case-sensitive, as on every other chart type.
