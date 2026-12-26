### Fixed

- The SVG from `render()` and from the error card no longer holds characters XML forbids. A C0 control character, U+FFFE, U+FFFF or a lone surrogate in a title, a label or a quoted source line is dropped; until now it went into the text and `aria-label`, and an XML parser (resvg for PNG export) rejected the document. A node named `<![CDATA[x]]>` no longer writes `]]>` into the baked hover `<style>`, because the selector escape now escapes `>` too. (diagrammo/diagrammo#3524)
