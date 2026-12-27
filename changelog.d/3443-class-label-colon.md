### Changed

- A class relationship's label follows a colon (`--|> Vessel : extends`), and one table in the spec (§1.10, decision #91) says where each chart type puts an edge label. The bare trailing label is gone: the target runs to the colon or the end of the line, so `--|> Big Ship` targets "Big Ship" instead of "Big" labelled "Ship". `-uses-> Port`, which class dropped without a word, is now `E_UNSUPPORTED_ARROW`, and `-> "Port" uses` is `E_UNRECOGNIZED_LINE`; both fixes write `-> Port : uses` (diagrammo/diagrammo#3443).
