### Security

- calendar: a mark whose range runs far past the span (`1000-01-01 -> 9999-12-31 c: 3`) is clamped to the span before its days are merged, so it costs one `W_CALENDAR_OUTSIDE_SPAN` warning naming the days it loses instead of millions of warnings, seconds of CPU and about 1.5 GB of memory (diagrammo/diagrammo#3664).
