### Fixed

- A wrapped label no longer splits a word written in capitals and digits in the middle: `FY2025` stays whole instead of drawing as `F` / `Y2025`, and `UTF8`, `HTTP2` and `FY25` keep together too. `HTTPServer` still breaks as `HTTP` / `Server`.
