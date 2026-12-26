### Fixed

- A bracket with `seed` lines and no matches yet (the day-0 skeleton, spec §35.3) is a diagram again: the empty-diagram rule for header-only files read `seed` as a header option and reported `E_EMPTY_DIAGRAM`. A bracket with only `rounds` or a title is still empty. (diagrammo/diagrammo#3543)
