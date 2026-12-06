### Added

- Whiteboard: a meaning owns its colour. An element names an entry of the first `tag` block with its alias or name as the key (`l: Tracker`) and takes that entry's colour, so changing the colour on the tag line repaints every element that names it. Plain `color:` stays for an element with no meaning. New warnings `W_WHITEBOARD_UNKNOWN_MEANING` and `W_WHITEBOARD_MEANING_AND_COLOR`; the emitter writes the meaning, never `color:` beside it (`emitWhiteboardElement(el, meaningKey)`, `whiteboardMeaningKey`) (diagrammo/diagrammo#2689).
