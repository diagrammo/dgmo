### Fixed

- Hour ticks on a time axis name the date once: on the first tick and on the
  first tick of each new day, with `HH:MM` alone on the rest. A window that
  crossed midnight in under a day showed no date, and one over a day
  repeated the date on every tick. An axis whose window starts and ends on
  one day still shows `HH:MM` alone (#2769).
- A bare-time axis (`HH:MM` rows) that wraps past midnight fits its hour
  ticks without the hidden date, so a 19:00 to 06:00 axis at 500 px keeps
  a tick every hour instead of thinning to every 2 h (#2769).
