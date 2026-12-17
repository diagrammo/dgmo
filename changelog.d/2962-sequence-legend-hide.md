### Added

- Sequence: a reader can hide every message carrying a tag value from the legend (#2962). `SequenceRenderOptions.onVisibilityToggle` receives the whole hidden set in the share link's `htv` shape. When it is given, outside an export:
  - hovering or focusing a value shows its eye after the label, with one hint line under the legend (`PII · 3 messages. Click the eye to hide them.`);
  - a hidden value keeps a closed eye, a hollow swatch and a muted label; the eye has its own room in the legend, clear of the next value;
  - `Show all · N hidden` appears at the end of the legend, or on a row under it when the legend leaves no room;
  - a strip lists what it holds on hover and shows its values again on a click;
  - on touch, the first tap shows the eye with a 28 px target and the second tap acts;
  - Tab reaches each value and then its eye, which is a button with `aria-pressed`.
- Every control carries `data-export-ignore`. An export still draws a hidden value hollow and muted.

### Changed

- Sequence: an untagged message is drawn in its tag group's default value colour (the first value, spec §1.3), and carries that value for legend hover. A reply with no tag of its own takes its call's colour. This is the rule hiding already follows.
- Sequence: a hidden-messages strip no longer carries an SVG `<title>`, which is a native tooltip. What it holds is in `data-hidden-holds`.
