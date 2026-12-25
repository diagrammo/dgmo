### Security

- A line holding U+2028, U+2029 or a lone carriage return no longer makes the
  sequence arrow parser backtrack in cubic time. A 5.6 KB document took 3 s to
  validate and 13 s to render; it now takes milliseconds. These characters are
  normalized where a document enters `parseDgmo()` and `render()`: a lone CR
  becomes a line break, U+2028 and U+2029 become a space. Reported privately by
  F1Security Team HLML (@HLMLSAMDO).
