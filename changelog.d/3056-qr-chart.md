### Added

- **qr** (beta): a QR code on a card. `qr <Title>`, then one kind — `link`, `wifi`, `contact`, `event`, `place` or `payload` — with its fields indented below. dgmo writes the code's contents, prints the details under the code (`no-details` leaves them off) and takes `subtitle`, `footnote`, `direction-lr`, the fill family, `no-title` and `aspect`. Dark palettes draw the code on a light plate, and an embedded palette too pale to scan warns (`W_QR_LOW_CONTRAST`). The encoder loads only when a `qr` chart is drawn (diagrammo/diagrammo#3055, diagrammo/diagrammo#3056).
