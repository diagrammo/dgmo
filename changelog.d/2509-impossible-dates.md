### Fixed

- Dates that are not on the calendar (`2020-02-30`, `2020-13-01`, `Feb 30`, `2026-13-45`) are now an error with the line number in timeline, countdown and event-line, instead of drawing "Feb 30" or "undefined 1" or rolling to the next month. The item is dropped.
- A timeline span that ends before it starts (`2022 -> 2020`) is an error.
- Event-line reports an out-of-range time (`25:99`) and an unpadded date (`2026-1-1`, "use YYYY-MM-DD") instead of a misleading "out of order" error.
- Family `b:` and `d:` years that are not numbers, fall outside 1 to next year, or put death before birth give a warning (`W_FAMILY_IMPLAUSIBLE_YEAR`); the person still draws.
