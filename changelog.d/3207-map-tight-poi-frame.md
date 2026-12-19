### Changed

- Map: a POI-only map whose points sit within 3° of each other, outside the US, now frames on the points themselves — their bounding box plus 0.5° on every side, centred on them — instead of the countries that contain them. A cluster of ship attacks off Fujairah and Khasab used to fill about 6% of the frame's width. The 7° minimum frame no longer applies to such a cluster; a single POI, a wider cluster and US-oriented maps frame as before (diagrammo/diagrammo#3207).
