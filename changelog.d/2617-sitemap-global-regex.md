### Fixed

- **sitemap: a long run of spaces on a line no longer costs quadratic time.** The trailing-`global` peel re-scanned the run from every position inside it; it now enters the run only at its start, with the same matches (diagrammo/diagrammo#2617).
