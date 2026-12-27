### Changed

- **Breaking:** a swimlane gateway's `as` takes an alias token, like every other `as` (diagrammo/diagrammo#3435, spec §2A.2). `<+> as join` and `<o Checks?> as checks` are unchanged; `<+> as join red` keeps its color. A capitalised, hyphenated, multi-word or over-12-character name after `as` (`<+> as Join`, `<+> as join point`) now reports `E_ALIAS_INVALID_FORMAT`, and a reserved word (`<+> as tag`) reports `E_ALIAS_RESERVED_KEYWORD`. Clock labels and map routing tokens are the two charts where `as` still differs.
