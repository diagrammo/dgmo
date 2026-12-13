### Added

- The embed block (`@diagrammo/dgmo/block`) takes `anchorId`: a sequence diagram with `autonumber` gets one HTML anchor per drawn message, `<anchorId>-<n>` from the number `autonumber` draws, so a page link such as `#checkout-9` scrolls to message 9 with no script, in light and dark alike. The anchors sit outside the SVG, so an exported picture is unchanged (diagrammo/diagrammo#2968).
