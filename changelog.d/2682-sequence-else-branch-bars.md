### Fixed

- Sequence: an arrow sent right after a self-call now leaves from the bar beneath the self-call's bar, not from the empty space where that bar ended.
- Sequence: each `else` / `else if` branch starts from the activation bars open before the `if` block. The first branch's returns no longer close bars the later branch still holds, so a reply in an `else` branch meets a bar at both ends. Two `if` blocks in a row still run one after the other.
