### Changed

- Flat and chained edges are legal per chart type (spec §1.7, decision #89). A flat `A -> B` on sitemap, pert, cycle, infra, c4, gantt, er or class is now the error `E_FLAT_ARROW` ("must be indented under its source"); before, sitemap, pert and er drew a junk node with no diagnostic. A chain `A -> B -> C` on sequence, sitemap, pert, cycle, infra, c4, gantt, er or class is now `E_CHAINED_ARROWS`; before, it drew a participant or target named "B -> C". Flowchart, state, boxes-and-lines and swimlane keep reading both forms (diagrammo/diagrammo#3441).
