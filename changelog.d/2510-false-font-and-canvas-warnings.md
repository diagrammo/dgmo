### Fixed

- Ordinary renders no longer warn about fonts or canvas (#2510). The ER primary-key icon is now `●`, the version-control merge and cherry prefixes are `↘` and `←` (the old glyphs are not in Inter). Bidi isolate marks around waffle names are ignored by the font-coverage check. jsdom's "Not implemented: HTMLCanvasElement's getContext()" no longer reaches stderr on wordcloud renders.
