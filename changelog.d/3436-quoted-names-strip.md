### Fixed

- A quoted name in a flowchart, state, cycle or swimlane diagram no longer draws its quote marks: `["Order | Items"]`, `"Order | Items"` as a state or a cycle step, and a quoted swimlane node, lane, pool or `[Phase]` are all labelled `Order | Items`, as in every other chart type (spec §2.2a). The quoted and the bare spelling of a name are now one node, and a quoted reference (`-> "Order | Items"`, `"Ops | Dev".Task`) finds it (diagrammo/diagrammo#3436).
