### Added

- `setMindmapNodeDescription(text, line, value)` in `@diagrammo/dgmo/advanced` sets, changes or removes a mindmap node's description (§17.4) as a text edit, for the canvas's in-place description field (diagrammo/diagrammo#2639). It writes indented `description:` lines before the node's children, one per line of the value, so a comma or a quote is kept whole. A same-line `description:` on the node is folded into those lines; the node's colour, tags, `side` and `collapsed` stay as written.
