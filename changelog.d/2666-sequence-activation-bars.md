### Fixed

- Sequence: an activation bar with no return of its own now ends inside the `if`/`loop` branch it started in, instead of running into the next block's frame. An async arrow (`~>`) no longer opens or closes a bar; before, a later return could pop it and steal an earlier call's bar (diagrammo/diagrammo#2666).
