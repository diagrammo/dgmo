### Added

- **Whiteboard notes draw simple markdown.** In a sticky note, `**bold**`
  and `*italic*` / `_italic_` draw styled with the markers hidden, and a
  line starting `- `, `• ` or `1. ` is a list item whose wrapped lines hang
  under its text. The fit measures the drawn text, so a note still shrinks,
  wraps and cuts with `…` inside its card. `fitWhiteboardNote` (from
  `@diagrammo/dgmo/advanced`) returns the styled lines for other surfaces.
  Notes with no markdown draw as before.
