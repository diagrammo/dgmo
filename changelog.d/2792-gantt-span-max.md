### Security

- gantt: a gantt covers at most 36525 days (100 years). A longer duration, offset, lag, sprint length or holiday range, holiday ranges longer than that together, or a schedule reaching past it, is an error (`E_GANTT_SPAN_TOO_LONG`), so a two-line diagram such as `Build 100000bd` can no longer stall or exhaust the renderer. Business days are now counted a week at a time, with the same end dates (diagrammo/diagrammo#2792).
