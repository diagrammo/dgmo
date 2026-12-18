### Added

- `W_METADATA_KEY_IN_VALUE`: an unquoted metadata value that holds another key of the line — `label: Port Canaveral s: Home Port`, with `s` a tag alias — now warns and names the comma that fixes it (`label: Port Canaveral, s: Home Port`). The missing comma used to swallow the tag into the label with no word. Every chart type that reads same-line metadata gets it; state's same-line tags now report metadata warnings at all (diagrammo/diagrammo#3179).

### Changed

- The language reference states the comma rule outright in §1.3, §1.4 and the map POI section, and the categorize-and-color rule shows a tag after another key on one line (diagrammo/diagrammo#3179).
