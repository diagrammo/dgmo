### Changed

- `calendar` reads the universal date grammar (§2B): `Jul 4`, `7/4`, `July 4, 2026`, `4 Jul 2026` and `now` work on entries and on `from`, and `date-order dmy` is accepted (diagrammo/diagrammo#3491). **Breaking:** the span is `from <date> -> <date>`; `from a to b` is now `E_CALENDAR_BAD_OPTION`.
- A date range is written `a -> b` on every chart type. `to` or `..` between two dates on a timeline, event-line or calendar entry or a gantt holiday warns `W_DATE_RANGE_WORD`, because the second date would land in the name.
