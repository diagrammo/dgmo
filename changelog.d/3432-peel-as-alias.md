### Changed

- Every parser peels the `as <alias>` postfix through one shared helper,
  `peelAsAlias`, instead of eleven local copies of the same pattern. Output is
  unchanged.
