### Fixed

- `render()` now always returns well-formed XML. A C0 control character, U+FFFE, U+FFFF or a lone surrogate in a title or label is dropped from the SVG; until now it went into the text and `aria-label`, and an XML parser (resvg for PNG export) rejected the document. A node named `<![CDATA[x]]>` no longer writes `]]>` into the baked hover `<style>`, because the selector escape now escapes `>` too. (diagrammo/diagrammo#3524)
