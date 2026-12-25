### Added

- One rule for a bad line on every chart type (spec §26.9): five new diagnostic codes — `E_UNRECOGNIZED_LINE`, `W_UNKNOWN_METADATA_KEY`, `W_INVALID_COLOR`, `E_UNSUPPORTED_ARROW`, `E_UNCLOSED_BRACKET` — and a conformance test that probes every chart type. No parser emits the new codes yet; the chart types convert in follow-up changes.
