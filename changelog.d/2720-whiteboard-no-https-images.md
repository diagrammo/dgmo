### Removed

- Whiteboard `image` lines no longer take an `https://` URL: a ref is a path relative to the diagram (`board.assets/9f3c.webp`) and nothing else. A URL of any scheme warns `W_WHITEBOARD_BAD_IMAGE_REF` and the line is skipped. With no `resolveImage` given, every image draws as the _image not uploaded_ box, and the CLI no longer passes a URL through to SVG output (diagrammo/diagrammo#2720).
