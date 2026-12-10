### Fixed

- Tags: a tag value written with its colour in brackets (`Exists(green)`) now warns and shows the right form (`Exists green`). Before, the chart drew with no tag colours and no warning.
- Tags: an unknown tag value is no longer excused as half-typed when the declared value goes on with punctuation, so `Exists` against `Exists(green)` now warns.
