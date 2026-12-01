### Added

- **Mindmap: a node label takes inline markdown.** `**bold**`, `*italic*`, `` `code` `` and `[links](url)` now draw in a node label as they do in a description. The label wraps as the text it draws, and a styled phrase keeps its style on every line it wraps onto. A bare URL in a label becomes a shortened link (diagrammo/diagrammo#2563).

### Fixed

- **An underscore inside a word is no longer an italic marker.** `Join user_id to order_id` drew `id to order` in italic and dropped both underscores, in every chart that reads inline markdown. An underscore between two letters or digits now draws as typed (diagrammo/diagrammo#2563).
