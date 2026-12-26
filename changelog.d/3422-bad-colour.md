### Changed

- A bad colour is one warning, `W_INVALID_COLOR`, on every chart type. A hex,
  `rgb()`, `hsl()` or CSS colour name after a name (`Scout crimson`) now warns
  where most types were silent, and stays in the name. Hex in a colour slot is
  a warning too: `E_INVALID_COLOR` and `INVALID_COLOR_LITERAL_CODE` are gone
  (#3422).
- `Done(green)` on any element, not only a tag value, gets `W_INVALID_COLOR`
  saying parentheses never mean colour and to write `Done green`.
- An arc `[Group]` with a bad colour after it warns instead of being an
  unrecognized line.
