### Added

- A timeline accepts `Week N` / `Month N` / `Quarter N` where a date goes — an event, a range or era end, a marker — with no real dates, under the rule of a gantt with no `start-date`: the axis counts in the first unit written and prints no year, and a calendar-dated event, era, marker or `now-marker` in such a chart warns and is dropped. A range that mixes `Week N` with a calendar date is an error (diagrammo/diagrammo#3275).
