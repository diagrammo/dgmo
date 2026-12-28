### Changed

- An org `[Team]` line takes same-line metadata, as every other group line does (§1.8, §7.4): `[Platform] t: Core` is the indented `t: Core` on one line. Order is colour, metadata, then `collapsed`. The line used to become a person labelled "[Platform] t: Core", with no warning. Any other text after `]` still makes a person (diagrammo/diagrammo#3472).
