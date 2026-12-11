### Added

- Sequence: `no-notes` hides every note with its leader and reserved space; `no-note-tint` draws notes as neutral cards; `collapse-notes` starts every note collapsed (diagrammo/diagrammo#2981).
- Sequence: any note can collapse, one-line notes included (`note right of DB Retries on timeout collapsed`). A collapsed note draws as a grey `...` chip on a leader, in exports too (diagrammo/diagrammo#2981).

### Changed

- Sequence notes are yellow sticky notes, tinted from the palette's yellow, tied to their lifeline by a hairline leader with a dot. Each note fills one column per lane, 14px clear of the lifelines or activation-bar edges; lanes never widen for a note, text wraps, and a narrow lane shrinks the note to 80px (diagrammo/diagrammo#2978).
- Every sequence note group now carries `data-note-toggle`, `data-note-state` (`open` | `collapsed`) and `data-note-participant`. A collapsed note no longer draws the collapse bar (diagrammo/diagrammo#2981).

### Removed

- `isFoldableSequenceNote` from `@diagrammo/dgmo/advanced`: every note is foldable now (diagrammo/diagrammo#2981).
