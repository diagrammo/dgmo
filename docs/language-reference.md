# DGMO Language Reference (AI-Facing)

> **This is the AI-facing derived view of the DGMO language.** The authoritative grammar is `docs/dgmo-language-spec.md` (workspace root) — it wins on any conflict, and this reference is corrected/regenerated to match it. Use this document to generate DGMO; reach for the spec only for deep/edge grammar questions.

> **Note for AI generators:** Trust the show-everything default. Every renderable label part on every data chart is on by default. Emit `no-name` / `no-value` / `no-percent` only when the user explicitly requests suppression. Do not emit them defensively. **Start at §0 (AI Core) — the anti-patterns there cover the highest-frequency mistakes.**

## Table of Contents

0. [AI Core — Anti-Patterns & 45-Type Index](#0-ai-core) — **read first**
1. [Universal Constructs](#1-universal-constructs)
2. [Universal Name Handling](#2-universal-name-handling)
   2A. [Universal Aliases (`as` keyword)](#2a-universal-aliases-as-keyword)
   2B. [Universal Date Handling](#2b-universal-date-handling)
3. [Sequence Diagrams](#3-sequence-diagrams)
4. [Infrastructure Diagrams](#4-infrastructure-diagrams)
5. [Flowchart Diagrams](#5-flowchart-diagrams)
6. [State Diagrams](#6-state-diagrams)
7. [Org Charts](#7-org-charts)
8. [C4 Architecture Diagrams](#8-c4-architecture-diagrams)
9. [Entity-Relationship Diagrams](#9-entity-relationship-diagrams)
10. [Class Diagrams](#10-class-diagrams)
11. [Kanban Boards](#11-kanban-boards)
12. [Sitemap Diagrams](#12-sitemap-diagrams)
13. [Gantt Charts](#13-gantt-charts)
    13A. [PERT Diagrams](#13a-pert-diagrams)
14. [Boxes and Lines Diagrams](#14-boxes-and-lines-diagrams)
15. [Timeline Diagrams](#15-timeline-diagrams)
16. [Data Charts](#16-data-charts)
17. [Visualizations](#17-visualizations)
18. [Mindmap Diagrams](#18-mindmap-diagrams)
19. [Wireframe Diagrams](#19-wireframe-diagrams)
20. [Tech Radar Diagrams](#20-tech-radar-diagrams)
21. [Cycle Diagrams](#21-cycle-diagrams)
22. [Journey Map Diagrams](#22-journey-map-diagrams)
23. [Pyramid Diagrams](#23-pyramid-diagrams)
24. [Ring Diagrams](#24-ring-diagrams)
    24A. [RACI Matrices (RACI / RASCI / DACI)](#24a-raci-matrices-raci--rasci--daci)
25. [Map Diagrams](#25-map-diagrams)
26. [Colon Usage Summary](#26-colon-usage-summary)
27. [Authoring Rules (Generators Read This First)](#27-authoring-rules-generators-read-this-first)

---

## 0. AI Core

The universal core: the cross-cutting anti-patterns (highest value per token) and the one-line index of all 46 chart types. The blocks below are machine-extracted (HTML-comment anchors) and embedded verbatim into every AI surface — IDE rule files, the Claude skill, the CLAUDE.md snippet — by `scripts/gen-ai-core.mjs`. Edit them here; never hand-edit a generated surface.

<!-- AI-CORE:ANTIPATTERNS start -->

### Disambiguation — where DGMO diverges from LLM priors

LLMs default to Mermaid / PlantUML habits; DGMO differs. These rules prevent the most common parse errors:

- **No colons in declarations, directives, tags, or data rows.** `bar Revenue` (not `bar: Revenue`); `series Cloud blue, Legacy red` (not `series: ...`); `North 850` (not `North: 850`); `tag Team as t` (not `tag: Team`). A colon binds a value only in metadata (`key: value`), class/function type separators, and a few scoped spots — see §26.
- **No Mermaid arrow-labels.** Put the label _between_ the dashes: `A -Login-> B`, never `A -> B: Login`. Sequence: `->` sync, `~>` async; left-to-right only — `<-`, `<~`, `<->` and `=>` are `E_UNSUPPORTED_ARROW` (see _Arrows each chart type reads_).
- **No Mermaid arrow shapes, and no dashed edges.** Every edge is `->` (or `~>` where a type defines it). `-->`, `-.->`, `==>`, `---`, `..>` (outside `class`) and `-dashed->` are not arrows: they silently become part of a name or a label, and warn `W_BORROWED_ARROW`. To mark an edge as weaker, planned or inferred, say so in its label or give it a tag colour.
- **No indented edges on a map.** Every map connection is ONE full line — `JFK ~daily~> LAX`; for a hub repeat the origin per spoke (`JFK ~daily~> LHR`, …). A bare source with indented `-> dest` legs errors as `Malformed edge`; indented legs are valid ONLY inside a `route` block (an ordered stop→stop voyage). Edge endpoints auto-create their POIs — don't add separate `poi` lines for places already in an edge.
- **No `|` metadata delimiter** (removed 0.18.0; since 0.43.0 a stray `|` raises no dedicated error — it falls through as a literal). Use same-line `Name key: value, k2: v2` or indented `key: value`. (`|` survives only in wireframe `{A | B}` dropdowns, in-arrow label text, and quoted names.)
- **No removed participant keywords.** Do not write `X is a service` / `external` / `frontend` / `networking` / `gateway` — these were removed and error. A bare name renders the default shape; for a typed glyph use `is a person` / `is a database` / `is a queue`.

<!-- COLORS start -->

- **Colors are a closed set of EXACTLY these 11 — nothing else is a color.** Valid colors, the complete list: `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `teal`, `cyan`, `gray`, `black`, `white`. That is the entire universe of DGMO colors — there are no others. Do NOT use hex (`#1f77b4`), `rgb(...)`, `hsl(...)`, or ANY CSS color name: `crimson`, `royalblue`, `navy`, `pink`, `lime`, `magenta`, `indigo`, `gold`, `salmon`, `turquoise`, `violet`, etc. are ALL invalid — they are rejected and the element falls back to an auto-assigned color. When you want a color outside the 11, map it to the nearest one: crimson/scarlet→`red`, royalblue/navy/cobalt→`blue`, pink/magenta/violet/indigo→`purple`, lime/olive→`green`, gold/amber→`yellow`, turquoise→`teal`. Apply a color as a trailing token (`Done green`) or after a category/group bracket (`[North America] red`). Named colors are mandatory because they re-resolve per active palette + light/dark theme; a hardcoded value never would.

<!-- COLORS end -->

- **Show-everything is the default.** Every label / value / percent renders by default. Emit `no-name` / `no-value` / `no-percent` / `no-*` ONLY when the user explicitly asks to hide something — never defensively.
- **`//` comments only** (never `#`). **Indentation closes blocks** — never `end`.
- **Declare once.** Put a node's metadata and edges on and under one declaration. On sitemap, cycle, c4, gantt, timeline, pert, swimlane and ownership, every arrow target is declared somewhere, and a second declaration of a name is the error `E_DUPLICATE_NAME`.
- **No reference scaffolding in output.** Emit only DGMO source. This doc is organized with HTML-comment anchors (the `TYPE`, `TIPS`, and `AI-CORE` markers, each wrapped in comment delimiters); never copy any such `<!-- … -->` comment into a diagram. They mark sections of the docs, not DGMO syntax; the parser flags a stray HTML comment as the error `E_UNRECOGNIZED_LINE` (§26.9). (DGMO's only comment form is `//`.)

Two traps in the _other_ direction (DGMO wants a colon / a space where you might not expect):

- **Infra node properties REQUIRE the colon** — `cache-hit: 80%`, `instances: 3`, `max-rps: 8000`, `latency-ms: 45`. But top-level infra **options** are space-separated (`default-rps 100`). Don't conflate them.
- **ER columns are space-separated** — `id int pk`, `email varchar` (the one SQL-DDL carve-out; everything else indented-typed uses a colon).

Idiomatic example — color via tags, metadata on the declaration line, indented edges:

```dgmo
boxes-and-lines Service Map
tag Team as t
  Platform blue
  Product green
active-tag Team

API Gateway t: Platform
  -routes-> Orders
  -routes-> Billing
Orders t: Product
Billing t: Product
```

<!-- AI-CORE:ANTIPATTERNS end -->

<!-- AI-CORE:STYLING start -->

### Make it look good — authoring guidance

Valid markup is the floor, not the goal. A good diagram reads at a glance. Apply these unless the prompt says otherwise:

<!-- TITLE start -->

- **Always title it.** Every diagram gets a short title on the type-declaration line (`flowchart Checkout Flow`, `sequence Checkout`, `boxes-and-lines Service Map`) so it is self-describing — never leave the bare type keyword alone. Infer a fitting title from the request when the user gives none. There is no `title` directive on any chart type: a `title Foo` line under the declaration is an error (`E_TITLE_DIRECTIVE`).
- **On a chart of numbers, the title states the finding.** Write what the reader should take away, not what is plotted — `bar Nassau landed twice the gold of any other port`, not `bar Gold by Port`. Put what is measured (the quantity, units, period) in `subtitle` and where the numbers came from in a `footnote` line such as `footnote **Source:** …` (§1.12). Fall back to a label title only when the user names one or the data shows no single finding (§27.8).
  <!-- TITLE end -->
  <!-- CATEGORIZE start -->
- **Categorize and color — by default, not only when obvious.** Before drawing, find the axis that sorts the items into kinds and color by it: layer (frontend / backend / data), role (client / service / datastore), trust zone (internal / external / third-party), status (done / active / blocked), owner/team, or read-path vs write-path. Almost every diagram has such an axis — actively look for one rather than leaving everything monochrome. Express it with a **tag group**, never ad-hoc per-node colors: declare `tag <Axis> as t` (the name is a single word — `tag TrustZone as tz` — or quote a multi-word name: `tag "Trust Zone" as tz`), indent the category values (a trailing color is optional — bare values auto-pick a palette color), set `active-tag <Axis>` in the header — after the tag group and before the first element, because an option after content is a warning — then assign each item `Node t: <Category>` — after another key on the same line, put a comma before it: `Node label: X, t: <Category>`, never `Node label: X t: <Category>`, which reads `t:` as part of the label (see the tag-group syntax in the per-type section below). **Whiteboard** takes the tag group but no `active-tag` line — declare the group and stop there. **Class, flowchart, wireframe, raci, pyramid, ring, sankey, tech-radar, venn, version-control, wordcloud, arc, bar, clock, countdown, funnel, function, goal, heatmap, line, pie, polar-area, qr, quadrant, radar, scatter, slope, waterfall, dot, boxplot, histogram and pestle** take no tag group at all — skip this rule for them. Every one warns on an `active-tag` line. Most report the `tag` line too; pyramid, ring, sankey, venn, version-control and wordcloud read it as content, and flowchart and tech-radar drop it without a word. Only the 11 named palette colors exist, and they re-resolve per palette/theme. Color the grouping so the categories — and the boundaries between them — read at a glance. **Buckets, not name tags — never 1:1.** A tag group must have _fewer_ values than it has members: each color should bucket two or more items so the palette compresses the diagram into a few meaningful kinds (aim for ~2–4 categories, and keep distinct colors well under half the item count). If you find yourself giving nearly every item its own value, you've enumerated, not categorized — merge the singletons up a level until each color groups at least two (a `cache` and a `database` are both `datastore`; a caller and a gateway are both `client`; two microservices are both `service`). One color per item is the same visual noise as random colors — the grouping only earns its place when a color means "these belong together." Leave items uncolored only when they genuinely form a single undifferentiated kind, or the user asked for no color.
  <!-- CATEGORIZE end -->
  <!-- COMMENTS start -->
- **Keep every comment line to 20 characters or fewer, counting the `//`.** DGMO source runs narrow and terse, and one long `//` line widens the whole editor pane. Add a comment only when it says something the source does not. If it needs more than 20 characters, break it across several short `//` lines, or cut it.

<!-- COMMENTS end -->

- **Keep labels short.** A few words per node. Move detail into notes or metadata, never a full sentence inside a label.
- **Let the defaults show.** Don't add `no-*` opt-outs unless the user asked to hide or disable something — they strip helpful labels, values, and color.
- **Pick a fitting direction.** Top-to-bottom for hierarchies and processes; left-to-right for pipelines and flows (where the type supports a direction).

<!-- AI-CORE:STYLING end -->

<!-- AI-CORE:TYPE-INDEX start -->

### Chart-type index (47) — pick the type, then fetch its section

| id                | when to use                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sequence`        | message / interaction flows over time                                                                                                                                                                                                                                                                                                                                       |
| `flowchart`       | decision trees and process flows                                                                                                                                                                                                                                                                                                                                            |
| `state`           | state-machine / lifecycle transitions                                                                                                                                                                                                                                                                                                                                       |
| `class`           | UML class hierarchies                                                                                                                                                                                                                                                                                                                                                       |
| `er`              | database schemas and relationships                                                                                                                                                                                                                                                                                                                                          |
| `c4`              | system architecture (context / container / component / deployment)                                                                                                                                                                                                                                                                                                          |
| `infra`           | infrastructure traffic flow with RPS computation                                                                                                                                                                                                                                                                                                                            |
| `boxes-and-lines` | general-purpose node-edge diagrams with groups and tags                                                                                                                                                                                                                                                                                                                     |
| `sitemap`         | site / app navigation structure                                                                                                                                                                                                                                                                                                                                             |
| `mindmap`         | hierarchy of ideas branching from a central topic                                                                                                                                                                                                                                                                                                                           |
| `org`             | reporting hierarchy                                                                                                                                                                                                                                                                                                                                                         |
| `family`          | family tree / genealogy: unions (couples), children, remarriage, adoption, GEDCOM-style metadata                                                                                                                                                                                                                                                                            |
| `ownership`       | corporate entity structure: parent, subsidiaries and outside owners, a % stake on every line and a jurisdiction on every box (legal, tax, M&A)                                                                                                                                                                                                                              |
| `bracket`         | single-elimination tournament bracket: winners auto-advance; seed the field for a day-0 skeleton or list results casually; two sides mirror to a championship                                                                                                                                                                                                               |
| `kanban`          | task-board columns                                                                                                                                                                                                                                                                                                                                                          |
| `swot`            | SWOT analysis: strengths, weaknesses, opportunities, threats in four fixed panels on helpful/harmful and internal/external axes                                                                                                                                                                                                                                             |
| `pestle`          | PESTLE analysis: political, economic, social, technological, legal, environmental factors, each an opportunity or threat scored impact × likely                                                                                                                                                                                                                             |
| `gantt`           | project scheduling with task dependencies and milestones                                                                                                                                                                                                                                                                                                                    |
| `pert`            | project network with three-point estimates and critical path                                                                                                                                                                                                                                                                                                                |
| `swimlane`        | cross-functional process flow with lanes, phases and gateways (BPMN-style)                                                                                                                                                                                                                                                                                                  |
| `version-control` | git / version-control branch-and-merge graph: commits, branches, merges, rebase, HEAD and remote-tracking (gitGraph-style)                                                                                                                                                                                                                                                  |
| `timeline`        | events, eras, and date ranges                                                                                                                                                                                                                                                                                                                                               |
| `event-line`      | annotated narrative timeline — events on a line with descriptions, optionally not to scale (NOT the date-scaled `timeline`)                                                                                                                                                                                                                                                 |
| `body`            | human anatomy figure annotated by muscle name — for medical, exercise, and educational diagrams                                                                                                                                                                                                                                                                             |
| `journey-map`     | UX flow with emotion scores, phases, annotations                                                                                                                                                                                                                                                                                                                            |
| `cycle`           | cyclical process (PDCA, OODA, DevOps loops)                                                                                                                                                                                                                                                                                                                                 |
| `raci`            | tasks × roles responsibility matrix; variant (RACI / RASCI / DACI) is inferred from the markers used                                                                                                                                                                                                                                                                        |
| `tech-radar`      | technology adoption quadrants (adopt / trial / assess / hold)                                                                                                                                                                                                                                                                                                               |
| `quadrant`        | 2×2 positioning matrix                                                                                                                                                                                                                                                                                                                                                      |
| `pyramid`         | stacked hierarchy of layers (Maslow, DIKW)                                                                                                                                                                                                                                                                                                                                  |
| `ring`            | concentric rings of nested categories                                                                                                                                                                                                                                                                                                                                       |
| `treemap`         | nested rectangles sized by value (budgets, disk usage, portfolios)                                                                                                                                                                                                                                                                                                          |
| `block`           | author-controlled grid of nested, collapsible blocks (system / architecture layouts)                                                                                                                                                                                                                                                                                        |
| `whiteboard`      | free-form infinite canvas: shapes, sticky notes, free arrows, text, images and freehand ink at pixel positions (canvas-drawn; AI writes all but ink)                                                                                                                                                                                                                        |
| `goal`            | progress-toward-a-target value (`actual` vs `target`) as a progress bar, thermometer, or gauge, with optional named `bands`; several `[Measure]` rows make a bullet chart — KPIs, dashboards, fundraising, quotas                                                                                                                                                           |
| `countdown`       | live "N days until X" that ticks every second and is accurate on every load — trip dates, launches, deadlines; the only dynamic chart type                                                                                                                                                                                                                                  |
| `clock`           | live world-clock board: current time for people/places across time zones, ticking every second, with optional working-hours status and sundown line                                                                                                                                                                                                                         |
| `qr`              | QR code card to scan or print: a link, Wi-Fi network, contact, calendar event, place or raw text, with the code and its printed details                                                                                                                                                                                                                                     |
| `map`             | geographic concept map: regions, points, routes                                                                                                                                                                                                                                                                                                                             |
| `wireframe`       | low-fidelity UI layout with panels and controls                                                                                                                                                                                                                                                                                                                             |
| `bar`             | categorical comparisons (multi-series via `stack` / `group`; a line or step line over the bars via `mark: line` / `mark: step`, on its own axis under `y-right-axis`; bare `mean`, `median`, `target N`, `trend`, `pareto` overlays)                                                                                                                                        |
| `line`            | trends over time (multiple series via a `series` block; filled via `fill`; stacked areas via `stack`; dual y-axes via `y-axis` / `y-right-axis` series headers; bars or a step line per series via `mark: bar` / `mark: step`; bare `mean`, `median`, `target N`, `trend`, `moving-average N` overlays; each series' high and low marked by default, `no-extremes` to hide) |
| `pie`             | part-to-whole proportions (ring/doughnut via `hole`; 10×10 grid via `waffle`)                                                                                                                                                                                                                                                                                               |
| `radar`           | multi-dimensional metrics                                                                                                                                                                                                                                                                                                                                                   |
| `polar-area`      | radial bar chart                                                                                                                                                                                                                                                                                                                                                            |
| `scatter`         | 2D points or bubble chart (`trend` draws a fit line per category)                                                                                                                                                                                                                                                                                                           |
| `heatmap`         | matrix intensity                                                                                                                                                                                                                                                                                                                                                            |
| `histogram`       | distribution of raw numbers counted into bins (response times, ages, scores); pre-counted `10-20 31` rows too                                                                                                                                                                                                                                                               |
| `calendar`        | days as tiles coloured by numbers or tags, plus named events and ranges (activity, habits, time off, team calendars) — one dated line per entry                                                                                                                                                                                                                             |
| `boxplot`         | spread and outliers of raw numbers per group (cycle times, scores) — free numbers under `[Group]` headers                                                                                                                                                                                                                                                                   |
| `funnel`          | conversion pipeline                                                                                                                                                                                                                                                                                                                                                         |
| `sankey`          | flow / allocation                                                                                                                                                                                                                                                                                                                                                           |
| `arc`             | network relationships (linear, or circular via `chord`)                                                                                                                                                                                                                                                                                                                     |
| `slope`           | change between two periods                                                                                                                                                                                                                                                                                                                                                  |
| `waterfall`       | how a start became an end through signed steps, with running totals (revenue bridges, budget to actual) — one `Label N` per step, `Label total` for a total                                                                                                                                                                                                                 |
| `dot`             | values as dots on one scale, a row per category — one value a dot plot, two a dumbbell (before and after), three or more a strip; `series` names the columns                                                                                                                                                                                                                |
| `comparison`      | options × criteria table — each cell a mark from a scale (Harvey ball, check, stars, status dot…), a number or short text, with an optional note; `criteria` block, then options with `Criterion: value` cells                                                                                                                                                              |
| `venn`            | set overlaps                                                                                                                                                                                                                                                                                                                                                                |
| `wordcloud`       | term-frequency                                                                                                                                                                                                                                                                                                                                                              |
| `function`        | mathematical expressions (colon required: `f(x): x^2`)                                                                                                                                                                                                                                                                                                                      |

**Need more than the index gives you?** Fetch the per-type section: MCP `get_language_reference(type)` / `get_examples(type)`, or read that type's section below. The `suggest_chart_type` tool returns the chosen type's section automatically.

**When the type isn't obvious, ask — don't guess.** Call `suggest_chart_type` first. If it returns an `⚠️ ASK THE USER` directive (the request is ambiguous between candidates, or nothing matched), present those candidate options to the user and wait for their pick before generating — never silently choose. A confident result (high/medium) you can proceed with.

<!-- AI-CORE:TYPE-INDEX end -->

<!-- The grouped data-chart / matrix ids share one documented section. This map is the single source of truth for which TYPE block each id resolves to (read by gen-ai-core.mjs and the MCP slicer). -->
<!-- TYPE-ALIASES: line=bar pie=bar radar=bar polar-area=bar bubble=scatter -->

---

## 1. Universal Constructs

These patterns are shared across all or most diagram types.

### 1.1 Chart Type Declaration (First Line)

```
<chart-type> [Title]
```

- Space-separated, NO colon
- Title is optional
- Examples: `bar Treasure Hauls`, `sequence Auth Flow`, `gantt Product Launch`
- The title is line 1 and nowhere else. A `title` line in the header (`title Q3`, `title: Q3`) is the error `E_TITLE_DIRECTIVE` on every chart type, and the line is ignored

### 1.2 Comments

```
// comment text
```

- Full-line only (no inline comments after code). A ` // note` after content is part of the line and warns `W_INLINE_COMMENT`; a URL (`https://…`) is never cut
- `#` is NOT a comment character. PERT is the one exception: `#` starts a comment there, at the start of a line or after whitespace

### 1.3 Tag Declarations

```
tag GroupName as <alias>
  Value1 color
  Value2 color
```

- `tag` keyword, NO colon
- Alias: optional postfix `as <alias>` per §2A (universal alias syntax — `[a-z][A-Za-z0-9_]{0,11}`)
- Inline values also supported: `tag Priority as p Low green, High red`
- Color follows the value as a bare trailing token (see §1.5). Capitalize the color word (`Red`, `Yellow`) to keep it as a literal value with no color.
- **Color is optional** — a bare value (`High`, not `High red`) auto-assigns a deterministic palette color, skipping any color used by an explicit entry in the same group. An explicit `Value color` always wins. So `tag Priority as p High, Med, Low` is valid and renders three distinct colors.
- **Treatments** — a value may also carry `bold`, `faded` or `struck` just before its colour (`Removed struck faded red`), so a difference reads without colour. See §1.5.1 for the charts that draw them.
- Assign a value on an item with the alias: `Node t: High`. After another key on the same line, separate them with a comma — `Node label: Lead, t: High` — or the value runs on into the other key's text (§1.4)
- First entry is the default value — reorder to change
- The first declared group is active by default (colors nodes immediately); `active-tag <GroupName>` only matters with ≥2 groups to pick a non-first group, and `active-tag none` suppresses all coloring
- Must appear before diagram content
- Bare shorthand is not an alias (TD-18): `tag Priority p` declares a group _named_ "Priority p" — no alias registers, so `p:` assignments silently miss. The parser warns on this shape (spaced name, no alias, alias-shaped trailing word), suggesting `tag Priority as p` or a quoted name

**Diagram types that support tags**: the tag model is near-universal across the structural types — sequence, infra, org, c4, er, kanban, gantt, sitemap, timeline, boxes-and-lines, state (§6.7), pert, swimlane, mindmap, journey-map, event-line, body, cycle, treemap, map, block, bracket, family, swot, ownership, calendar, comparison and whiteboard all accept `tag <Group> as <alias>` blocks (a whiteboard's names its colours — §24Ea). Check the per-type Options section for the exact directive set; if a type draws a tag legend, it takes tags. **Flowchart, wireframe, raci and class take no tags** — a `tag` block or `active-tag` on any of them is ignored with a warning, because what an element looks like is fixed by what it is (a flowchart's shape, a wireframe's state keywords, a class's trailing colour word) or by the roles (raci).

### 1.4 Same-Line Metadata

```
EntityName key: value, key2: value2
```

- Colons ARE required within metadata pairs (`key: value`)
- **Separate every `key: value` pair with a comma.** A free-text value such as `label:` runs to the next comma or the end of the line, so a pair written after it without a comma becomes part of its text: `label: Port Canaveral s: Home Port` is one label reading "Port Canaveral s: Home Port", and the `s:` tag is never applied. Write `label: Port Canaveral, s: Home Port`. The validator warns (`W_METADATA_KEY_IN_VALUE`) when an unquoted value holds a key of the line; quote the value to keep such text on purpose (`label: "Ratio s: 2"`)
- Tag aliases resolve: `c: Caching` resolves to `concern: Caching` (if `tag Concern as c` is defined)
- One metadata region per line only

### 1.5 Color Suffixes

Color is set by typing the color name at the end of a label, lowercase. Example: `Done green` colors Done green. Eleven colors exist: `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `teal`, `cyan`, `gray`, `black`, `white`. To use a color word as a literal label, capitalize it: `Red` stays as the word `Red`.

```
Label color           // bare trailing color token
Done green            // value=Done, color=green
Senior Engineer red   // value="Senior Engineer", color=red
Red                   // value=Red, no color (capitalized → escape hatch)
```

**The rule** — color trails the label, on every element that takes a colour word (below):

> Color is the trailing whitespace-delimited token of a label region, when that token (case-sensitive, lowercase) is one of the 11 names above. Otherwise the label region has no color.

The "label region" is everything left after the parser strips off structural terminators it owns: same-line metadata (§1.4), numeric values, date ranges, structural brackets. Parsers split those off BEFORE invoking the color rule. So `Tortuga Distillery orange 3000` → `{ label: "Tortuga Distillery", color: "orange", value: 3000 }`: numeric value first, then the color trails the remaining label.

**Aliases come between the label and the color.** `as <alias>` sits _between_ the label region and the trailing color token in declarations — the line reads `<label> as <alias> <color>`. Color is always the line-trailing token (modulo same-line metadata, which is line-final).

**Where the rule applies**: tag values, kanban columns (`[Done] green`), venn items (`Swordsmanship as sw red`), quadrant position labels (`top-right Promote green`), gantt / timeline eras and markers, data-chart series + rows, sankey nodes + link lines, and node labels on the types below.

**Which nodes take a colour word** — only where the chart says so (spec §1.5, decision #127). Elsewhere a final colour word is name text, never dropped:

- **The word colours the node**: cycle, mindmap, pyramid, ring, sitemap, er, class, venn, family, event-line, swimlane step, map region/POI, raci role, journey-map persona, sankey, gantt task (after the duration: `Build 5bd red`).
- **The word stays in the name; colour by tag or the `color:` key**: org, boxes-and-lines, c4, sequence participant, timeline.
- **The word stays in the name; colour by tag**: kanban card, pert, ownership, infra, bracket, tech-radar blip, journey-map step, treemap, quadrant item, comparison, raci task, block, state.
- **No manual node colour**: swot, pestle, flowchart.

**Same-line metadata form is reserved for multi-key metadata.** Use `color: <name>` in the metadata region only when another key (`description:`, `span:`, `width:`, …) needs to accompany the color. When color is the only thing being set, use the trailing-token form.

**`color` and `description` are the universal pair.** `description: X` means the same thing on every type that reserves it. On **key-led** types (infra, org, c4, sitemap, mindmap, journey-map) write the key; a bare indented line is a child or an error. On **prose-led** types (boxes-and-lines, cycle, kanban, pyramid, ring, tech-radar, raci) the bare indented body is the description, and `description: X`, same-line or indented, adds X to it. sequence, er, gantt, pert and timeline draw no description, so `description:` warns `W_UNKNOWN_METADATA_KEY` there. There is no universal `url:` or notes key (spec §1.4.3).

```
Spring green                          // canonical — color is the only metadata
Spring color: green, span: 2          // long form REQUIRED when other keys accompany color
-Label-> color: red, width: 6         // edges have no trailing-token slot; same-line metadata is the only path
```

One narrow exception accepts same-line-metadata-only color: **edges** on cycle and boxes-and-lines (no trailing-token slot on edges; see _What an edge carries_).

**Accepted tradeoffs**:

- **No typo diagnostics**: `Done grren` is a 2-word label with no color, no warning.
- **Case-sensitivity is the escape hatch**: `Red`, `Yellow`, `Green` stay as labels.
- **Edge color** is read on cycle and boxes-and-lines edges only (see _What an edge carries_). Sankey and arc links take a color word before the value (`A -> B red 3500`).
- **Data rows take the color before the values**: `North red 1500`, `Q1 green 3 4`. A color after them (`North 1500 red`) is `E_UNRECOGNIZED_LINE`, and the row is not drawn.
- **11-name palette is a frozen public contract**: adding a 12th color is itself a breaking change.

#### 1.5.1 Treatments on tag values — `bold`, `faded`, `struck`, `dashed`

A tag value can carry a **treatment**: a lowercase word that changes how the value draws, so a difference still reads without colour (print, greyscale, another group active). Write treatments just **before** the colour; the colour stays the last token. More than one is allowed.

```
tag Change as ch
  Same gray
  Added bold green           // value=Added, treatments=[bold], color=green
  Removed struck faded red   // value=Removed, treatments=[struck, faded], color=red
  Pending faded              // value=Pending, treatments=[faded], color auto-assigned (§1.3)
  Bold                       // value=Bold — a one-word line is always the label
```

| Word     | Channel         | Draws                                             |
| -------- | --------------- | ------------------------------------------------- |
| `bold`   | weight          | the element and its label heavier                 |
| `faded`  | opacity         | the element and its label at reduced opacity      |
| `struck` | text decoration | a line through the label                          |
| `dashed` | line pattern    | the element's line dashed (no chart draws it yet) |

- **Cut order**: the trailing colour is peeled first (§1.5), then treatment words off the end of what is left, right to left. Words keep source order; a repeated word counts once.
- **Colour is optional**: `Added bold` keeps `bold` and gets an auto-assigned colour.
- **Capitalise to escape**: only the lowercase words are treatments. `Bold green` is the value `Bold`; `Not bold` is the value `Not` with `bold`.
- **Treatment after the colour hides the colour**: `Late red struck` is the value `Late red` with `struck` and an auto colour. Write `Late struck red`.
- **Each chart declares the words it draws.** A word the chart does not draw is still peeled off the name and warns `W_TAG_TREATMENT_NOT_DRAWN` (never an error); the value keeps its other treatments and its colour.
- **Only the active group draws.** Under another group, or `active-tag none`, the elements draw plain. To open with the treatments showing, make their group active (`active-tag <Group>`).
- **The legend entry wears the treatments**: a `bold` value's label is bold, `struck` struck, `faded` faded.

**Which charts draw treatments.** A treatment draws on a chart's nodes, cards or bars, never on its edges, and only while its group is active. A chart refuses a word that clashes with a line style it already draws: the parser warns, drops the word from the value's name, and keeps the other treatments. `faded` draws the shape's contents at 45% opacity.

| Chart           | Accepts                 | Refuses (reason)                                | Notes                                                                   |
| --------------- | ----------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| sequence (§3.8) | `bold` `faded` `struck` | `dashed` (dashes mean a reply or async message) | messages                                                                |
| boxes-and-lines | all four                | none                                            | `dashed` = proposed, `faded` = retiring                                 |
| infra           | `bold` `faded` `struck` | `dashed` (dashed border = open circuit breaker) | `faded` = proposed or retiring                                          |
| C4              | `bold` `faded` `struck` | `dashed` (dashed border = external element)     | `faded` = proposed or retiring                                          |
| kanban          | all four                | none                                            | `struck` = cancelled card                                               |
| gantt           | all four                | none                                            | `faded` = tentative task; a milestone fades its fill and outline        |
| timeline        | all four                | none                                            | `faded` = tentative event                                               |
| org             | `bold` `faded` `struck` | `dashed` (dashed card = team)                   | open role = `faded`                                                     |
| ER              | all four                | none                                            | tags sit on tables, not columns: `struck` strikes a whole dropped table |
| state           | all four                | none                                            | deprecated state = `struck` or `faded`                                  |

`bold` doubles the border width (the label too, where the chart does not already draw it bold). `struck` draws a line through the label. `dashed` draws the border dashed. Every other chart that reads tag groups (mindmap, cycle, PERT, sitemap, swimlane, family, treemap and the rest) draws no treatment: it peels the word off the value's name and warns `W_TAG_TREATMENT_NOT_DRAWN`, so `Old struck red` is the value `Old`. Capitalize the word (`Old Struck red`) to keep it in the name.

### 1.6 Indentation

- Spaces or tabs (1 tab = 4 spaces)
- Determines hierarchy and block scope

### 1.7 Groups / Containers

```
[Group Name]
[Group Name] color
[Group Name] key: value
```

- Bracket-enclosed name
- **A colour word after `]` colours the group, on every chart type** with
  `[Group]` lines. Order: `[Group] blue t: X collapsed` — colour, metadata,
  then the flag. A tag value wins while its tag group is active; the colour
  word applies otherwise and never enters the legend. A wrong colour
  (`[Group] crimson`) warns `W_INVALID_COLOR` and the line stays a group.
  Inside the brackets is name text: `[Admin red]` is named "Admin red"
- Optional same-line metadata (outside brackets)
- Indented content below belongs to the group
- **A group is referenced with the sigil it is declared with.** A `[Group]`
  is referenced in brackets: `-> [Backend]`, `[Backend].Deploy`,
  `era [Build] -> [Build]`. A swimlane `lane` is declared bare, so it is
  referenced bare: `Harbor.Inspect`. A bare `Backend.Deploy` on gantt or
  timeline is an error naming `[Backend].Deploy`
- **A tag value on the group line colors the group's own frame**, and cascades
  to its children: `[Backend] s: Red`. Supported on boxes-and-lines, infra, c4,
  state, pert, kanban, gantt, sequence, org and block. Two rules: a
  group never picks up the tag group's first-value default (an untagged group
  stays neutral grey), and a value the tag group does not recognize leaves it
  neutral rather than painting a fallback shade.
- **Nesting is one rule.** Groups nest **4 deep** on boxes-and-lines, gantt,
  org (containers), sequence and sitemap; a fifth level warns
  `W_GROUP_TOO_DEEP` and its members join the group above. Groups do **not**
  nest on state, pert, event-line (eras), kanban (columns) and infra: an
  indented `[Inner]` warns `W_GROUP_NESTING_UNSUPPORTED` and its members join
  the outer group.

### 1.8 Boolean Options

```
option-name          // on
no-option-name       // off
```

- Bare keyword = on; `no-` prefix = off
- Must appear before diagram content (an option after content still applies, with a warning; `palette`, `subtitle`, `footnote` and `size` may go anywhere)
- **Option words are lowercase, on every chart type.** `Direction-lr`, `DIRECTION-LR`, `No-legend` or `Hide` is not the option: the line is read like any other, so it becomes a node, a row or an unknown line. So an org chart can hold a person named `Hide`. The chart-type word on line 1 matches in any case.

**A bad line gets one outcome on every chart type** (spec §26.9). An unrecognized line, an unsupported arrow (`A => B`) and an unclosed `[` are **errors**, so the chart does not draw. A misspelt option or metadata key, and a colour outside the 11 names are **warnings**, so the chart draws without them. An option after content is a **warning** too, but it is still applied. A misspelt option in the header (`no-legnd`) is ignored with one warning on every chart type, naming the nearest option. A misspelt metadata key (`Gate descripton: x`) gets one warning naming the nearest key. A `word:` near no key stays in the name with the same warning; quote the name to keep a colon in it. Some chart types still report the other mistakes differently until they are converted.

A diagnostic code's prefix names its severity: `E_` is an error, `W_` and `I_` are warnings. Every bad colour, hex included, is the warning `W_INVALID_COLOR`. A colour-shaped word after a name (`Scout crimson`, `Done(green)`) stays in the name and gets the same warning; an ordinary word there is just part of the name.

**Cross-cutting boolean directives** (recognized in every chart type that has the corresponding rendering surface):

| Directive      | Effect                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| `fill-tint`    | The default, spelled explicitly — shapes get the canonical 25% tint fill with a solid intent-color outline |
| `fill-solid`   | Render nodes/bars at full intent saturation instead of the canonical 25% tint                              |
| `fill-outline` | No fill — shapes take the theme background fill; the intent color is carried entirely by the outline       |

The three `fill-*` words are one family: the last one wins. **Exempt types** warn `W_UNKNOWN_DIRECTIVE` on each and ignore it, because their fill is data or they have no tinted shape: `map`, `infra`, `tech-radar`, `comparison`, `dot`, `slope`, `version-control`, `wordcloud`, `whiteboard` (each shape's own `fill:` key) and `live-link`. `function` (the area fill) and `sankey` read `fill-tint` and `fill-solid` but warn on `fill-outline`, because a hollow area or ribbon erases the chart. Every other type reads all three.
| `no-title` | Hide the diagram banner title in the rendered output (does not mutate the parsed model) |
| `no-legend` | Hide the legend and collapse the vertical band reserved for it — accepted by **every** chart type that renders a legend |

`no-legend` is universal: any chart that draws a legend suppresses it, including the data charts (multi-series `bar` / `line` / `radar`, `scatter`, `function`) whose legend was previously always shown, and the tag-legend charts (`sequence`, `kanban`, `timeline`, `org`, `c4`, `gantt`, `er`, `state`, …). Charts that render no legend at all accept the token as a harmless no-op, so authors never have to remember which types honour it.

Examples: `no-legend` (universal), `no-title` (all chart types with a banner title), `no-value` (boxes-and-lines, treemap, and the data-chart label family).

**`direction-*` and `orientation-*` mean one thing each** (spec §1.9). `direction-lr` / `direction-tb` say which way a laid-out chart flows (flowchart, org, state, swimlane, clock panels and the rest); there is no other `direction-` word. `orientation-horizontal` / `orientation-vertical` flip the axes of a cartesian chart (bar, boxplot, waterfall, calendar `layout months`), and are the only spelling of that flip. A rotation sense or a good-or-bad reading takes its own word: cycle `counterclockwise`, waterfall `lower-better`, dot `connector change`.

**Picking one of several modes.** Each kind of choice has one form (spec §1.9, decision #99):

| Kind of choice                                                                                                         | Form                                                                                   | Examples                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two or three choices that several chart types share                                                                    | a family of bare words, `key-choice`; the last one wins                                | `direction-lr` / `direction-tb`, the `fill-*` family, `legend-box` / `legend-pill`, `orientation-horizontal` / `orientation-vertical`             |
| A different drawing of the chart (another named chart form), or one setting that is not the default                    | one bare word that names it; several drawings are several words, and the last one wins | `radial`, `sunburst`, `icicle`, `gauge`, `chord`, `analog`, `waffle`, `lollipop`, `inverted`, `lower-better`, `time-24`, `no-activations`         |
| Anything else: one chart type's own set of choices, a key that several chart types share, or a value from a larger set | `key value`, with no colon                                                             | `rotate mixed`, `sort gap`, `layout months`, `align left`, `scale diverging`, `stack 100%`, `maps google`, `week-start monday`, `notation labels` |

A two-state option is never `key on` / `key off`: write the bare word, or `no-` and the word for off.

### 1.9 In-Arrow Message Labels

An **in-arrow label** is the text embedded inside an arrow between the opening delimiter and the arrow token, as in `A -label-> B`.

```
A -label-> B
 ^ ^---^ ^^
 | |     ||
 | |     |+- destination id
 | |     +- arrow token
 | +- label text (plain, no markdown)
 +- opening delimiter (matches arrow type)
```

**Where an edge's label goes.** Each chart type that labels an edge has one form:

| Label form                                                                                             | Chart types                                                                           |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| In the arrow: `A -label-> B` (and `~label~>` where the type has `~>`)                                  | sequence, flowchart, state, infra, c4, boxes-and-lines, sitemap, swimlane, cycle, map |
| Between the cardinalities: `1-label-* B`                                                               | er                                                                                    |
| After a colon: `--\|> Vessel : extends`                                                                | class                                                                                 |
| None: the arrow's slot holds a dependency, not text (lag `-3w->`, lead `--2w->`; pert also `-SS+2d->`) | gantt, timeline, pert                                                                 |

Class reads no in-arrow label: `-uses-> Port` is `E_UNSUPPORTED_ARROW`; write `-> Port : uses`.

On gantt, timeline and pert, other text in the slot (`-blocks->`, or `-SS+2d->` on gantt) is the error `E_INVALID_DEPENDENCY`, and the line is not read.

#### Cheat sheet

```
// happy-path: labels are plain text with punctuation allowed
A -location[]-> B          // label = "location[]"
A -a[b]c-> B                // label = "a[b]c"
A -{json}-> B               // label = "{json}"

// unicode: all scripts and emoji preserved verbatim
A -café-> B
A -日本語-> B
A -🎉-> B

// punctuation is literal — no markdown interpretation
A -(parenthetical)-> B      // label = "(parenthetical)"
A -*emphasis*-> B           // label = "*emphasis*"       (NOT bold)
A -`code`-> B               // label = "`code`"           (NOT a code span)

// forbidden: -> and ~> substrings inside a label
A -uses -> chain-> B        // ERROR (E_ARROW_SUBSTRING_IN_LABEL)
// migration: move the label to the post-colon form
A -> B: uses -> chain       // works for charts that accept post-colon labels

// migration from pre-gauntlet (legacy) syntax
A -Makes calls [HTTP]-> B   // label is now the FULL "Makes calls [HTTP]"
A -Makes calls-> B tech: HTTP   // preferred: technology on target metadata
```

#### Character-set contract

- **Allowed**: any Unicode codepoint except the forbidden list below. Brackets `[] {} ()`, the `|` character, quotes `"' `, backticks, punctuation, digits, emoji, ZWJ sequences, combining marks — all pass through as literal characters.
- **Forbidden substrings**: `->` and `~>`. These terminate the arrow. If you need them inside a label, use the post-colon form (`A -> B: uses -> to chain`) on chart types that support it; there is no escape mechanism.
- **Forbidden characters**: C0 control characters U+0000–U+001F except U+0009 (tab), and U+007F (DEL). Silent renderer breakage and log-injection surface — no legitimate use case.
- **Whitespace**: leading and trailing whitespace is trimmed; internal whitespace runs (including tabs, non-breaking spaces, and zero-width spaces) are **preserved**, never collapsed.
- **Plain text only**: no markdown interpretation. `*foo*` renders as `*foo*`, not italicized. `[label](url)` renders as literal `[label](url)`, not a hyperlink. Clickable URLs belong in notes, not in in-arrow labels.
- **HTML-safe**: all renderers emit label text as a DOM text node. `<script>alert(1)</script>` renders as literal text — the entire label is a sequence of codepoints, not a markup fragment.

#### What an edge carries

An edge reads only the keys below. Any other `key:` after an edge's target is warning `W_EDGE_METADATA`: the edge is still drawn to its real target and the key is dropped. A trailing color word is never edge color: `A -(red)-> B` is a label with text `(red)`.

| Chart type                              | Keys after the target                          | Tags after the target       |
| --------------------------------------- | ---------------------------------------------- | --------------------------- |
| cycle                                   | `color:`, `width:`, `description:`             | no                          |
| boxes-and-lines                         | `color:`                                       | yes                         |
| map                                     | `width:`                                       | yes                         |
| infra                                   | `split:`, `fanout:`, `timeout-ms:`, `retries:` | no                          |
| c4                                      | `tech:` (alias `technology:`)                  | no                          |
| sequence                                | none                                           | yes (colours the arrow)     |
| state                                   | none                                           | yes (tags the target state) |
| flowchart, sitemap, er, ownership, pert | none                                           | no                          |

Not edge metadata: swimlane target metadata belongs to the target node; a class relationship's text after the colon is its label; a gantt arrow declares a task; on pert an activity's own key after an arrow keeps its forward-declaration error. Sankey and arc links take a color word after the target and before the value:

```
Sugar Plantations -> Tortuga Distillery red 3000    // link is colored red
```

A color after the value (`A -> B 3000 red`) is `E_UNRECOGNIZED_LINE`, whose fix names `A -> B red 3000`.

#### Migrating from pre-gauntlet syntax

One legacy form changed with this spec:

1. **C4 trailing `[technology]` sugar is removed.** A C4 arrow like `-Makes calls [HTTPS]-> API` used to extract `HTTPS` as the technology annotation. The full `Makes calls [HTTPS]` is now the label. Use the same-line metadata form for technology: `-Makes calls-> API tech: HTTPS`.

No code migration is required for in-arrow label character escaping — any label that was valid before remains valid, with one exception: if your label happened to contain the literal substring `->` or `~>`, the parser now rejects it with `E_ARROW_SUBSTRING_IN_LABEL`. Move those labels to the post-colon form.

#### Arrows each chart type reads

One table holds every arrow. An arrow means one thing on a chart type, and only the types in its row read it. The `~` family is type-specific: async, message flow, an arc, or an invisible layout line.

| Arrow (labelled form)                 | Meaning                                                                                       | Chart types               |
| ------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------- |
| `->` (`-label->`)                     | a directed edge                                                                               | every edge type except er |
| `~>` (`~label~>`)                     | an asynchronous call, drawn dashed (on infra, wiggly with a Fan-Out badge)                    | sequence, infra, c4       |
| `~>`                                  | a message flow between two pools; inside one pool it is `E_SWIMLANE_MESSAGE_SAME_POOL`        | swimlane                  |
| `~>` (`~label~>`)                     | the same directed edge, drawn as an arc                                                       | map                       |
| `<->` (`<-label->`)                   | one edge with a head at each end                                                              | boxes-and-lines           |
| `--` (`-label-`)                      | an undirected edge                                                                            | map; sankey (`--` only)   |
| `~~` (`~label~`)                      | an undirected edge, drawn as an arc                                                           | map                       |
| `~~`                                  | an invisible line that ranks two boxes, never drawn                                           | boxes-and-lines           |
| `--\|>`, `..\|>`, `*--`, `o--`, `..>` | inheritance, implementation, composition, aggregation, dependency (indented under the source) | class                     |
| `1-*`, `?-1` (`1-label-*`)            | a relationship with its cardinality at each end (indented under the source table)             | er                        |

Any other arrow is the error `E_UNSUPPORTED_ARROW`, which names the arrows the type reads: `=>`, `<~>`, `<->` off boxes-and-lines, `~>` off the types above, on the graph types (including class and er) a left arrow (`<-`, `<-label-`) or a `--` or `..` between two names, and on er any `->`. The chart reads the line as `->`, so nothing else is reported on it. Arrows point left to right; a two-way edge is two edges. A token inside quotes, a `key: value` value or a free-text line is text; on class and er an indented line is checked only when it starts with the token. Borrowed arrows (`-->`, `==>`, `-.->`) keep `W_BORROWED_ARROW`.

#### Flat and chained arrows

| Chart types                                 | Flat `A -> B`                | Chained `A -> B -> C`     |
| ------------------------------------------- | ---------------------------- | ------------------------- |
| flowchart, state, boxes-and-lines, swimlane | legal                        | legal: one edge per arrow |
| sequence                                    | legal: every message is flat | error `E_CHAINED_ARROWS`  |
| sitemap, pert, cycle, infra, c4, gantt      | error `E_FLAT_ARROW`         | error `E_CHAINED_ARROWS`  |
| er (`a 1--* b`), class (`A --\|> B`)        | error `E_FLAT_ARROW`         | error `E_CHAINED_ARROWS`  |

`E_FLAT_ARROW`: write the source on its own line and indent the arrow under it. `E_CHAINED_ARROWS`: put each arrow on its own line. Either way the line is not drawn, and no node named `A -> B` is made.

#### An arrow to a name that is never declared

| Chart types                                                                     | `A -> Ghost`, `Ghost` declared nowhere                        |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| flowchart, state, boxes-and-lines, class, er, infra, sequence, sankey, arc, map | the arrow creates `Ghost` as a node                           |
| sitemap, cycle, c4, gantt, timeline, pert, swimlane, ownership                  | error `E_UNDECLARED_TARGET`, naming the nearest declared name |

On the second row, declare every target on its own line, before or after the arrow. Gantt's and timeline's `-> Ghost 3d` declares the task inline; pert declares an activity only on its own line (`ghost 1 2 4`). A swimlane creates a delimited target (`(…)`, `<…>`, `[[…]]`), never a bare task.

#### A name declared twice

| Chart types                                                    | `API` declared, then `api` declared again                                        |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| flowchart, state, boxes-and-lines, class, er, infra, sequence  | the same node; metadata and edges merge; `I_NAME_MERGED` if the spelling differs |
| sitemap, cycle, c4, gantt, timeline, pert, swimlane, ownership | error `E_DUPLICATE_NAME`, naming the line of the first declaration               |
| every other type (org, kanban, mindmap, …)                     | two separate items; nothing finds a node by name                                 |

Names match ignoring case and spacing (§2.1). On the second row a name is declared once in its scope: a swimlane lane, a gantt or timeline group, else the file. A mention that declares nothing is a reference and is legal: an arrow target, or a pert source line with no estimate. Data-chart rows (bar categories, pie slices) and swot or pestle sections keep their own codes.

### 1.10 The Palette Line

`palette` works on **every** chart type and is rare: most diagrams never carry one and take the palette of wherever they are shown. It goes at the **bottom** of the file. The line is lifted out before the chart is parsed, so it never becomes a node, task or row. Lowercase only — `Palette 70` stays a data row.

```
palette nord          // a built-in palette, in the reader's own light/dark
palette nord dark     // a built-in, pinned to dark (or light)
```

Built-in palettes: `atlas`, `blueprint`, `broadsheet`, `catppuccin`, `nord`, `slate`, `tidewater`, `tokyo-night`.

A palette of your own is an indented block — the same content as a desktop theme file. Each `light` / `dark` section holds the twelve role keys and a `colors` section with the eleven colour names; a block with only one section is that mode only. **Hex is allowed inside this block and nowhere else.**

```
palette Dracula
  dark
    bg #282a36
    surface #343746
    overlay #44475a
    border #6272a4
    text #f8f8f2
    text-muted #bfbfbf
    text-on-fill-light #f8f8f2
    text-on-fill-dark #282a36
    primary #bd93f9
    secondary #8be9fd
    accent #ff79c6
    destructive #ff5555
    colors
      red #ff5555
      orange #ffb86c
      yellow #f1fa8c
      green #50fa7b
      blue #6272a4
      purple #bd93f9
      teal #8be9fd
      cyan #8be9fd
      gray #6272a4
      black #21222c
      white #f8f8f2
```

A block must have every key, hex only, text readable on its fills, and a name that is not a built-in. One that fails is not drawn: the diagram uses the next palette down, with a warning on the line at fault. An unknown name warns the same way.

**Who wins**, highest first: an explicit choice where the diagram is shown (a fence `palette=` attribute, `--palette` on the command line), then the file's palette, then the site's or app's own setting, then Slate. `theme` is retired — the mode word on the palette line does its job.

### 1.11 Line Breaks in Description and Note Bodies

A line break in the source is **not** a line break in the drawing. Consecutive body lines join into one paragraph and re-wrap to fit the card, so you can break prose wherever is comfortable in the editor. Two things keep a break:

- **A blank line** starts a new paragraph, with a gap above it.
- **A trailing `\`** breaks the line without starting a new paragraph (markdown's hard break).

A `- ` line always starts its own bullet. A plain line straight after a bullet continues that bullet; a blank line returns to prose.

```
2026-09-28 67.10.0 deployed
  *9:00 AM* \
  Existing refresh code already deletes opted-out cards.
```

Without the `\`, the time and the sentence join into one line: `9:00 AM Existing refresh code…`.

This applies to event-line descriptions, pyramid, ring and cycle descriptions, boxes-and-lines descriptions, and multi-line note bodies (sequence, flowchart, state, class, ER, journey-map, countdown).

### 1.12 Chart Frame — Subtitle, Footnote

A published chart stacks a title, a subtitle (deck), the chart, then a footnote, in **every chart type**. `subtitle` takes its text on the same line. `footnote` takes a markdown body: text on the keyword line, indented lines below it, or both.

```
bar Revenue by region
subtitle Fiscal 2025, in millions of dollars

North 120
South 95

footnote
  - Figures are unaudited.
  - EMEA includes the Gulf states.

  **Source:** Company annual report

  *Chart: Jane Doe*
```

| Directive                         | Drawn                                                                                                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subtitle <text>`                 | Under the title, smaller than it and larger than body text; wraps to two lines                                                                                                      |
| `footnote [text]` + indented body | Under the chart. Description-body rules: paragraphs reflow, a blank line starts a new one, `- ` is a bullet, inline markdown draws. Never cut: a long footer makes the chart taller |

- There is no `source` or `byline` keyword. Write a source or a credit as a paragraph of the footnote: `**Source:** …`, `*Chart: …*`. Put a blank line above it, or it joins the paragraph before it. A one-line footer is `footnote Source: Company annual report`.
- Type scale, the same in every chart: title 20 > subtitle 15 > body 13 > footer 11.
- The title is 20 bold on one baseline in every chart, except the titles of `goal`, `countdown`, `body`, `clock` and `qr`, which are part of their own design. A chart that sizes itself grows by the frame; at a size the caller sets, the drawing shrinks to make room. The footer sits under the drawing, not at the far edge of a larger canvas.
- **Left by default.** The title, subtitle, legend and footer line up on the drawing's own left edge, at least 20 in from the canvas edge. A title wider than the drawing slides inward to stay on the canvas. Move them with `left`, `center` or `right`:

| Directive               | Moves                                                              |
| ----------------------- | ------------------------------------------------------------------ |
| `align <edge>`          | The title, subtitle, legend and footer together                    |
| `title-align <edge>`    | The title; the subtitle follows it unless `subtitle-align` says so |
| `subtitle-align <edge>` | The subtitle                                                       |
| `legend-align <edge>`   | The legend's rows                                                  |
| `footer-align <edge>`   | The footnote                                                       |

- A part's own directive wins over `align`. Any other value warns and the line is ignored. On `goal`, `countdown`, `body`, `clock` and `qr`, `align` and `title-align` warn and are ignored. `legend-inline` keeps its title-left, legend-right row.
- An exported legend is a plain key. `legend-box` draws a hairline box round it; `legend-pill` a faint rounded band behind it. The app's interactive legend is unchanged.
- The keyword is lowercase and starts the line, anywhere in the file (a footer usually goes last). The body is every indented or blank line after it, up to the next line that starts in column 1. A node named `Footnote` (capitalised) stays content, and `footnote -> Grid 5` stays a flow.
- The footer note is `footnote`, never `note`: `note` is the note-card element in boxes-and-lines, class, countdown, er, flowchart, goal, sequence, state, swimlane, version-control and whiteboard.
- One footnote per chart: a second `footnote` warns and is drawn as a new paragraph of the first. A second `subtitle` warns and the last one is used. A directive with no text warns and draws nothing.
- **Chart types:** all of them. `map` draws the subtitle in its title banner and the footer under the map (it has no `caption`); `pert` draws an authored `subtitle` in place of its project summary line, which fills the subtitle slot otherwise. `live-link` is a pointer to a diagram shown on the web, not a chart, and takes no frame.

### 1.13 Emphasis — `highlight`

`highlight` keeps the named elements at full strength and recedes everything else, so one item stands out against the rest. On the data charts — `bar`, `line`, `pie`, `scatter` and `slope` — it sits **indented under the row it lights**, so it never repeats the name:

```
bar Treasure Hauls by Port

Port Royal 850
Tortuga 620
Nassau 1100
  highlight
Havana 400
```

On a `line`, and for a series on a `stack` or `group` bar, it sits under the series name in an indented `series` / `stack` / `group` block. On `scatter` it sits under a point, or under a `[Group]` header to light the whole group. Every other chart type takes `highlight <Name>` as a chart-level line, anywhere in the file:

```
sankey Rum Supply
highlight Barrel Aging
```

| Chart type                                       | What a name matches                                        | What recedes                                                                                         |
| ------------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `bar`                                            | a category; on a `stack` or `group` bar, also a series     | every other bar or segment and its value label                                                       |
| `line`                                           | a series                                                   | every other series: its line, area, points and value labels                                          |
| `pie`                                            | a slice                                                    | every other slice, its leader line and its label                                                     |
| `scatter`                                        | a point, or a category                                     | every other point, its label and its leader line                                                     |
| `slope`                                          | a series                                                   | every other series: its line, points and labels                                                      |
| `treemap`                                        | a node; a branch keeps everything inside it                | every other cell with its label, including the branches that hold a named node                       |
| `sankey`                                         | a node                                                     | everything outside the node's upstream and downstream flow; `dim` is also accepted                   |
| `family`                                         | a person                                                   | everyone outside that person's bloodline (§13AA)                                                     |
| `boxes-and-lines`, `infra`, `flowchart`, `state` | a node, or a path written as an arrow chain                | every node, edge and label off the named nodes and path                                              |
| `sequence`                                       | a participant, or a chain of messages                      | every other participant, lifeline and message; a named participant keeps every message to or from it |
| `org`                                            | a node; it keeps its whole branch                          | everything outside the named branches                                                                |
| `mindmap`                                        | a node; it keeps its whole branch and its path to the root | everything off that path and outside the named branches                                              |

- **Story view.** The named elements are drawn in their own colour, solid. Everything else turns one neutral grey (the palette's `gray` mixed toward the background), and receded legend entries turn grey too. The grey is baked in, so PNG and SVG exports match the preview. A file without a `highlight` line draws as before.
- **A path is an arrow chain, written with the diagram's own arrows:** `highlight Edge -> API -> Cache` lights those nodes and the links between them, and nothing else. One link is `highlight Search -> Signup`; a labelled edge uses its label form, `highlight OK? -no-> Pay`. A chain whose link the diagram lacks warns and names it (`highlight names a link this diagram does not have: A -> B`); on `sankey` the warning says _flow_. On `sankey` a chain isolates exactly those flows, where a plain node name lights its whole upstream and downstream.
- On diagrams (`boxes-and-lines` through `mindmap` above), a name that matches nothing warns: `highlight names nothing in this diagram: X`.
- **A colour paints the subject.** Under a row: `highlight orange`; anything else after `highlight` there warns. On a chart-level line: `highlight Nassau orange` — the colour word is read only when the names as written match nothing, so an element called `Agent Orange` still matches whole.
- **Several elements:** under rows, a `highlight` under each. On a chart-level line, names take a comma on every chart type except `family`: `highlight Barrel Aging, Spoilage`. Without a comma the whole argument is ONE name.
- **The old form warns.** On the data charts a chart-level `highlight Nassau` draws nothing and warns with the indented form to write instead.
- On those, matching ignores case and extra spaces. A name that matches nothing is ignored; when no name matches, nothing recedes.
- On a stacked or grouped bar, a segment stays lit when its category OR its series is named. On a `scatter`, a point stays lit when its name OR its category is named.
- On a `treemap`, a block that `depth` collapses stays lit when a named node is inside it.
- The keyword is lowercase on every chart type, so a category or node named `Highlight Reel` (capitalised) stays data.
- `dim <Name>` (recede only the named elements) exists on `sankey` alone. It fades them in place at reduced opacity and keeps their colour. On every other chart type a lowercase `dim` line warns `dim is not supported on <type> yet` and draws nothing; write `Dim` with a capital D for content.
- **Per export, without editing the file:** `dgmo chart.dgmo --highlight EMEA`, a docs code block's `highlight="EMEA"` attribute, or the AI tools' render `highlight` parameter. Each names the elements and replaces the file's own `highlight` lines (indented ones too) rather than adding to them, and `none` clears them.
- Other chart types do not take `highlight` yet: the line warns `highlight is not supported on <type> yet` and draws nothing.

### 1.14 Annotations — `marker`, `band`, `era` and `note`

Annotations mark a data chart, on `bar`, `line`, `scatter` and `slope`. A value-axis `marker`, a `band` and an `era` are chart-level lines, anywhere in the file. A `note` and a category `marker` belong to one row, so they sit **indented under that row** and never repeat its name:

```
bar Treasure Hauls by Port
marker 900 Quota
band 400..600 Usual haul green

Port Royal 850
Tortuga 620
Nassau 1100
  note Record haul after the Spanish fleet ran aground
    **Hurricane season** wrecked the *Plate Fleet*
Havana 400
  marker Raid red
```

| Directive                            | Where                                    | What it draws                                                                                                                           |
| ------------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `marker <value> [label] [color]`     | its own line — bar, line, scatter, slope | a dashed line across the plot at a value-axis position, over the data, its label at its far end                                         |
| `marker [label] [color]`             | under a row — bar, line                  | a dashed line at that row's category, its label at its top                                                                              |
| `marker <period> [label] [color]`    | its own line — slope                     | a dashed line at a period                                                                                                               |
| `band <from>..<to> [label] [color]`  | its own line — bar, line, scatter, slope | a shaded value range behind the data; its label sits in a clear spot over the data                                                      |
| `era <from> -> <to> [label] [color]` | its own line — bar, line                 | a shaded span of categories on the ordered axis                                                                                         |
| `projected [label]`                  | under a row — line                       | every series solid up to that row, dotted after it; a light tint over the projected stretch, the label (default `Projected`) at the cut |
| `note [text]`                        | under a row — bar, line, scatter, slope  | the text in clear plot space; above a column, or past a bar's end; on a line a dot and callout; elsewhere a ring and leader             |

- **The label is the rest of the line.** A trailing colour word (§1.5) colours the mark; without one a `marker` takes the text colour and a `band` a muted tint. Quote the label to keep a final colour word as text: `marker 50 "Code red"`.
- **Which axis a `marker` sits on.** On its own line, a number is a value-axis position (`marker y 50` says so outright). Under a row, it marks that row's category — so numeric categories (years) need no axis word. On `scatter` both axes are numeric: `marker 50` is y, `marker x 5` is x, and `band x 2..4` shades an x range. On `bar` and `line` a category marker on its own line (`marker Nassau Raid`) is the old form: it warns and shows the indented one.
- **The value axis reaches every annotation.** A `marker` or `band` beyond the data widens the axis to include it, on a log axis too. When the `y-axis` range fixes an end, a `marker` past it is not drawn and a `band` is cut at it. On a log axis a value at or below 0 is not drawn.
- On a horizontal bar the value axis runs across, so a value `marker` is vertical and a `band` is a column.
- On a dual-axis `line`, annotations sit on the left axis.
- **`projected` splits a line into actual and forecast** (#2672). Put it under the row where the forecast starts: every series is solid up to that row and dotted after it, with no gap at the join. Points up to the row are filled, later ones hollow. One per chart; `line` only.

```
line Revenue forecast
series Revenue blue, Costs orange

2024 19 14
2025 24 17
2026 28 19
  projected Estimated
2027 33 21
2028 38 23
```

- **A `note` marks the row it sits under.** On a single series that is the whole address: the bar, the point, the scatter point. A row of several series (a multi-series `line`, a `stack` or `group` bar) says which one first: `note APAC Frankfurt opens`. On `slope` a row is a series, so the note starts with its period: `note 2025 Overtakes Go`. Quote a multi-word name. Lines indented under the note continue its text, with inline markdown.
- **Every note is drawn.** Over a column it stands above the bar and its value, with room reserved over the plot; past a horizontal bar's end it stands to the right. On lines and points it takes clear space with a leader, and the side margin only when the plot has none. On `line` a note is a quiet callout: a small dot on the point, a grey hairline leader ending in a short tick, and a **bold headline** over a muted description. The text splits at its first `·`, else its first colon followed by a space (`v1.0 · public launch`, `Launch: beta opens`); text with neither is all headline. A callout with no room for two rows sets them on one. On `scatter` and `slope` a note keeps its ring and plain text. A point value under a note yields to it. Notes stay full strength under `highlight`. `no-notes` hides them all.
- **On a faceted `line`, notes are ticks and one list** (#2491). No note touches a panel's plot: each is a small numbered square under its panel's x axis, joined to its date by a hairline. Numbers run across the chart, panel by panel, in the series colour. The text goes to one notes list under the grid, above the chart `footnote`; every panel is the same height, and the grid makes room for the list rather than growing past a requested size. The `note` line is the bold headline; lines indented under it are a body laid out like a `footnote` (reflowed, `•` bullets, bold, italic, code, links), drawn in full. Hovering a tick shows a dashed rule, a ring on the point and the note; a static export draws the same layout without the hover. A list taller than the chart warns `W_NOTES_TALLER_THAN_CHART`: shorten the notes or move the detail into the `footnote`.

```dgmo
line Download Size
facet
series
  Library
  App

2026-02 1.5 10.5
2026-03 6.0 10.5
  note Library v0.2.11 · jsdom bundled in
    Install size went from **1.6 MB** to 6.0 MB overnight.
2026-04 1.9 10.6
```

- **A note that misses warns.** A note under something that is not a row, a multi-series note that names no series, and a slope note that names no period draw nothing. The old chart-level `note <datum> …` is the error `E_NOTE_NOT_INDENTED` and shows the indented form.
- Several of each are allowed. On any other chart type the directive is ignored with a warning.

### 1.15 Output Size — `--width` and `--height`

A caller can ask for a canvas size: `--width` and `--height` on the CLI, `width` and `height` in `render()`'s options. On the CLI a size is a number of pixels (`1200`, `1200px`) or a physical size (`89mm`, `3.5in`), which becomes canvas pixels at `--dpi` (default 96).

- **A width alone** is a maximum for chart types that fit their content to it. A chart type that lays out from its own nodes is as wide as its content needs; when that is wider than the width asked for, `W_CANVAS_WIDTH_IGNORED` says so.
- **A width with a height is an exact canvas** — the SVG, the PNG at `--scale 1` and the PDF page come back at exactly that size — for these chart types only, which lay out onto the canvas they are given:

  <!-- exact-size-types:start -->

  `bar`, `arc chord`, `boxplot`, `cycle`, `dot`, `funnel`, `function`, `heatmap`, `histogram`, `line`, `pie`, `polar-area`, `pyramid`, `qr`, `quadrant`, `radar`, `ring`, `sankey`, `scatter`, `slope`, `tech-radar`, `treemap`, `venn`, `waterfall`, `wordcloud`

  <!-- exact-size-types:end -->

- **Every other chart type sizes itself from its content** and stays tight to it: it is never padded with background to reach the box. A `map` takes the width and sets its height from the projection. When the height that comes out is not the one asked for, `W_CANVAS_HEIGHT_IGNORED` says so.

**In the file — `size` and `aspect`.** A file can carry its own canvas on one line anywhere, like `palette`:

```
pie Crew Share
size 1000x600

Deckhands 40
Gunners 25
```

- `size WxH` — two whole numbers joined by a lowercase `x`, no spaces (`size 1200x675`). Same as `--width 1200 --height 675`.
- `aspect W:H` — a ratio (`aspect 16:9`); height is `round(width * H / W)`, width is the caller's or 1200 (`EXPORT_WIDTH`). `aspect 16:9` alone draws 1200x675.
- One line only: `size` and `aspect` together, a second line, or a malformed value is `E_CANVAS_SIZE_INVALID`. No presets (`slide`, `social`, `column` are not values).
- A caller's `--width` / `--height` beats the file's, one dimension at a time: with `size 1000x600`, `--width 800` gives 800x600.
- `size` is the canvas on every chart type. A wordcloud's word-size range is `word-size <min> <max>` (§17.2).
- The exact-size chart types above still apply; others size from content.

### 1.16 Math in Text — `$…$`

Any text on any chart type but `qr`, whose text must reach the scanner as written — labels, notes, descriptions, titles — may hold `$…$` math. It becomes plain Unicode before parsing: `$O(10^4)$` → `O(10⁴)`, `$\log_2 n$` → `log₂ n`, `$a \times b$` → `a × b`, `$\alpha \le \beta$` → `α ≤ β`, `$90^\circ$` → `90°`.

- Supported: `^x` / `^{…}` superscript (digits, `+ - = ( )`, lowercase letters but `q`), `_x` / `_{…}` subscript (digits, `+ - = ( )`, `aehijklmnoprstuvx`), Greek letters, `\times \cdot \div \pm \le \ge \ne \approx \infty \sum \int \sqrt \partial \to \Rightarrow \ldots`, and `\log \sin \max`-style names.
- A span opens on a `$` not followed by a space and closes on a `$` not preceded by a space or followed by a digit, and must contain `^`, `_` or `\` or be a one- or two-character variable (`$v$` → `v`). So `$5 to $10` stays money. Operators get a space each side; `\Delta x` → `Δx` as in LaTeX.
- NOT LaTeX: no `\frac`, matrices or layout. Such a span is drawn as typed with warning `W_MATH_UNSUPPORTED`. Typing the Unicode characters directly also works.

### 1.17 Line Breaks in Labels — `\n`

Type `\n` (a backslash and `n`) in any label to break it onto a new line: `[Set\nSail] -> [Open\nSea]`. It works in node, edge, message, group, lane, card, task, category and data labels on every chart type, and a box sized to its label grows to fit. A piece still too wide wraps as usual.

- Legend entries, hover text and tooltips show it as a space.
- Not read by class, infra, clock, map, calendar, countdown, histogram, qr, wordcloud or live-link, nor in the chart title, `subtitle` or `footnote`.
- A description body is not a label: it still continues a line with a trailing `\`, and draws `\n` as typed.

---

## 2. Universal Name Handling

DGMO uses one rule for entity names across every chart type. Names accept
spaces verbatim. Equality is forgiving — case-insensitive and
whitespace-collapsed. The first-seen casing/spacing wins for display.
Quoting is on-demand — required only when a name contains a reserved
character.

### 2.1 Pinned Algorithm

Two names are the same entity when they reduce to the same key under
this algorithm:

1. NFC normalize the input
2. Replace runs of Unicode whitespace with a single ASCII space
3. Trim leading/trailing whitespace
4. Case-fold via `toLocaleLowerCase('en-US')`

`Auth Service`, `auth service`, `AUTH\tSERVICE`, and `  auth   service  `
all normalize to `auth service`. The first declaration wins for the
display label. Subsequent re-declarations with a different casing or
spacing fold into the first and emit `I_NAME_MERGED` (warning).

### 2.2 Reserved Characters

A bare name holds any character except the reserved ones, on every chart
type: `3rd Party`, `R&D v2.0`, `Dr. Smith`, `C#/.NET`, `_internal`,
`café 日本` and a name that starts lowercase need no quotes. A bare name
does not start with `-` or `~`, which open an arrow line. The following
characters are reserved and require `"..."` quoting if you want them in
a name: `|` (reserved character), `:` (type/metadata separator), edge sigils
`-> <- ~> <~ -- ..`, shape brackets `[] () {} <>`, leading/trailing
whitespace.

There is no `"`-inside-`"` escape — names cannot contain a double
quote.

### 2.3 Examples

- `Auth Database is a database` — bare multi-word, no quoting needed
- `"first name" varchar` — quote when name contains a reserved char (the `:` ER type separator)
- `"Order | Items"` — quote the pipe
- `class "Customer Service"` — bare multi-word also accepts in class
- `Auth Server` then `auth server -hi-> DB` — message resolves via normalization to one participant

### 2.4 Migration: aka Removed

Sequence's `Name is a type aka Alias` modifier is removed. Use the
universal `as` postfix (§2A) for short-codes; UNH normalization
handles casing/spacing variants automatically. Encountering `aka`
in a participant declaration falls to the generic unexpected-line
warning (no dedicated code since 0.43.0).

### 2.5 Carve-Outs

These are intentionally outside the universal rule:

- D3 chart data rows (slope, quadrant) — labels are data, not entity names
- `import` directives in org and `import:` in C4 — values are file references
- Flowchart and state shape brackets `[]`, `()`, `{}`, `<>` — shape sigils, not name quoting

### 2.6 Error Codes

- `I_NAME_MERGED` (warning) — two source-distinct names normalize to the same key with different displayed forms
- A bare name with a reserved char, a sequence `aka`, and a removed sequence type keyword (`service`, `frontend`, `networking`, `gateway`, `external`) no longer carry dedicated codes (deleted 0.43.0): the reserved char and removed type keyword parse **silently**, `aka` falls to the generic unexpected-line warning

---

## 2A. Universal Aliases (`as` keyword)

A single postfix syntax — `Name as <alias>` — applies anywhere a name
appears across every chart type with named entities. Replaces prior
tag-shorthand and venn `alias` keyword forms with a uniform rule.

### 2A.1 Syntax

```
sequence
Alice is an actor as a
Bob is a database as b
a -hello-> b
b -ack-> a
```

```
venn
Swordsmanship as sw red
Navigation as nav blue
sw + nav Sea Raiders
```

```
tag Priority as p
tag Concern as c
```

### 2A.2 Rules

- **Token shape**: `[a-z][A-Za-z0-9_]{0,11}` — lowercase letter start,
  letters/digits/underscore, length 1–12. **Case-sensitive**.
- **A capitalised word after `as` is part of the name**: `Infrastructure as Code`
  is one name, no alias, no diagnostic. To alias it, use a lowercase token:
  `Infrastructure as Code as iac`.
- **Modifier order on declarations**: `<name> [is a type] [as <alias>] [color] [key: value, …]`. Color is the line-trailing token; same-line metadata, when present, is line-final and supersedes that slot.
- **Strict ordering**: aliases must be declared on or before first use.
- **Flat global namespace**: one alias literal has exactly one binding per source.
- **Aliases are NEVER UNH-normalized** — exact-match short-codes only.
- **Reserved tokens**: `as`, `is`, `tag`, `alias`, `aka`, plus chart-type tokens.
- **SaaS-naming is safe**: `Storage as a Service` and `Infrastructure as Code` parse as canonical names (no false alias extraction).

### 2A.3 When to use aliases

Aliases earn their keep on names that repeat 3+ times. Single-use
names should not be aliased; two- and three-character source names
rarely benefit. Aliases should aid comprehension, not obscure it.

### 2A.4 UNH vs. Aliases

- **UNH** = same-name typo tolerance. `Alice` ≡ `alice` ≡ `ALICE`.
- **Aliases** = different-token short codes. `pm` ≡ `Product Manager`.

### 2A.5 Migration

| Was                                 | Now                       |
| ----------------------------------- | ------------------------- |
| `tag Priority p` (bare shorthand)   | `tag Priority as p`       |
| `tag Priority alias p` (explicit)   | `tag Priority as p`       |
| `Swordsmanship red alias sw` (venn) | `Swordsmanship as sw red` |

### 2A.6 Error Codes

A malformed alias (`E_ALIAS_INVALID_FORMAT`) or a reserved one
(`E_ALIAS_RESERVED_KEYWORD`) is an error on every chart type. On every
chart type that binds aliases (below), one alias on two names
(`E_ALIAS_COLLISION`), one name with two aliases (`E_ALIAS_REBINDING`),
an alias equal to another name (`E_ALIAS_SHADOWS_NAME`), an alias of an
alias (`E_ALIAS_OF_ALIAS`), a use above the declaration
(`E_ALIAS_BEFORE_DECL`) and a declaration below a use of the name
(`E_ALIAS_AFTER_CANONICAL`) are errors. A `tag` line with a spaced name,
no alias, and an alias-shaped trailing word (`tag Status s`) warns and
suggests `tag Status as s`.

### 2A.7 Which chart types take `as`

- **Bind an alias**: boxes-and-lines, sequence, infra, org, sitemap, c4,
  class, er, gantt, kanban (`[Column]` headings), sankey, flowchart and
  state (any node, also inside a chain), cycle (each step), timeline
  (each event), pert, family, swimlane (a gateway: `<o Checks?> as checks`;
  on `<+> as join` the token is the gateway's only name, so it still takes
  the alias shape — a lowercase start, up to 12 characters, one word, an
  optional trailing color), venn (sets).
- **No `as`**: mindmap, pyramid, ring, treemap, journey-map, event-line
  and the other data charts keep `as …` as words in the name. Don't emit
  an alias there.
- In cycle and infra, an arrow target takes no `as`: declare the alias on
  the entity's own line.

---

## 2B. Universal Date Handling

<a id="2b-universal-date-handling"></a>

Every date-bearing chart — **gantt (§13), pert (§13A), timeline (§15),
event-line (§28), countdown (§36), calendar (§25C)** — accepts one liberal date
grammar. Write
dates however is natural; they store internally as ISO. (Family uses year-grain
only; clock has no date input.)

**Accepted forms** (all equivalent to `2026-07-04`):

- `2026-07-04` — ISO, canonical, always unambiguous
- `2026-07-04 14:30` — datetime (where the type supports a time)
- `2026-07` / `2026` — month- / year-grain
- `07-04` / `7/4` — numeric, **US month-first by default**
- `Jul 4` / `July 4` / `July 4, 2026` / `4 Jul 2026` — month-name
- `753 BCE` / `14 CE` — era-signed year (timeline)

**A date range is `a -> b`** on every chart type that reads one (timeline,
gantt eras and holidays, calendar entries and its `from` span). `to` and `..`
between two dates do not make a range: the second date would land in the name,
so they warn `W_DATE_RANGE_WORD`. `..` is for number ranges (`0..100`).

**Rarely type a year.** A bare month-day resolves via: (1) an explicit year on
the date → (2) a `year 20XX` directive → (3) a sibling dated row (timeline/
event-line carry forward + roll across New Year; gantt/pert anchor to the first
full date, usually `start-date`) → (4) the current render year (only if the chart has
no full date at all; emits a soft `year 20XX` hint). Calendar reads a bare
month-day in its span instead (`year`, `from`, or the month header above it).

**Directives** (any date-bearing chart; position-independent):

| Directive         | Effect                                                  |
| ----------------- | ------------------------------------------------------- |
| `year 2026`       | base year for bare month-days                           |
| `date-order dmy`  | numeric slash/dash dates read day-first (default `mdy`) |
| `no-current-year` | a fully-bare chart errors instead of assuming this year |

**Date anchors — the word says what the date is.** Each chart that needs a
fixed point in time has its own word for it. Never borrow one chart's word on
another: it warns or errors there and does nothing.

| Chart                | Anchor line                    | The date is                                   |
| -------------------- | ------------------------------ | --------------------------------------------- |
| gantt                | `start-date <date>`            | the schedule's first day (bare `start` warns) |
| pert                 | `start-date` **or** `end-date` | the first day, or the deadline; never both    |
| countdown            | `target <date>`                | the instant counted down to                   |
| countdown            | `since <date>` (+ `every`)     | the origin of a recurring cadence             |
| countdown            | `tz <IANA>`                    | not a date: the zone its times are read in    |
| calendar             | `year YYYY` / `from a [-> b]`  | the span of days drawn                        |
| timeline, event-line | none                           | each row carries its own date                 |
| family               | none                           | `b:` / `d:` years on each person              |
| clock                | none                           | each row is its zone (`London`, `UTC-7`)      |

`year` has two jobs only on calendar: the base year **and** the span. With
`from` also set, `from` is the span and `year` stays the base year
(`year 2026` + `from 07-01` draws Jul 1, 2026 → Jun 30, 2027).

**TIPS (AI authoring):**

- Prefer `Jul 4` or `07-04` + one `year 2026` line over repeating the ISO year
  on every row — shorter and reproducible.
- `7/4` is **Jul 4** (US month-first). For day-first documents add `date-order
dmy` once at the top; then `7/4` is **Apr 7**.
- Month-name forms (`Jul 4`) are never ambiguous and ignore `date-order` — use
  them when a mixed audience will read the source.
- Existing ISO dates keep working unchanged; this is a superset, not a
  migration.

**`now` is a value in every date or time slot** of gantt, timeline,
event-line, pert, countdown and calendar. At day grain it means today; where a
time is allowed it means this minute. It resolves each time the chart is drawn,
never frozen into the source or a Snapshot link, so open ranges work:
`2020 -> now Still running`.

### 2B.1 `now-marker`

```
now-marker now
now-marker 2026-12-08 Launch
now-marker 14:30 Standup blue
```

`now-marker <value> [caption] [color]` marks one moment on **gantt, timeline,
event-line and calendar**. It is opt-in: no chart draws a today mark of its own.

- **The value is required**: `now`, a date, a time (`14:30` takes today's
  date), or a date with a time. Bare `now-marker` is an error that names
  `now-marker now`. Any other value warns: `'<v>' is not a date or a time.
Write now-marker now to mark the present.`
- **The tab reads the resolved value** at the chart's grain (`Dec 8`, `14:30`,
  `Dec 8 14:30`), never "Today", so an export stays true. A caption replaces it.
- **The caption is text to the end of the line.** `#` is not a comment
  (§1.2): `now-marker now # mark the present` captions the tab
  `# mark the present`. Put a note on a `//` line above.
- **Red by default**; a trailing named color overrides it.
- Gantt and timeline draw a full-height line with the tab in the header;
  event-line draws its diamond pin with the tab; calendar rings the day, with
  the tab on the ring where the tile has room. Exports draw it too.
- **Outside the chart's span** the tab stands just past the edge with a break
  and the distance (`9 days`, `3 hours`). It is never dropped silently.

---

## 3. Sequence Diagrams

<!-- TYPE:sequence -->

<!-- TIPS start -->

**Styling tips:** stay terse — participants are created by the messages that name them, so a plain flow needs only the arrow lines (no participant declarations). Skip `is a TYPE`: the glyph is inferred from the name (`User`→actor, `*DB`→database, `Redis`→cache, `Kafka`→queue); add a declaration, a `[Group]`, or `position: N` only when it genuinely aids reading order or grouping, never as boilerplate. Give each participant a short role name. Reach for `== Section ==` dividers only when the flow splits into **two or more** distinct phases (e.g. `== Authentication ==` then `== Checkout ==`) — a single divider over one run of arrows just repeats the diagram's subject and adds a redundant band, so a one-phase flow should have no dividers at all. Label a return arrow only when its value matters (unlabeled returns are auto-pruned). Add `autonumber` before the messages when a review or discussion needs stable message references. Drop a `note` where something subtle happens. Categorize the participants and color them (not the messages) by that category with a tag group using the named palette colors — client vs service vs datastore, trust zones (internal / external), or owning team are almost always present, so default to coloring by one rather than leaving the lifelines monochrome, and the boundaries read at a glance.

<!-- TIPS end -->

### 3.1 Participants

```
Name is a <type> [as <alias>] [position: N]
Name key: value
```

Types: `actor`, `database`, `cache`, `queue` (plus default — the plain rectangle, used when `is a` is omitted).

Type names in `is a X` are **case-insensitive** (`is a Actor`, `is an ACTOR`, `is an actor` all parse the same). The keywords `service`, `frontend`, `networking`, `gateway`, and `external` were removed in 0.16.0; using one now parses **silently** and the participant renders as the default rectangle — drop the override.

A participant _named_ with a removed-type keyword (e.g. `service -hi-> User` declares a participant named "service") remains valid. The trim affects only the `is a X` declaration syntax, not name resolution.

**Inference rules** — the parser infers the type (and shape) from the participant name. Only use `is a` when the name does not match or you want to override:

| Inferred Type | Shape                      | Name Patterns (examples)                                                                                                                                                                                                                                                                                     |
| ------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| actor         | Stick figure               | `User`, `Customer`, `Admin`, `Agent`, `Person`, `Buyer`, `Seller`, `Guest`, `Visitor`, `Operator`, `Developer`, Alice, Bob, Charlie, Fan, Purchaser, Reviewer, `*User`, `*Actor`, `*Analyst`, `*Staff`                                                                                                       |
| database      | Cylinder (vertical)        | `*DB`, `Database`, `Datastore`, `*Store`, `Storage`, `*Repo`, `Repository`, `SQL`, Postgres, MySQL, Mongo, Dynamo, Aurora, Spanner, Supabase, Firebase, BigQuery, Redshift, Snowflake, Cassandra, Neo4j, ClickHouse, Elastic, OpenSearch, Druid, Trino, Pinecone, Weaviate, Qdrant, Milvus, Presto, `*Table` |
| cache         | Dashed cylinder            | `*Cache`, Redis, Memcache, KeyDB, Dragonfly, Hazelcast, Valkey                                                                                                                                                                                                                                               |
| queue         | Horizontal cylinder (pipe) | `*Queue`, `*MQ`, SQS, Kafka, RabbitMQ, `EventBus`, `MessageBus`, `*Bus`, `Topic`, `*Stream`, SNS, PubSub, `*Broker`, NATS, Pulsar, Kinesis, EventBridge, CloudEvents, Celery, Sidekiq, EventHub, `*Channel`                                                                                                  |
| default       | Rectangle                  | Everything else (no `is a` needed)                                                                                                                                                                                                                                                                           |

**Inference handles it (skip `is a`):**

```
PostgresDB           // database (matches *DB)
Redis                // cache (exact match)
User                 // actor (exact match)
Kafka                // queue (exact match)
```

**Inference would miss (use `is a`):**

```
Vault is a database         // "Vault" matches no rule, but you want database
Notifications is a queue    // "Notifications" matches no rule
```

Names that previously inferred to a removed type — `AuthService`, `WebApp`, `Cloudflare`, `API Gateway`, `Stripe`, `Webhook` — now fall through to default (plain rectangle). That is the intended outcome of the trim: the visual differentiation is gone because the underlying distinction did not pull its weight.

### 3.2 Participant Groups

```
[Group Name]
  Participant1
  Participant2
```

- Metadata goes outside brackets: `[Backend] t: Eng`
- **Groups nest four deep.** Indent a `[Group]` under another and its members one level deeper again; dedenting rejoins the outer group, so `FanScreen` below belongs to `Monolith`, not to `Linux`. A fifth level warns `W_GROUP_TOO_DEEP` and its participants join the group above.

```
[Monolith]
  Camera
  [Linux]
    FacialCapture
    GAEEdgeSW
  FanScreen
  StaffScreen
```

- **Color participants by category with a tag group** (§1.3). Declare the group with named palette colors, then assign each participant `<alias>: <Value>` — the tag is on the participant, not the group line or a message:

```
tag Security as sec
  public blue
  trusted yellow

[Client Side]
  User sec: public
  Browser sec: public

[Provider]
  AuthServer sec: trusted
  API sec: trusted
```

### 3.3 Messages (Arrows)

| Type            | Syntax         | Example               |
| --------------- | -------------- | --------------------- |
| Sync (labeled)  | `A -label-> B` | `Client -login-> API` |
| Sync (bare)     | `A -> B`       | `Client -> API`       |
| Async (labeled) | `A ~label~> B` | `API ~notify~> Queue` |
| Async (bare)    | `A ~> B`       | `API ~> Queue`        |

- Whitespace around arrows is optional: `A-label->B` works
- Labels can contain spaces, hyphens, special chars
- Labels cannot contain arrow chars (`->`, `~>`)
- Same-line metadata: `A -msg-> B c: Caching`
- A long label wraps onto more lines, as wide as its arrow (at least about 45 characters), and the row grows to hold them. Past three lines it ends in `…`; the full text shows on hover and in an exported SVG's `<title>`.
- `\n` in a label breaks the line where you type it: `A -retry 3 times\nthen give up-> B`

### 3.4 Section Dividers

```
== Label ==
== Label
```

Trailing `==` is optional.

- **Fold a section** with a bare `collapsed` flag after the divider: `== Checkout == collapsed`. The messages under it fold away until the next divider. `== collapsed ==` is a section named "collapsed".

### 3.5 Notes

```
note Text
note right Text
note left of ParticipantID Text
```

**Multi-line notes** use an indented body below the `note` heading:

```
note right of API
  - First bullet point
  - Second bullet point
  **Bold text** and *italic text*
  `inline code`
  [link text](https://example.com)
  https://example.com
```

Content formatting:

- `- ` prefix on indented lines = bullet points
- Inline markdown: `**bold**`, `*italic*`, `` `code` ``
- Links: `[text](url)` and bare URLs (auto-truncated in display)
- The note ends where the indentation does — there is **no `end` terminator** (a bare `end` line is rejected).
- `note Text` goes on the sender of the message above it. With no message above it, it goes on the first participant and is drawn above the first message.
- A note may name a participant that a later line brings in. A note naming a participant that no other line uses gives it a column of its own and warns, so check the name.
- Every note takes its own space. Notes under one message stack in source order, even across the edge of a block.
- Body lines join into one paragraph — a blank line or a trailing `\` keeps a break (§1.11).
- A note draws as a yellow sticky note in the lane beside its participant, tied to the lifeline by a hairline leader. Every note in a lane shares one column; lanes never widen for a note, so its text wraps.
- **Collapse any note** with a bare `collapsed` flag at the end of its opening line: `note right of API collapsed`, or `note right of DB Retries on timeout collapsed` for a one-line note. It draws as a small `...` chip, the note shrunk to a mini sticky; clicking it opens the note. On a one-line note the flag counts only when text is left after it, so `note right of DB collapsed` is a note that reads "collapsed".

### 3.6 Structural Blocks

```
if condition
  messages...
else if condition
  messages...
else
  messages...

loop condition
  messages...

parallel label
  messages...
```

- `parallel` requires a label
- `else` is bare. A second condition is `else if <condition>`; `else <label>` means the same and draws as `else if <label>`
- Blocks nest via indentation
- **Fold a block** with a bare trailing `collapsed`: `if score below 0.8 collapsed`, `loop retry collapsed`, `parallel fan-out collapsed`. It draws as one band (`if score below 0.8 (2 branches, 5 messages)`) with a mark per lifeline. A label that really ends in the word is quoted (`if "stock collapsed"`)
- **Fold one `if` branch** with the same flag on its `else` / `else if` line: `else collapsed`, `else if stock out collapsed`. The frame stays and the branch becomes a strip inside it, labelled `else (2 messages)`. When every branch is folded the block reads as folded whole. A share link's `cb` carries blocks and branches
- **Pick one `if` branch** (view state, no source form): a reader points at a branch label of an `if` with more than one branch and clicks the target icon. The branch stays open under a filled target, and every other branch folds to a strip drawn faded; neighbouring strips merge into one that names them (`rate_limited, timeout, else (6 messages)`). A click on a strip opens its branches and keeps the pick on the others. A share link carries the pick as `pb` (the picked branch, keyed like `cb`) and `po` (branches opened from a strip). `loop` and `parallel` have no pick.
- **Named views** (#2966): a `view Name` line at column 0, then indented lines, each one click a reader can make: `collapse A, B` and `expand A` (groups), `fold Place order, if score below 0.8` (sections and blocks), `pick if score below 0.8: else` (one `if` branch), and `tag c` (active tag group). Sequence never hides messages by tag value, so `hide` and `only` are not verbs. A view starts from the diagram as written and applies its lines in order. A name that matches nothing is a warning, and the rest still applies. A host that names a view (`view=` option, a link's `vw`) shows a chip above the diagram: `Overview · Show all`, then `Overview, changed · Reset` once the reader changes something.
- **No `end`/terminator keyword** — a block closes by dedenting (like multi-line notes). `end` and `activate`/`deactivate` are not dgmo syntax (a bare `end` line is rejected); activation is controlled by the `activations` option (§3.7), not per-message keywords.
- **Tag participants, not messages** — color a participant by category with `<Participant> <tagAlias>: <Value>` after declaring a `tag <Name> as <alias>` group (§1.3). Its activation bars take the same colour. A tag at the end of a message (`A -call-> B o: Web`) is accepted but rarely needed: it colours that arrow and the activation bar it starts, overriding the participant's colour. Tagging messages is how a diff is drawn (§3.8). There is no `tag:` or `color:` key on a message: any key after a message's target is `W_EDGE_METADATA`.

### 3.7 Sequence Options

- `autonumber` — prefix every authored message with its stable source-order number. Bare messages show only the number; inferred returns stay unnumbered. Numbers can skip when folding hides a message, so references made in discussion do not change.
- `no-activations` — hide the activation bars (they are on by default)
- `collapse-notes` / `no-collapse-notes` — start every note collapsed, as a `...` chip
- `no-notes` — hide every note, with its leader and the space it takes
- `no-note-tint` — draw notes as neutral cards instead of yellow sticky notes
- `active-tag GroupName`

Options go in the header. Put every option line — `active-tag` included — after the `tag` groups and before the first participant declaration, `[Group]`, divider or message. An option after any of those is still applied, with the warning `W_DIRECTIVE_AFTER_CONTENT` (spec §1.9). A `key: value` option line after content is still an error.

```dgmo
sequence Checkout
tag Zone as z
  Internal blue
  External orange
active-tag Zone

Shop is a service z: Internal
Bank is a service z: External

Shop -charge-> Bank
  if approved
    Bank -receipt-> Shop
  else if declined
    Bank -decline code-> Shop
  else
    Bank -timeout-> Shop
```

### 3.8 Tag Treatments

A sequence tag value may carry `bold`, `faded` and `struck` (§1.5.1). They draw on every message whose tag value carries them, and only while that tag group is active:

- `bold` — a thicker arrow and a bold label. A reply keeps its dashes; `bold` only thickens them.
- `faded` — the arrow, its label and the activation bar it starts draw at reduced opacity. A legend hover lights a faded message at its faded look, never full strength.
- `struck` — a line through the message label.
- `dashed` — **not drawn in sequence** (dashes already mean a reply or async). The parser warns, drops the word from the value's name, and keeps the other treatments.

Colour is the hue; treatments are everything else: `Removed struck faded red` is a red, struck, faded message. To show a proposed change as a diff, declare the change as a group, make it active, and tag the messages:

```dgmo
sequence Proposed change
tag Change as ch
  Same gray
  Added bold green
  Removed struck faded red
active-tag Change

User -checkout-> Shop ch: Same
Shop -score-> Risk ch: Added
Shop -check-> Fraud ch: Removed
```

---

## 4. Infrastructure Diagrams

<!-- TYPE:infra -->

<!-- TIPS start -->

**Styling tips:** an infra diagram traces request traffic flowing inward from an `internet` or `edge` entry — that flow IS the diagram. **Every node MUST be reachable from an `internet`/`edge` entry by following the connections.** A node with no path back to an entry receives no traffic: it is dead, serves no purpose, and must be omitted entirely — not declared, not drawn, not even left as an island. There are no standalone nodes on an infra diagram. Before you add any node, ask "which request reaches this?" — if nothing routes to it, leave it out. Build strictly outward from the entry, one hop at a time along the request path, so the graph is connected by construction. Then: keep capabilities in properties (`latency-ms`, `max-rps`, `cache-hit`), not the node name; color by tier with a tag group so the layers read at a glance; reserve async edges (`~>`) for genuine fire-and-forget like queues or pub/sub.

<!-- TIPS end -->

### 4.1 Declaration

```
infra [Title]
```

### 4.2 Nodes

```
NodeName
NodeName key: value
NodeName as alias
"Node name with spaces or | reserved chars"
```

Nodes are plain names. Capabilities come from properties (see §4.3), not type declarations. A trailing `is a <type>` (sequence and c4 syntax) is dropped from the name with the warning `W_IS_A_UNSUPPORTED`.

- **Aliases** (§2A): `NodeName as alias` binds a short alias used by edges and group references. Alias must start with a lowercase letter and be ≤12 chars.
- **Bare names** take any non-reserved character (§2.2): `3rd Party`, `Dr. Smith`, `R&D v2.0` and `C#/.NET` are nodes.
- **Quoted names**: wrap the label in double quotes when it contains reserved chars (`|`, `:`, `(`).

### 4.3 Node Properties (Indented, Colon-Separated)

```
NodeName
  latency-ms: 50
  max-rps: 8000
  uptime: 99.99%
  cache-hit: 75%
  description: My API gateway
  firewall-block: 10%
  instances: 3
```

Properties use a known schema with colon-separated values (the space-separated form is a parse error — `latency-ms 50` is rejected with a hint to use `latency-ms: 50`):

| Property                  | Capability         | Effect                                               |
| ------------------------- | ------------------ | ---------------------------------------------------- |
| `cache-hit`               | Cache              | % requests served from cache, reduces downstream RPS |
| `firewall-block`          | Firewall/WAF       | % requests blocked, reduces downstream RPS           |
| `ratelimit-rps`           | Rate limiter       | Max RPS passed through                               |
| `latency-ms`              | Latency            | Adds to path latency                                 |
| `uptime`                  | Availability       | Multiplied along path for SLO                        |
| `instances`               | Horizontal scaling | Multiplies capacity (number or `min-max` range)      |
| `max-rps`                 | Capacity ceiling   | Max RPS node handles                                 |
| `cb-error-threshold`      | Circuit breaker    | Error rate trip threshold                            |
| `cb-latency-threshold-ms` | Circuit breaker    | Latency trip threshold                               |
| `timeout-ms`              | Timeout            | Give up on a downstream path slower than this        |
| `retries`                 | Retries            | Times a timed-out request is re-sent                 |
| `concurrency`             | Concurrency limit  | Max concurrent requests (serverless)                 |
| `duration-ms`             | Processing time    | Time spent processing (serverless)                   |
| `cold-start-ms`           | Serverless         | Cold start penalty                                   |
| `buffer`                  | Queue              | Buffer size                                          |
| `drain-rate`              | Queue              | Consumption rate                                     |
| `retention-hours`         | Queue              | Message retention                                    |
| `partitions`              | Queue              | Partition count                                      |
| `description`             | Display            | Description text                                     |

**Mutually exclusive:** `concurrency` ≠ `instances` ≠ `max-rps`; `buffer` ≠ `max-rps`. A node is serverless, traditional, or a queue — not two at once.

### 4.4 Connections

| Type            | Syntax            |
| --------------- | ----------------- |
| Sync (bare)     | `-> Target`       |
| Sync (labeled)  | `-/api-> Target`  |
| Async (bare)    | `~> Target`       |
| Async (labeled) | `~event~> Target` |

- Connection metadata: `split: 50%, fanout: 3, timeout-ms: 300, retries: 2` (colons required in metadata pairs)
- Indented under source node
- Async edges (`~>`) render with a wiggle pattern
- Target may be a node id, an alias, or a group ref `[Group Name]`

**Timeouts and retries.** `timeout-ms` and `retries` on a node apply to all its sync connections; the same keys on one connection override the node.

```
API
  timeout-ms: 300
  retries: 2
  -> Search
  -> Billing timeout-ms: 1000, retries: 0
```

- A downstream path slower than the timeout times out; with splits, the timed-out share is the traffic on the too-slow paths. Timed-out traffic lowers the caller's availability
- A retry takes the same path and times out again: it multiplies load on that path by `1 + retries` and recovers nothing — enough to overload an upstream (a retry storm)
- A timed-out path costs `timeout-ms × (1 + retries)` of latency, so an inner timeout caps outer latency; the loss is charged once, at the innermost timeout
- The connection label shows the rps sent and a second line `timed out N · ×A` (attempts per request)
- Async `~>` connections ignore both keys, with a warning

### 4.5 Fanout

```
SearchAPI
  -> SearchShards fanout: 6
```

`fanout: N` multiplies the per-edge RPS delivered to the target by `N` (request amplification — scatter-gather, shard fanout, pub/sub).

- Effect: `target_rps = source_post_behavior_rps × fanout` (then split-distributed across declared targets)
- Combine with `split`: `-> Target split: 50%, fanout: 3`
- `N` must be ≥ 1; sub-1 values are warned and clamped
- Sources with at least one `fanout > 1` outgoing edge gain the **Fan-Out** capability badge
- The legacy `xN` suffix (e.g. `... -> Target x5`) is removed — use `fanout: N`

### 4.6 Groups

```
[Group Name]
[Group Name] as alias
[Group Name] key: value
```

- Bracket syntax only. Group coloring via tags. Declare a `tag <Name> as <alias>` group (§1.3), then assign a node `<alias>: <Value>` same-line:

```
tag Team as t
  Backend blue
  Data green
[API]
  APIServer t: Backend
  BookDB t: Data
```

- Optional `as <alias>` postfix and same-line metadata.
- **No nesting.** A group cannot contain another `[...]` group; only indented components. An indented `[Inner]` warns `W_GROUP_NESTING_UNSUPPORTED` and its components join the outer group.
- **Collapse:** a bare `collapsed` trailing flag on the group line (`[Backend] collapsed`, §1.8) starts the group collapsed — it renders as a single node showing the worst child health.
- Group properties (indented under the bracket line, colon-keyed like node properties):
  - `instances: N` or `instances: N-M` — capacity multiplier on children (auto-scaling).

### 4.7 Infra Options (Space-Separated, NO Colon)

- `direction-tb` / `direction-lr` (booleans, last one wins; default is TB, a top-down tree; `direction-lr` lays it on its side)
- `default-latency-ms N`
- `default-rps N` — fallback edge RPS when no `rps` is declared on the edge node
- `default-uptime DECIMAL`
- `slo-availability DECIMAL` — target availability for SLO compliance highlighting
- `slo-p90-latency-ms N` — target p90 for SLO compliance highlighting
- `slo-warning-margin DECIMAL` — margin below SLO that triggers warning state
- `animate` / `no-animate`
- `active-tag GroupName` / `active-tag none` — pre-select a tag filter on render

The universal option `no-title` also applies. The `fill-*` family does not: severity/SLO status tints are data, so each `fill-*` line warns `W_UNKNOWN_DIRECTIVE` and is ignored.

### 4.8 Edge Nodes

```
edge
internet
```

Special top-level entry points. Either name works; `internet` only accepts `rps` and the `description` is silently ignored on entry-point nodes.

**Reachability:** every node must have a directed path back to an `internet`/`edge` entry — that inbound traffic is the whole point of the diagram. The parser emits a `warning` for any node with no such path (`W_INFRA_UNREACHABLE`), or a single `warning` when the diagram has no entry node at all (`W_INFRA_NO_ENTRY`). These don't block rendering, but a flagged node carries no traffic and should be connected downstream of an entry or removed.

### 4.9 Node Descriptions

```
API Gateway
  description: Handles routing and auth
  description: Supports rate limiting
  latency-ms: 50
  max-rps: 8000
```

- `description: text` (colon required; a description always needs the `description:` keyword — bare prose lines are NOT auto-promoted)
- Multiple `description:` lines accumulate into a multi-line description
- Supports inline markdown: `**bold**`, `*italic*`, `` `code` ``, `[links](url)`
- `- bullet text` renders as `• bullet text`
- Descriptions are ignored on `edge` and `internet` nodes

---

## 5. Flowchart Diagrams

<!-- TYPE:flowchart -->

<!-- TIPS start -->

**Styling tips:** write every connection as `Source -> Target` (or a single-line chain like `(Start) -> [Collect info] -> <Eligible?>`); write each connection on its own line. Every decision `<Question?>` MUST have at least two outgoing branches — usually `-yes->`/`-no->`, but use specific labels when the choices are not binary (e.g. `-retirement->`, `-disability->`, `-survivor->`); a decision with only one branch is invalid. Begin at exactly one start terminal `(Start)` and make every path terminate at a terminal node (`(Approved)`, `(Denied)`, `(End)`). Nothing points back at the start node: no arrow may end at `(Start)`, so a loop returns to a step after it (`-retry-> [Collect info]`), never to the start. Every node MUST connect to the rest of the graph: if a node cannot be traced from the start forward to a terminal, it is invalid — remove it, never leave it floating. Flowcharts have NO tag groups, node metadata, or manual node colors — do NOT write `tag … as …`, a `s: value` suffix, or a trailing color word; node colors are assigned automatically by shape (start terminal green, end terminals red, processes blue, decisions yellow). Just pick the right shape and let color follow. Label every decision edge so branches read unambiguously; keep each node to a short action phrase and phrase every decision as a question.

<!-- TIPS end -->

### 5.1 Declaration

```
flowchart [Title]
```

### 5.2 Node Shapes

| Shape      | Syntax      | Example        |
| ---------- | ----------- | -------------- |
| Terminal   | `(Label)`   | `(Start)`      |
| Process    | `[Label]`   | `[Do Task]`    |
| Decision   | `<Label>`   | `<Check?>`     |
| I/O        | `/Label/`   | `/Read Input/` |
| Subroutine | `[[Label]]` | `[[Validate]]` |
| Document   | `[Label~]`  | `[Report~]`    |

- Node colour comes from the shape. A flowchart has no colour suffix and no tags: a trailing colour word stays part of the label (`[Process blue]` is labelled "Process blue"), and `key: value` metadata after a node shape is ignored with a warning (`W_FLOWCHART_NODE_SUFFIX`). Terminals, decisions and the other shapes take their colours automatically.
- A node is its name, not its shape: `[Done]` and `(Done)` are one node. The first shape seen stands; a later mention in another shape warns `W_FLOWCHART_SHAPE_CONFLICT`. Write every mention of a node in its first shape, and give two different nodes two different names.

### 5.3 Arrows

| Type      | Syntax     |
| --------- | ---------- |
| Unlabeled | `->`       |
| Labeled   | `-label->` |

- Color inference: `yes/success/ok/true` infers green; `no/fail/error/false` infers red

### 5.4 Groups

Flowcharts have no groups. `[Name]` is always a Process node (see Node Shapes above). To draw boxes inside a frame, use boxes-and-lines or swimlane.

### 5.5 Inline Chains

```
(Start) -> [Step 1] -> [Step 2] -> (End)
```

### 5.6 Options

- `direction-lr` / `direction-tb` (booleans, last one wins; default is TB).
- `fill-solid` / `fill-outline` (fill family; default is the 25% tint — `fill-solid` renders shapes at full intent color, `fill-outline` drops the fill and carries color on the outline alone)
- `no-notes` (boolean; default off — suppress all note boxes, see §5.7)

`no-color` was removed — node colors are assigned automatically by shape, and the parser raises a warning if the line is still present. Delete it.

### 5.7 Notes (Nodes)

Attach an annotation to a node with a `note [text]` line indented under
the node. The note names nothing: it marks the node on the line above it,
and under a chain line (`[A] -> [B]`) the line's last node. The note
renders as a folded-corner box beside the node, expanded at rest.

```
[Validate]
  note checks the payload schema
<Email exists?>
  note checks the users table
```

Indent lines below the `note` line for a multi-line body (bullets + inline
markdown, same as sequence notes). End the `note` line with a lowercase
palette color word to recolor the note. A `note` in column 1 is the error
`E_NOTE_NOT_INDENTED` and draws nothing; a duplicate note on a node is a
warning (first kept). `no-notes` suppresses every box.

Notes work on **flowchart**, **state**, **class** (under the class),
**er** (under the table; a column named `note` is quoted), and
**boxes-and-lines** (under the box). Org and
sitemap are excluded — their indentation _is_ the tree structure, which
collides with the indented-body grammar.

---

## 6. State Diagrams

<!-- TYPE:state -->

<!-- TIPS start -->

**Styling tips:** name states as nouns (`Idle`, `Loading`) and label transitions with the triggering event (`-submit->`); mark the initial and final states; color by state category with a tag group; keep transition labels to the event, not a sentence.

<!-- TIPS end -->

### 6.1 Declaration

```
state [Title]
```

### 6.2 States

```
StateName
[*]                    // initial/final pseudostate
```

States have no color slot — color comes from the tag system (§6.7).

### 6.3 Transitions

| Type      | Syntax                      |
| --------- | --------------------------- |
| Unlabeled | `Idle -> Active`            |
| Labeled   | `Idle -submit-> Processing` |

### 6.4 Groups

```
[Group Name]
[Group Name] color
```

### 6.5 Notes (States)

State diagrams take the same note as flowcharts: a `note [text]` line
indented under the state, single-line or with an indented multi-line
body, and the `no-notes` opt-out (see §5.7).

### 6.6 Options

- `direction-lr` / `direction-tb` (booleans, last one wins; default is LR)
- `fill-solid` / `fill-outline` (fill family; default is the 25% tint — collapsed groups follow the same mode, e.g. full saturation under `fill-solid`)
- `no-notes` (boolean; default off — suppress all note boxes, see §5.7)
- `active-tag GroupName` / `active-tag none` (§6.7)

### 6.7 Tags

State diagrams support the universal tag system (§1.3). Declare
`tag <Group> as <alias>` blocks above the diagram body and apply values with
same-line `key: value` metadata on a **state** line (tags describe states,
not transitions — put the assignment on its own line):

```
state Document Lifecycle
tag Phase as ph
  Intake blue
  Review orange
  Terminal green

Draft ph: Intake
Draft -submit-> In Review
In Review ph: Review
In Review -publish-> Published
Published ph: Terminal
```

- Either the alias (`ph:`) or the canonical group name (`phase:`) works as
  the metadata key.
- Tagged states get the standard treatment — 25% tint fill + solid
  intent-color outline — and the `fill-*` family (§1.8) applies as usual.
- Untagged states take the group's **first** value per §1.3. State is not in
  the neutral-gray carve-out.
- Declaring a tag group renders the standard legend. With several groups the
  first declared one colors the diagram; `active-tag <Group>` picks another
  and `active-tag none` turns tag coloring off (states fall back to the
  default intent color).
- Group colors (`[Group Name] color`) and collapsed-group stand-ins keep
  their explicit color — the tag channel never overrides one.
- The `[*]` pseudostate is never tagged.

---

## 7. Org Charts

<!-- TYPE:org -->

<!-- TIPS start -->

**Styling tips:** label each node with the name and role on separate lines, not a paragraph; let the layout build the hierarchy — don't hand-draw edges; color by department or team with a tag group; keep titles consistent (all roles, or all names).

<!-- TIPS end -->

### 7.1 Declaration

```
org [Title]
```

### 7.2 Nodes (Indentation = Hierarchy)

```
CEO
  CTO
    Engineer1
    Engineer2
  CFO
```

- Node coloring: per-node indented metadata `\n  color: blue` (deferred to a follow-up spec; tag groups inside org also work)
- Compact layout: when a chart would render wider than a slide and more than twice as wide as it is tall, reports stop spreading across a row and hang off a line running down from their manager, starting at the leaves and working up only as far as the chart needs to fit. Leaf reports hang in one column, or two once there are more than six; managers hang in two columns either side of the line, each with their own reports beneath. Under `direction-lr` the columns become rows. Charts already within 2:1 keep the spread rows. Nothing hangs inside a `[Team]` box (see §7.4).
- Same-line metadata: `Alice role: CEO, t: Exec`
- No `is a <type>`: only sequence and c4 declare a kind. `Boss is a person` names the node `Boss` and warns `W_IS_A_UNSUPPORTED`; put the role in metadata (`Boss role: CEO`), or quote the whole name to keep the words.

**Color by team / department** — declare a `tag <Name> as <alias>` group (§1.3) with palette colors, then assign each person the tag as metadata (`<alias>: <Value>`, indented under the node or same-line). There is **no `#team` or roster syntax** — a `#` line is not a grouping operator and renders as a stray node:

```
tag Team as t
  Platform blue
  Product green

Dana Ruiz
  title: VP Engineering
  Sam Okafor
    title: Dir. Platform
    t: Platform
  Priya Nair
    title: Dir. Product Eng
    t: Product
```

### 7.3 Metadata (Indented, Colon REQUIRED)

```
Alice
  role: Senior Engineer
  location: NYC
```

This is key-value metadata assignment, consistent with same-line metadata syntax.

### 7.4 Containers

```
[Team Name]
  members...
[Team Name] blue t: Core, location: NYC collapsed
  members...
```

What follows `]` is the same on every chart type (§1.8): a colour word, then same-line metadata, then the bare `collapsed` flag, each optional. Same-line metadata is the indented form on one line. Any other text after `]` (`[Bug] Fix login`) keeps the line a person.

A team box stacks its people in one column, with no lines inside it. Write the lead with the reports indented under them, and the lead draws on top with the reports straight beneath, at one width. The lead keeps its `show-sub-node-count` count. People under the manager on no team draw as plain cards beside the boxes, together and in source order:

```
Captain Blackbeard
  Surgeon Maynard
  Cook Silver

  [Larboard Watch]
    Bosun Rackham
      Topman Hale
      Helmsman Cobb
```

### 7.4.1 Collapse

The bare `collapsed` flag at the end of a person's line or a `[Team]` header renders that subtree folded with a hidden-descendant count on the card.

```
Blackbeard
  Anne Bonny collapsed
    Cannonball Pete
  [Gun Deck] collapsed
    Powder Monkey
```

**One spelling, as on every chart type** (§1.8). The flag goes after any metadata (`Anne Bonny role: Quartermaster, collapsed`). It is lowercase only: `Anne Collapsed` is a name, and a line that is only `collapsed` is a person named "collapsed". The removed `collapsed: true`, on the line or indented under it, warns and folds nothing. Honoured by every render path, so a folded chart survives save, export, Snapshot link and embed; applied before `focus`.

### 7.5 Options

- `direction-lr` / `direction-tb` (booleans, last one wins; default is TB)
- `sub-node-label Text`
- `show-sub-node-count`
- `hide`
- `active-tag GroupName` / `active-tag none`
- `focus Name` — re-root the chart to that person's (or team's) subtree; pruned ancestors draw as a breadcrumb trail above the new root. Case-insensitive, first match in source order wins; an unknown name warns and the whole chart renders. Top-level and colon-less — distinct from `focus: value` metadata on a node line.

### 7.6 Composition (`import <file>.dgmo`)

One keyword, and its position decides what it pulls in: at **column 0** it merges another file's tag groups into the header; **indented** it grafts that file's people in at that indentation.

```
org Acme
import ../shared/company-tags.dgmo

Dana Reyes
  [Engineering]
    import teams/engineering.dgmo
```

No colon — `import: x.dgmo` is an error, and so is any other keyword before a `.dgmo` path (`tags shared.dgmo` reports an unknown directive rather than drawing a person named after a file). C4's `import:` is a different construct: indented metadata on an element, where the colon is required. Paths are relative to the importing file; imports nest, circular chains are reported, depth is capped at ten. Tag groups clash-resolve inline > header import > imported subtree. Reads the filesystem, so a Snapshot link or an embedded fence needs the chart flattened into one file.

---

## 8. C4 Architecture Diagrams

<!-- TYPE:c4 -->

**Beta — expect rough edges and syntax changes.**

<!-- TIPS start -->

**Styling tips:** name each element by its responsibility, not its technology — put the tech in the `tech` field; color by system boundary with a tag group; keep one level of abstraction per diagram (context OR container, not both); keep relationship labels to the verb of the interaction. Write relationships INDENTED under their source element (`  -uses-> Other`), never as a top-level `A -uses-> B` line. Static renders (CLI, MCP) show the context level unless the header pins another with `level containers of <System>`, `level components of <Container>` or `level deployment`.

<!-- TIPS end -->

### 8.1 Declaration

```
c4 [Title]
```

### 8.2 Elements

```
Name is a <type>
Name is a container is a database     // shape override
```

Types: `person`, `system`, `container`, `component`
Shape overrides: `database`, `cache`, `queue`, `cloud`, `external`

**Color by team / boundary** — declare a `tag <Name> as <alias>` group (§1.3), then assign each element `<alias>: <Value>` same-line (alongside `tech:`):

```
tag Team as t
  Frontend blue
  Backend green
Customer is a person t: Frontend
Shop is a system t: Backend
  containers
    WebApp is a container tech: React, t: Frontend
    API is a container tech: Node, t: Backend
```

### 8.3 Element Metadata (Indented, Colon REQUIRED)

```
Web App is a container
  description: SPA built with React
  tech: React
```

Indented metadata uses colon-separated `key: value`, consistent with org charts and same-line metadata.

### 8.4 Same-Line Metadata (Colons in pairs)

```
Web App is a container description: SPA, tech: React
```

### 8.5 Relationships

| Type           | Syntax                    |
| -------------- | ------------------------- |
| Sync labeled   | `-Makes API calls-> API`  |
| Sync with tech | `-Uses-> API tech: HTTPS` |
| Async labeled  | `~Sends emails~> Email`   |

### 8.6 Sections

```
containers
  ...
components
  ...
deployment
  container Web App    // reference existing container
```

### 8.7 Element Descriptions

```
// Indented metadata form (colon required)
Web App is a container
  description: SPA built with React
  description: Supports SSR and client-side routing

// Bare keyword form (DEPRECATED — emits a warning; prefer the colon form above)
API is a container
  description: Handles all REST endpoints

// Same-line metadata form
Database is a container description: PostgreSQL with read replicas
```

- Multiple `description` lines accumulate into a multi-line description
- `description` is extracted as a dedicated field, not stored in general metadata
- Supports inline markdown: `**bold**`, `*italic*`, `` `code` ``, `[links](url)`
- `- bullet text` renders as `• bullet text`

### 8.8 Options

- `direction-lr` / `direction-tb` (booleans, last one wins; default is TB)
- `level containers of <System>` / `level components of <Container>` / `level deployment` / `level context` — the level a static render draws (default context). Bare `level containers` / `level components` pick the only candidate. A bad name warns and falls back to context.

---

## 9. Entity-Relationship Diagrams

<!-- TYPE:er -->

<!-- TIPS start -->

**Styling tips:** name entities in the singular (`Customer`, not `Customers`); mark keys (`pk`, `fk`) and show only the columns that carry the relationship story; let the crow's-feet express cardinality instead of restating it in text; group related entities by color.

<!-- TIPS end -->

### 9.1 Declaration

```
er [Title]
```

### 9.2 Tables

```
users
users blue
users domain: Core
```

- Same-line metadata on declaration line only
- Indented lines are columns or relationships
- A table name takes any non-reserved character (§2.2): `3rd Party`, `_internal`

### 9.3 Columns (Indented, Space-Separated, NO Colon)

```
users
  id int pk
  name varchar
  email string unique
  created_at timestamp nullable
```

Format: `name [type] [constraints...]`
Constraints: `pk`, `fk`, `unique`, `nullable`

Constraints are separated by **spaces**; a comma is a parse error. Write
`id text fk nullable`, never `id text fk, nullable` — this is the one place in
the language where a comma is wrong, and it used to discard the whole column
silently.

### 9.4 Relationships (Indented Under Source Table)

```
ships
  1-aboard-* crew_members
  ?-frequents-1 ports
```

Cardinality symbols: `1` (one), `*` (many), `?` (optional)

### 9.5 Options

- `notation labels` — relationship cardinalities as text labels. Without it, relationships draw crow's-foot markers. Any other value warns.
- `no-semantic-colors` — bare flag; suppress the semantic PK/FK role colors (on by default). Portable view-state written by the app's Semantic-colors toggle.

---

## 10. Class Diagrams

<!-- TYPE:class -->

<!-- TIPS start -->

**Styling tips:** show only the members that serve the diagram's point, not every field; mark visibility (`+`/`-`); express connections with relationships (inheritance, composition) rather than restating them in notes; group related classes by color.

<!-- TIPS end -->

### 10.1 Declaration

```
class [Title]
```

### 10.2 Classes

```
Ship
abstract Vessel
interface Serializable
Ship extends Vessel
Galleon implements Serializable
Frigate implements Serializable, Comparable, Cloneable
enum ShipType
```

`extends` names one parent. `implements` takes one interface or a comma-separated list, one edge each.

A class's kind (`abstract`, `interface`, `enum`) is the word before its name — the one form. `Ship [interface]` sets no kind: the suffix is dropped with a warning.

A class name may start lowercase or with a digit (`user account`, `3rd Party`): before the first class, only a known option word (`no-title`, a `fill-*` word) is read as an option.

### 10.3 Members (Indented, Colon for Types)

**Fields:**

```
+ name: string
- speed: number
# protectedField: int
```

**Methods:**

```
+ sail(): void
- calculate(x: number): boolean
+ getName() {static}: string
```

Visibility: `+` public, `-` private, `#` protected

**Enum values:**

```
enum ShipType
  Galleon
  Sloop
```

### 10.4 Relationships (Indented Under Source Class)

| Relationship | Arrow |
| -------------- | ------- | --- |
| Inheritance | `--     | >` |
| Implementation | `..\|>` |
| Composition | `*--` |
| Aggregation | `o--` |
| Dependency | `..>` |
| Association | `->` |

Relationships are indented under the source class:

```
Ship
  --|> Vessel
  *-- Cannon
```

A label follows a colon: `--|> Vessel : extends`. The target runs to the colon or the end of the line, so `--|> Big Ship` targets "Big Ship" and `-> Port uses` targets a class named "Port uses". `-uses-> Port` is `E_UNSUPPORTED_ARROW`, and `-> "Port" uses` is `E_UNRECOGNIZED_LINE`; both fixes write `-> Port : uses`.

`extends` and `implements` on class declarations still work as part of the declaration syntax.

### 10.5 Options

- `no-auto-color` (boolean; auto-coloring is on by default)

---

## 11. Kanban Boards

<!-- TYPE:kanban -->

<!-- TIPS start -->

**Styling tips:** Color EVERY column — write a lowercase color word right after the closing bracket (`[Done] green`). Don't match on column names; reason about what each column _means_ for a card sitting in it, then pick the color whose everyday connotation fits, so the board reads at a glance. The guiding sense: green = good / finished / success, red = bad / stuck / needs attention, yellow = waiting / caution / in review, blue = active work in motion, gray = inert / not yet started / parked. Apply that to whatever columns exist — e.g. a terminal success column reads green even if it's called `Shipped`, `Hired`, or `Live`; a column meaning a card is stuck reads red whether it's `Blocked`, `On Hold`, or `Rejected`; an early holding column reads gray whether it's `Backlog`, `Ideas`, or `Inbox`. When several columns share a sense (two active-work stages), it's fine to keep a couple uncolored or reuse a color rather than force eleven distinct hues. Name columns for workflow stages, keep card titles to a short task phrase, and let column length convey WIP instead of annotating counts. Card color is separate from column color: color cards by owner or priority with a tag group, and if you use one, tag EVERY card — an untagged card currently inherits the first tag value (mislabeling it), so omit the tag group entirely for cards you want left uncolored.

<!-- TIPS end -->

### 11.1 Declaration

```
kanban [Title]
```

### 11.2 Columns

Columns represent workflow stages and must flow left-to-right from least-done to most-done (e.g., Backlog → In Progress → Done). Every column should be a stage that cards pass through. Don't create columns for non-workflow concepts like gates, criteria, or definitions of done — use a tag instead (e.g., `type: Gate`).

**Color cards by owner / priority** — declare a `tag <Name> as <alias>` group (§1.3), then assign each card `<alias>: <Value>` in its same-line metadata. Each tag value draws on the card as a chip tinted with the value's colour; the group name shows on hover and in the legend:

```
tag Crew as c
  Alice blue
  Bob green
[Todo]
  Task one c: Alice
  Task two c: Bob
```

```
[Column Name]
[Column Name] color wip: 3
```

### 11.3 Cards (Indented Under Columns)

```
[To Do]
  Card title priority: High, c: Owner
    Detail text (indented deeper)
```

### 11.4 Options

- `no-auto-color` (boolean; auto-coloring is on by default)
- `hide`
- `lane-by GroupName` — slice the board into lanes, one per value of a tag group. Portable view-state the app writes when the reader picks a lane group. A lane is only a swimlane-chart `lane` row or a `lane-by` row; a `[Group]` header draws a group.

---

## 12. Sitemap Diagrams

<!-- TYPE:sitemap -->

<!-- TIPS start -->

**Styling tips:** Build a real navigation graph, not a flat column of boxes. Three things make a sitemap read well, and a good one uses all three. (1) **Cluster pages into `[Area]` group sections** when the site has distinct areas — e.g. `[Shop]`, `[Account]`, `[Admin]` — indenting each page under its bracket header, and leave only the true entry page (`Home` / `Landing`) at the top level. (2) **Show how a visitor moves** with an indented labeled arrow under the source page: `-submit-> Home`, `-checkout-> Payment`, `-back-> Dashboard`, where the label is the action or link text. Every arrow target must be declared as its own page; an arrow can point at a whole area with `-> [Admin]`. If pages share no links you've drawn a list, not a sitemap — connect them. (3) **Classify pages with a colored tag group**, so the legend organizes the map by meaning rather than by position. Declare a facet with colored values and assign it to every page in same-line metadata — access level works well: `tag Access` with `Public green`, `Member blue`, `Admin red`, then `Pricing Access: Public`; or a functional facet (`Browse`, `Purchase`, `Admin`). A second tag group for page kind (`Landing purple`, `Form orange`, `Content cyan`) adds a second color dimension. Reason about which facet actually distinguishes this site's pages rather than reaching for a fixed list. Keep the tree shallow and order siblings by prominence.

<!-- TIPS end -->

### 12.1 Declaration

```
sitemap [Title]
```

### 12.2 Pages (Indentation = Hierarchy)

```
Home
  About
  Pricing Auth: Public
    Enterprise
  Blog
```

A sitemap draws as a top-down **page tree**. Indentation is the tree: a page indented under a page is its child, joined by a grey elbow line. Top-level `[Group]` boxes hang under the **first** top-level page, so `Home` followed by `[Shop]` and `[Account]` is one tree — put the entry page first. Each later top-level page starts its own tree beside the first; with no top-level page, the groups stand side by side. A page's metadata draws as chips under its name, tinted by tag colour.

### 12.3 Arrows

```
Home
  -pricing-> Pricing
  -login-> Login
```

Arrows can target containers using bracket syntax:

```
Home
  -> [Port Market]
[Port Market]
  Shop
  -> [Warehouse]
[Warehouse]
  Storage
```

All permutations supported: node→group, group→node, group→group. Brackets required to distinguish group targets from page targets.

Arrows are **not** the tree. Every arrow draws as a thin dashed line over the finished tree and never moves a card. An arrow aimed at a group ends at the edge of its box, and means "links to every page in it": one `-> [Actions]` under a hub page replaces an arrow to each page.

### 12.4 Containers

```
[Marketing]
  Pricing Auth: Public
```

A container draws as a dashed **box that holds its pages**, with its title at the top. **Down is order, across is choice:** the pages stack down inside the box, and a container nested in a container draws as a box in the box, side by side with its siblings under the parent's pages. A page in a container takes no child pages; nest a container instead.

```
[My Tickets]
  Tickets Home
    -> [Actions]
  [Actions]
    Forward
    Sell
    Donate
```

**Steps:** a bare `steps` flag on the container line says its pages come in order. Source order is the step order; the pages are numbered and joined by bold arrows down the box, so the main path needs no written arrows. `steps` changes the connector, never the direction. Arrows you do write (a `back`, a `declined`) stay dashed; an unlabelled arrow that only repeats a step is not drawn twice.

```
[Checkout] steps
  Cart
  Payment
    -declined-> Cart
  Confirmation
```

**A fork** is containers nested in a `steps` container: they are branches under the last step, not further steps, and each can be `steps` itself. An arrow from the last step to a branch's first page draws as a short line down to it.

```
[Purchase] steps
  Pick Seat
  Guest Or Member
    -member-> Member Payment
    -guest-> Guest Payment
  [Member] steps
    Member Payment
    Member Receipt
  [Guest] steps
    Guest Payment
    Guest Receipt
```

`steps` and `collapsed` combine in either order: `[Checkout] steps collapsed`.

**On every page:** a bare `global` flag at the end of a page line or a container line marks pages that every page links to — a logout, a sign-in, an account bar. They leave the tree, wherever they are written, and draw together in one box titled "On every page", with no line from the tree and no arrows. Do not write an arrow from each page to them. Arrows you do write to or from them still draw. `global` combines with `steps` and `collapsed` in any order. A page named `global` stays a page.

```
Home
[Shop]
  Catalog
  Cart
Login global
Logout global
```

**Collapse:** a bare `collapsed` flag at the end of a page line or a `[Container]` line (`Products collapsed`, `[Shop] collapsed`) starts it folded. Every render path draws the fold with the collapse bar and a hidden-page count. Only a page with children or a container with pages folds.

### 12.5 Node Descriptions

```
// Bare keyword form (DEPRECATED — emits a warning; prefer description: above)
About
  description: Company history and team bios

// Same-line metadata form
Pricing description: Compare plans and features

// Multi-line
Blog
  description: Engineering and product updates
  description: Published weekly
```

- `description` keyword required (bare prose lines are not auto-detected as descriptions)
- Multiple `description` lines accumulate into a multi-line description
- Supports inline markdown: `**bold**`, `*italic*`, `` `code` ``, `[links](url)`
- `- bullet text` renders as `• bullet text`

### 12.6 Options

- `direction-lr` / `direction-tb` (booleans, last one wins; default is TB). `direction-lr` turns the tree on its side and swaps a box's axes: its pages run right, and nested containers stack to their right

---

## 13. Gantt Charts

<!-- TYPE:gantt -->

<!-- TIPS start -->

**Styling tips:** group tasks under labeled phases; mark milestones as zero-duration; color by workstream or status with a tag group; keep task names to a short verb phrase; draw dependencies only where they actually drive the schedule.

<!-- TIPS end -->

### 13.1 Declaration

```
gantt [Title]
```

### 13.2 Options (Space-Separated, NO Colon)

```
start-date 2026-03-15
// mark the present (§2B.1); or a date: now-marker 2026-03-27
now-marker now
critical-path
no-dependencies
// one lane per Team value
lane-by Team
```

`start-date` is optional. Without it the axis reads `Week N` / `Month N` / `Quarter N` (unit chosen from the span), weekends are not shaded, and `now-marker`, dated `holiday` and dated `marker` warn and are dropped.

**Color by workstream / status** — declare a `tag <Name> as <alias>` group (§1.3), then assign each task `<alias>: <Value>` in its same-line metadata:

```
tag Phase as p
  Build blue
  Test green
[Tasks]
  Design 5d p: Build
  QA 3d p: Test
```

### 13.3 Holidays

```
holiday
  2024-02-19 Presidents Day
  2024-05-27 -> 2024-05-29 Memorial Weekend
```

### 13.4 Workweek

```
workweek mon-fri
workweek sun-thu
```

Top-level directive (not nested under `holiday`).

### 13.5 Eras

**Flat form:**

```
era 2026-04-06 -> 2026-04-10 Conference purple
```

**Block form:**

```
era
  2026-04-06 -> 2026-04-10 Conference purple
  2026-06-01 -> 2026-06-05 Sprint Review blue
```

### 13.6 Markers

**Flat form:**

```
marker 2026-03-27 Board Review
```

**Block form:**

```
marker
  2026-03-27 Board Review
  2026-06-15 Release green
```

### 13.7 Groups

```
[Backend] t: Engineering
```

Bracket syntax only. A group draws as a band with a header row; it is not a lane. `lane-by` cuts the chart into lanes by a tag instead.

Reach a task in another group as `[Backend].Deploy`, or `[Backend].[API].Deploy` for a nested group: the brackets are required (§1.7). A bare name is one task label, dots and all.

### 13.8 Tasks

```
Database Schema duration: 20bd, p: Foundation, progress: 100
API Integration duration: 10bd, t: Engineering
Launch Day duration: 0d
Setup start: 2026-03-15, duration: 30d
Design Review start: 2026-04-01
```

A task line MUST have `duration:` or `start:` (or both) in its metadata.
Duration units: `min`, `h`, `d`, `bd` (business days), `w`, `m`, `q`, `y`, `sprint` (sprints: `3sprint`; `s` is seconds, on timeline only). A duration is a number then a unit with no space: `Design 3 days` is the error `E_DURATION_WORDS`, write `Design 3d`.
Span limit: a gantt covers at most 36525 days (100 years). A longer duration, offset, lag, sprint length or holiday range, holiday ranges longer than that together, or a schedule reaching past it, is an error (`E_GANTT_SPAN_TOO_LONG`) and the chart is not drawn.
Uncertain: `duration: 10bd?` (trailing `?` on the value)
Progress: `progress: 80` in metadata (integer 0–100)

### 13.9 Dependencies (Indented Under Tasks)

```
API Integration duration: 10bd
  -> E2E Testing
  -> Launch Day offset: 10bd
  -3w-> Handover 2d
  --2d-> Docs 3d
```

`-3w->` is a lag (the target starts 3 weeks after the source ends); `--2d->` is a lead (2 days before). Nothing else goes between `-` and `->`: gantt reads no dependency type and no text label, so `-SS+2d-> X` and `-blocks-> X` are the error `E_INVALID_DEPENDENCY` and the line is not read.

### 13.10 Parallel Scheduling

Sibling tasks (and sibling groups) run in **parallel by default** — no
keyword is needed. Use indented `->` arrows to express the sequencing you
want; anything left un-chained starts together at the parent's start.

```
[Backend]
  Schema duration: 20bd
[Frontend]
  Wireframes duration: 10bd
```

> The `parallel` keyword was removed at 1.0 (now silently ignored — no dedicated error since 0.43.0).

---

## 13A. PERT Diagrams

<!-- TYPE:pert -->

<!-- TIPS start -->

**Styling tips:** Name each task as a short action and wire the real finish-to-start dependencies — branch and merge them so the critical path and per-task slack become meaningful. Give one most-likely estimate per task (the engine derives optimistic/pessimistic), or explicit O/M/P when you know them.

<!-- TIPS end -->

PERT diagrams visualize project networks with three-point duration estimates, surfacing critical path, slack, and project μ/σ. Each activity renders as a node card (rectangle, or diamond for milestones); dependencies are arrows between them. Monte Carlo simulation runs automatically whenever any activity carries duration data.

```
pert Pirate Voyage
time-unit w
default-confidence medium

voyage approved 0
  -> recruit crew

recruit crew 1 2 4 as rc confidence: low
  -> load powder

load powder 0.5 1 2
  -> sail to atoll

sail to atoll 3 5 8
  -> count gold
  -> repair hull

count gold 0.5
  -> divvy shares

repair hull 2 3 5 confidence: low
  -> divvy shares

divvy shares 1 2 3
```

### Directives

| Directive                       | Effect                                                                                                                                                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `time-unit <unit>`              | Unit for bare-number durations (default `d`); accepts `min`, `h`, `d`, `bd`, `w`, `sprint` (sprints)                                                                                                                                                                      |
| `default-confidence <level>`    | M-only heuristic: `high`, `medium`, `low`, or a custom `O/P` factor pair (e.g. `0.6/2.5`)                                                                                                                                                                                 |
| `direction-lr` / `direction-tb` | Layout direction booleans (last one wins; default `LR`)                                                                                                                                                                                                                   |
| `node-detail <compact\|full>`   | Visual density; `full` adds slack bars and σ-as-border-thickness                                                                                                                                                                                                          |
| `no-analysis`                   | Bare flag — hide the analysis layer (tornado + S-curve). The layer renders by default whenever Monte Carlo ran; this suppresses it. An explicit `viewState.an` (app toggle / Snapshot link) overrides it. The project subtitle is not part of the layer and still renders |
| `trials <N>`                    | Canonical Monte Carlo trial count, at most 100000 (`< 100` clamps to analytical)                                                                                                                                                                                          |
| `seed <N>`                      | Mulberry32 PRNG seed for deterministic runs                                                                                                                                                                                                                               |
| `scrubber-trials <N>`           | Fast-MC trials for the interactive duration scrubber                                                                                                                                                                                                                      |
| `start-date <YYYY-MM-DD>`       | Anchor the forward pass — accepts the literal `now`                                                                                                                                                                                                                       |
| `end-date <YYYY-MM-DD>`         | Anchor the backward pass (mutually exclusive with `start-date`)                                                                                                                                                                                                           |
| `sprint-length <duration>`      | Sprint length when sprint mode is active (default `2w`)                                                                                                                                                                                                                   |
| `sprint-number <N>`             | Starting sprint label N — cells render as `S<N+offset>` (default `1`)                                                                                                                                                                                                     |
| `sprint-start <YYYY-MM-DD>`     | Optional ISO date the starting sprint begins on                                                                                                                                                                                                                           |
| `active-tag <GroupName>`        | Pre-expand a tag group + drive node fill                                                                                                                                                                                                                                  |

Sprint mode activates automatically when `time-unit sprint` is set, or explicitly when any `sprint-*` directive appears. ES/EF/LS/LF cells then render as `S5`, `S7`, etc.

### Activities

An activity is `<name> [<durations>] [as <id>] [k: v, ...]`. Durations follow the name, separated by spaces or commas:

| Form                 | Meaning                                                        |
| -------------------- | -------------------------------------------------------------- |
| `recruit crew 1 2 4` | Three-point estimate: O M P (in the active `time-unit`)        |
| `recruit crew 2`     | M-only; parser fills O and P from `default-confidence` factors |
| `celebrate`          | TBD: no estimate; downstream activities inherit `?`            |

Two-number durations are rejected (the parser cannot disambiguate O+M, M+P, or O+P). Universal alias syntax per §2A applies: `recruit crew 1 2 4 as rc`. Names containing the literal token `as` parse cleanly when no actual alias suffix is appended (`serve as quartermaster 2 3 5`).

### Milestones

Milestones are zero-duration nodes rendered as diamonds. Declare them as zero-duration activities using the standard grammar — there is **no** `milestone` keyword:

```
voyage approved 0
landfall 0 0 0
```

Both forms render as diamonds and participate in the dependency graph and critical-path computation.

### Dependencies

Indented `-> dest` lines under an activity declare a dependency from that activity to `dest`. Destinations must reference a **previously-declared** activity name or alias — inline forward-declaration on the arrow line is rejected.

#### Edge types and lag/lead

Edges default to **Finish-to-Start (FS) with zero lag**. The arrow may carry an inline label between two dashes to override either piece:

| Syntax         | Meaning                             |
| -------------- | ----------------------------------- |
| `A -> B`       | FS, 0 lag (default)                 |
| `A -SS-> B`    | Start-to-Start                      |
| `A -2d-> B`    | FS with +2d lag (lag-only shortcut) |
| `A -SS+2d-> B` | SS with +2d lag                     |
| `A -FF-1d-> B` | FF with -1d lead (negative lag)     |
| `A -SF+3d-> B` | SF with +3d lag                     |

| Type | Constraint          | Use case                        |
| ---- | ------------------- | ------------------------------- |
| FS   | `B.ES ≥ A.EF + lag` | Default; sequential work        |
| SS   | `B.ES ≥ A.ES + lag` | Parallel start                  |
| FF   | `B.EF ≥ A.EF + lag` | Synchronized finish             |
| SF   | `B.EF ≥ A.ES + lag` | Rare; included for completeness |

Type names are case-insensitive. Lag amount inherits the diagram's `time-unit`; per-edge unit overrides are accepted (`-SS+2d->`, `-FF+4h->`). A `-` sign denotes a **lead** (overlap). Non-default edges paint a small midpoint label (`SS +2d`, `FF -1d`); FS+0 edges stay clean. Every `->` is independently FS — there is no `default-edge-type` directive. Any other text in the slot (`-blocks->`, `-XY->`) is the error `E_INVALID_DEPENDENCY`.

### Groups

Bracketed `[group-name]` blocks cluster activities. Whether a group renders as a hammock super-edge or a tinted cluster rectangle is auto-detected from edge topology — single entry + single exit collapses to a hammock; multi-entry or multi-exit renders as a cluster.

```
[outfit ship]
  recruit crew 1 2 4
    -> load powder
  careen hull 1 1.5 2.5
    -> load powder
  load powder 0.5 1 2
    -> sail to atoll

sail to atoll 3 5 8
```

Groups can author a bare `collapsed` trailing flag (§1.8) to start collapsed.

### Same-line metadata

| Key                             | Where           | Meaning                                                                           |
| ------------------------------- | --------------- | --------------------------------------------------------------------------------- |
| `confidence`                    | activity        | Per-activity override of `default-confidence` (`high` / `medium` / `low` / `O/P`) |
| `collapsed`                     | group           | bare trailing flag (§1.8) — start the group collapsed                             |
| tag aliases (e.g. `c: Captain`) | activity, group | Resolves to the declared tag group; drives node fill when the group is active     |

### Tags

PERT uses the universal tag system. Declarations live above the diagram body and apply to activities and groups via same-line metadata:

```
pert Pirate Voyage by Crew Role
time-unit w

tag Crew as c
  Captain red
  Bosun orange
  Quartermaster blue

recruit crew 1 2 4 c: Quartermaster
load powder 0.5 1 2 c: Bosun
```

The first declared tag group is active by default and colors nodes; `active-tag <GroupName>` only matters with two or more groups when you want a non-first group active, and `active-tag none` suppresses coloring entirely. When a group is active, the activity card's middle (name) band picks up the tag color while the border continues to communicate criticality. Milestone diamonds adopt the tag color across the full pill.

### Date anchoring

`start-date YYYY-MM-DD` anchors the forward pass; `end-date YYYY-MM-DD` anchors the backward pass. They are mutually exclusive. When anchored, ES / EF / LS / LF cells render as calendar dates and slack normalizes to days. `start-date now` and `end-date now` resolve to today each time the chart is drawn (§2B); a Snapshot link carries `now` as written.

In backward mode with Monte Carlo active, the S-curve reframes its percentile reference lines from _finishes_ to _latest-safe starts_ — higher confidence demands an earlier start. A latest-safe-start date that falls in the past relative to the parse-time today date draws dashed with a `(past)` suffix on its label.

### Critical path and analysis

Forward/backward pass, slack, M-world critical path, and project μ/σ are always computed. Critical-path activities and edges paint with a red border (`palette.colors.red`) in analytical mode. When Monte Carlo runs (any non-milestone activity has a duration), criticality is banded by the criticality index: red ≥ 0.80, orange ≥ 0.50, yellow ≥ 0.25, green ≥ 0.10, blue ≥ 0.02. The project subtitle reports expected duration and σ; the S-curve's reference lines report the P50/P80/P95 dates. Activities downstream of a TBD activity render `?` for ES/EF/LS/LF/slack and dashed borders.

See spec §13A for full date-anchoring semantics, S-curve axes, and diagnostic codes.

---

## 13AA. Family Diagrams (genealogy)

<!-- TYPE:family -->

<!-- TIPS start -->

**Styling tips:** Two line shapes carry the whole tree: a **person line** (`Anne b: 1665, sex: f`) and a **union line** (`Anne + Jack m: 1701`), with children indented under the union. Declare each person **standalone** with their full metadata — per-side metadata on a union line is unsupported and re-stating a name just re-references the same person. Set `sex:` so cards color (m→blue, f→purple), but **treat the legend as the real sex channel**: blue and purple separate weakly under the 25% tint, so where color-vision matters distinguish with a `tag` group (labeled legend entries) instead. Reuse a name in a second union for remarriage (one card, two bars); a lone person with indented children is a single parent; a bare trailing `adopted` token marks an adopted child.

<!-- TIPS end -->

### Declaration

```
family [Title]
```

### Unions, children, remarriage

A **union line** joins a couple with `+`; children are indented beneath it. Union-level metadata is only `m` (marriage year). Reuse a name to remarry; a lone person with indented children is a single parent.

```dgmo
family The Rackham Line

Elizabeth Swann b: 1687, sex: f, occupation: Pirate King
"Will Turner" b: 1685, sex: m

Elizabeth Swann + "Will Turner" m: 1729
  Henry Turner sex: m

Henry Turner + Carina Smyth m: 1751
  Joshamee sex: m
  Anna adopted, sex: f
```

- **Person metadata** (fixed GEDCOM-flavored keys): `sex` (`m`/`f` → node color), `b`/`d` (birth/death year → a year-range row), `bp`/`dp` (birth/death place), `occupation`, `military`, `education`, `religion`, `burial`. Union-level: `m`. Unknown keys warn.
- **Adoption:** a bare `adopted` token on a child line draws a dashed drop edge. A person literally named "Adopted" must be quoted.
- **Divorce:** a bare `divorced` token on a union line (`A + B m: 1980 divorced`) draws a dashed marriage bar; children still attach.
- **Deceased:** a person with a death year (`d:`) is auto-marked with a muted dagger (†) — derived, no syntax; add `no-daggers` to hide it.
- **Children** are auto-ordered eldest→left by birth year (`b:`); undated children keep declaration order.
- **Compact siblings:** when a tree would render wider than a slide and more than twice as wide as it is tall, a couple's children who have no spouse and no children of their own stack in a column under them, eldest on top, joined by a line down the side. They stay in their generation's row.
- **Unknown/private person:** a bare `?` renders a faint, solid-bordered, name-only placeholder card; each `?` is a distinct person.
- **`generations`** (option): draws a left gutter of Roman-numeral generation labels (`Gen I`, `Gen II`, …) plus subtle zebra shading behind alternating generations.
- **`highlight <name>`** (directive): dims everyone outside that person's bloodline (ancestors + descendants + spouses stay lit).
- **`active-tag <Group>`** (option): picks which tag group colours the cards when there are two or more (the built-in Sex group counts); `active-tag none` turns colouring off.
- **Sex → color:** `sex: m` → blue, `sex: f` → purple, unset → gray (25% tint). An explicit `tag`/inline color overrides the sex color.
- The union split cuts `m:` metadata first, THEN splits `+` within the name region — so a `+` inside a quoted name (`"Anne + Jack"`) or a metadata value never mis-splits. Per-side `key: value` metadata on a union line is not supported — declare the person standalone.

---

## 13B. Swimlane Diagrams

<!-- TYPE:swimlane -->

<!-- TIPS start -->

**Styling tips:** Give each lane a color and let nodes inherit it — reach for a `tag` group only when you need a _second_ dimension (e.g. risk) that deliberately breaks lane color. Echo the gateway/terminal delimiters (`<Review>`, `(Paid) success`) even though bare names also resolve — it keeps the source self-documenting. Put every edge label _inside_ the arrow (`-invalid->`), never as a trailing word.

<!-- TIPS end -->

Swimlane diagrams model a cross-functional process: actors/systems are **lanes**, the process flows along the flow axis (`direction-lr` default, `direction-tb` transposes), and optional `[Phase]` columns group steps into stages. Nodes are tasks (bare), gateways (`<X>` exclusive, `<+ X>` parallel, `<o X>` inclusive, `<* X>` event-based), events (`(X)`), and subprocesses (`[[X]]`). BPMN's everyday elements are built in — pools, message flow, event triggers, task markers, boundary events, data and notes (see **BPMN** below). A `lane` block **owns its edges** — nodes and their outgoing `->` edges are written inline, no separate flow block. A back-edge to an earlier node draws a routed loop.

```
swimlane Weekly Publishing
direction-lr

lane Writer gray
  Draft Post -> Review
  Revise -> Review
lane Editor blue
  <Review>
    -changes-> Revise
    -ok-> Schedule
  Schedule -> Publish
  Publish -> Promote
lane Social green
  Promote
```

### Structure

- `lane <Name> [color]` declares a row (occupant-neutral; person, system, or org) **and opens its block** — the indented lines beneath are its nodes and their inline edges. The trailing color (§1.5) tints the band and is the default node fill. Lane order is first-appearance; re-opening a lane resumes it.
- A node is owned by the lane where it is a **line-head** (bare node or arrow source); elsewhere the name is a reference. References may point forward. Names are **lane-scoped** — resolve own-lane-first → global-unique → ambiguous; qualify a shared name `Lane.Node`.
- An unresolved target auto-creates only if **delimited** (`(…)`/`<…>`/`[[…]]`, taking the edge's lane/phase); an unresolved **bare task** is `E_UNDECLARED_TARGET` (typo protection).
- `[Phase]` opens a phase column (3-deep: phase ▸ `lane` block ▸ nodes). With no `[Phase]`, the diagram is 2-deep (lane ▸ nodes). A node's phase membership can only push it right, never left of its column.

### Node tokens

| Token                  | Meaning                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Submit Claim`         | task                                                                                                            |
| `<Validate>`           | exclusive (XOR) gateway — an X in the diamond, the label above it                                               |
| `<+ Fork>`             | parallel (AND) gateway                                                                                          |
| `<o Which checks?>`    | inclusive (OR) gateway                                                                                          |
| `<* Wait for reply>`   | event-based gateway (the first event wins)                                                                      |
| `<+> as join`          | unlabelled gateway named `join` for other lines to point at (any of the four); `join` is an alias token (§2A.2) |
| `(Start)`              | event                                                                                                           |
| `(!Rejected)`          | error event (`!` prefix → red, a lightning mark)                                                                |
| `(Paid) success`       | success event (trailing word → green); also `terminate`                                                         |
| `(Reply) message`      | message event; also `timer` and `signal`                                                                        |
| `[[Inspect Property]]` | subprocess (collapsible)                                                                                        |

**An event's circle comes from where it sits:** no inbound `->` is a start (thin circle), no outbound `->` is an end (thick circle), anything between is mid-flow (double ring). `~>` does not count.

### Flow & color

- Edges use **in-arrow labels** (`A -invalid-> B`), chain (`A -> B -> C`), and fan out when an indented `-label-> Target` group sits under a bare source header.
- Color cascade (first match wins): active **tag** value → **event/symbol** type (`(!x)`→red, `(x) success`→green, gateways neutral) → **lane** shade.

### BPMN

The everyday part of BPMN 2.0 (not the whole standard, and no BPMN XML):

```
swimlane Insurance claim

pool Customer
  ~> Claim received

pool Insurer
  lane Claims Agent blue
    (Claim received) message -> Check policy
    Check policy type: service, store: Policy DB
      -> <Amount over 5k?>
    <Amount over 5k?>
      -yes-> Adjuster review
      -no-> Auto approve
    Auto approve type: service, note: Under 5k, no person reviews the claim
      -> <> as merge

  lane Adjuster orange
    Adjuster review type: user
      -> [[Inspect property]]
      (5 days) timer -> Escalate
    [[Inspect property]] -> merge
    Escalate type: user -> (Escalated)

  lane Finance green
    merge -> <+> as split
    split
      -> Notify customer
      -> Pay claim
    Notify customer type: send
      -> <+> as join
      ~> Customer
    Pay claim type: service -> join
    join -> (Paid)
```

| Element                               | Write                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pool                                  | `pool Insurer` at indent 0; its `lane` blocks indent under it                                                                                                      |
| Outside party (collapsed pool)        | `pool Customer` with no lanes — it can only send or receive `~>`                                                                                                   |
| Message flow                          | `A ~> B` — dashed, open circle at the source, hollow head; only between different pools (a pool itself can be either end)                                          |
| Message / timer / signal event        | `(Claim received) message`, `(Every Monday) timer`, `(Alarm) signal`                                                                                               |
| Task marker                           | `Review type: user` — also `service`, `manual`, `script`, `send` (filled envelope), `receive` (hollow envelope)                                                    |
| Boundary event                        | an event line indented under a task: `(5 days) timer -> Escalate` sits on the task's bottom edge (right edge in `direction-tb`); its arrow is the exception path   |
| Unlabelled gateway                    | `<>`, `<+>`, `<o>`, `<*>` with `as name` (§2A)                                                                                                                     |
| Data store / data object / annotation | `store: Policy DB`, `data: Claim form`, `note: Under 5k…` on a node, joined by a dotted line. `note:` runs to the end of the line, commas included, so put it last |

- A diagram with no `pool` lines is a plain swimlane, unchanged. Once a diagram has pools, every lane belongs to one (`E_SWIMLANE_LANE_OUTSIDE_POOL`).
- `~>` inside one pool (or with no pools) is `E_SWIMLANE_MESSAGE_SAME_POOL` — use `->`. A node or `->` in a lane-less pool is `E_SWIMLANE_COLLAPSED_POOL`.
- An unknown `type:` value is `E_SWIMLANE_UNKNOWN_TASK_TYPE`; a gateway with no label and no `as` name is `E_SWIMLANE_UNNAMED_GATEWAY`.
- Left out for now, each `E_SWIMLANE_UNSUPPORTED`: pools together with `[Phase]` columns; escalation, compensation, conditional, cancel and link events; the key forms `timer:` / `message:` / `signal:` (a trigger is a trailing word on an event).
- Edges never pass through a node box: the layout routes around every task, gateway, event and attachment.

---

## 14. Boxes and Lines Diagrams

<!-- TYPE:boxes-and-lines -->

<!-- TIPS start -->

**Styling tips:** Show one clear direction of flow, label each edge with the relationship rather than a bare arrow, and keep every box a short noun phrase. **Color by category with a tag group:** declare a `tag <Facet> as <alias>` with a distinct color per value, then assign each box `<alias>: <Value>` so like things share a color and unlike things visibly differ — pick the facet that actually divides this system (tier: `Client`/`Edge`/`Compute`/`Data`, ownership, internal vs external, stateful vs stateless) rather than coloring at random. **Organize when it gets busy:** with more than ~4 boxes there is almost always a structure to surface — cluster the boxes that belong together into `[Group]` sections (a backend tier, a region, a subsystem) and draw edges to the group with `-> [Group]` where a whole cluster is the target. A flat row of many boxes is a missed opportunity; derive the grouping from how the parts relate. The `[Group]` brackets handle spatial clustering and the tag group handles color — use both, and they can cut across each other (e.g. group by subsystem, color by tier).

<!-- TIPS end -->

### 14.1 Declaration

```
boxes-and-lines [Title]
```

Requires explicit first line — no heuristic detection. Default direction is left-to-right.

### 14.2 Nodes

```
NodeLabel
NodeLabel key: value, key2: value2
NodeLabel description: Some text here
```

Nodes are created explicitly or implicitly (when referenced in edges). All nodes render as uniform rounded rectangles.

The `description` key is extracted as a dedicated field and not stored in metadata.

### 14.3 Edges

```
Source -> Target
Source -> Target key: value
Source -label-> Target
Source <-> Target
Source <-label-> Target
```

Indented shorthand (source from preceding node):

```
API description: Main gateway
  -routes-> UserService
  -routes-> ProductService
```

Same-line metadata on edges:

```
A -reads-> DB frequency: High
```

Arrow chains — one edge per leg, each label on its own leg; trailing metadata applies to every leg:

```
Web -calls-> API -reads-> DB
```

### 14.4 Groups

```
[Group Name]
  indented nodes...

[Group Name] key: value
  indented nodes...
```

Nested groups (max depth 4; a fifth level warns `W_GROUP_TOO_DEEP` and its members join the group above):

```
[AWS]
  [us-east-1]
    [Private Subnet]
      [App Tier]
        API
        DB
```

Group metadata cascades to children (node metadata overrides). Nodes already declared above can be referenced inside groups to assign membership.

A bare `collapsed` flag on the group line (`[AWS] collapsed`, or `[AWS] color: blue, collapsed`) starts the group folded: it draws as one pill with a member count and the collapse bar, and its edges end on the pill.

A `direction-tb` or `direction-lr` line indented inside a group lays out that group's members on that axis, while the rest of the diagram keeps its own. The group is laid out on its own and placed in the outer layout as one block, and lines to or from its members end on the member they name. A direction that matches the axis around the group changes nothing. Groups nested inside it follow its axis unless they carry their own line:

```
boxes-and-lines Release Train
direction-lr

Pull Request -> Lint
Sign-off -> Deploy

[Checks]
  direction-tb
  Lint
  Tests
  Sign-off

Lint -> Tests
Tests -> Sign-off
```

### 14.5 Group-Targeted Edges

Node-to-group and group-to-group edges use bracket syntax `[Group Name]`:

```
API -> [Backend]
[Backend] -> [Frontend]
[Region A] <-> [Region B]
[Region A] -VPN-> [Region B]
```

Indented shorthand also supports groups (place arrow directly after group header):

```
[Backend]
  -> [Frontend]
  DB
  Cache
```

### 14.6 Directives

- `direction-tb` — top-to-bottom layout; `direction-lr` restates the `LR` default (booleans, last one wins). Indented inside a group it sets that group's axis only (§14.4)
- `heat <Label> [low] [high]` — name a numeric colour ramp (see §14.8); one trailing color sets the high hue over a neutral low, two set explicit `low high` ramp endpoints (pairs with the `heat:` key)
- `no-value` — suppress the per-box numeric value labels (values render by default)
- `same-rank A, B, …` — lay the named boxes out on one rank (one column in `LR`, one row in `TB`). Boxes only, two or more; a set where a line already runs from one member to another (directly or through other boxes) cannot share a rank, so it is ignored with a warning
- `order A, B, …` — boxes of the set that share a rank and a group keep this order across it (top to bottom in `LR`, left to right in `TB`). The comma is required, so a box named `order queue` stays a box. Pair it with `same-rank` to pin both the rank and the order

```
boxes-and-lines
direction-tb
Client -> API
API -> DB
Client -> Cache
Cache -> Worker
Worker -> Queue
same-rank DB, Queue
order Cache, API
```

Hints can go anywhere at column 0 and may name boxes declared after them. A diagram with a hint is laid out by the hint-aware engine alone, so adding one can move boxes it does not name.

An invisible line `A ~~ B` at column 0 ranks and orders `B` after `A` exactly as `A -> B` would, but nothing is drawn: no path, no arrowhead, no label, and the layout's crossing and overlap scoring never sees it. Use it to push a box one rank on without connecting it. It names boxes only, never creates one, and may name boxes declared after it; an unknown name, a group, or a box joined to itself is warned and the line ignored. It counts as a line for `same-rank`, so `same-rank A, B` after `A ~~ B` is ignored with a warning. Like a hint, it hands the diagram to the hint-aware engine.

```
boxes-and-lines
Client -> API
API -> DB
Client -> Docs
DB ~~ Docs
```

### 14.7 Options

- `active-tag GroupName` — set active tag group for coloring
- `active-tag none` — suppress tag coloring
- `active-tag <metric>` — make the value ramp the active dimension (see §14.8)
- `hide team:Backend, team:Frontend` — hide nodes with matching tag values (colon syntax for tag:value)

### 14.8 Value metric (numeric ramp)

Boxes can carry a numeric measure that drives a continuous color ramp — a
choropleth-style "heat dimension" alongside the categorical tag groups.

```
boxes-and-lines Fleet Crews
heat Crew blue

Flagship heat: 120
Frigate heat: 40
Sloop heat: 12
Flagship -> Frigate
Flagship -> Sloop
```

- `heat: <number>` on any box records its measure (a reserved metadata key —
  lifted out, never rendered as a tag). Non-numeric values are an error.
- `heat <Label> [low] [high]` names the dimension and optionally sets the
  ramp endpoint colors: no color → primary hue / neutral low; one color → that
  high hue / neutral low; two → explicit `low high` (e.g. `heat Risk green
red`). Order is literal — polarity (good vs bad) is your choice. Two colors
  fade straight from one to the other, with no midpoint hue added between them.
- The ramp anchors at `0` for all-non-negative data, else at the data minimum.
- The heat ramp is the resting-active dimension whenever any box has a
  `heat:` (so heat shading works in static export with no interaction).
  `active-tag <tag-group>` switches to a tag group; `active-tag none` suppresses
  tinting; `active-tag <heat-label>` forces the heat ramp. On a name collision
  between a tag group and the heat label, the tag group wins.
- When the heat ramp is active, every box tints along the min→max ramp and the
  legend shows a gradient capsule; boxes without a `heat:` get a neutral fill.
- Each box's number also prints as text by default; suppress with `no-value`.

### 14.9 Tag groups (categorical color)

Color boxes by a category. Declare a `tag <Facet> as <alias>` group (§1.3) with one color per value — **values are indented under the `tag` header**, one per line, color as a trailing word — then assign each box `<alias>: <Value>` in its metadata. Do **not** write the values as `<alias> <Value>` lines; that is not the grammar.

```
boxes-and-lines Service Map
tag Tier as t
  Client blue
  Edge teal
  Compute green
  Data purple

[Client]
  Web App t: Client
[Edge]
  API Gateway t: Edge
[Compute]
  Auth Service t: Compute
[Data]
  Postgres t: Data
```

The tag group (color) composes with `[Group]` clustering (spatial) and can cut across it — group by subsystem, color by tier. The group must be declared before any content line (§1.3).

---

## 15. Timeline Diagrams

<!-- TYPE:timeline -->

<!-- TIPS start -->

**Styling tips:** label each event with a date and a terse headline; keep entries in chronological order; color by era or category with a tag group; merge minor events rather than crowding the axis.

<!-- TIPS end -->

### 15.1 Declaration

```
timeline [Title]
```

**Color by era / category** — declare a `tag <Name> as <alias>` group (§1.3), then assign each event `<alias>: <Value>` same-line:

```
tag Era as t
  Ancient blue
  Modern green
1500 Founding t: Ancient
2000 Boom t: Modern
```

### 15.2 Events

Events use **date-first syntax** — the date (or date range) leads, then the event name, with optional trailing same-line metadata (§1.4).

**Point event** (single date):

```
1718-05 Blockades Charleston p: Blackbeard
```

**Range event** (`->` between dates, spaces optional):

```
1716 -> 1717 Sails under Hornigold p: Blackbeard
```

**Duration event** (date + name + `duration:` metadata):

```
2026-03-20 Sprint 1 duration: 30d
```

**Datetime** (date with `HH:MM` or `HH:MM:SS` time component):

```
2026-03-20 14:30 Standup Meeting
2024-01-15 10:00:45 Max-Q
```

**BCE / ancient dates** (suffix `BCE`/`BC`; `CE`/`AD` are positive no-ops; a suffixed year may run past four digits, e.g. `10000 BCE`):

```
753 BCE Rome founded
27 BCE -> 14 CE Reign of Augustus
```

**Uncertain ending** (`?` suffix on end date or duration value):

```
1718 -> 1719? Rackham builds crew
```

Event type is determined by positional structure:

- single date → point event
- `date -> date` → range event
- single date + `duration:` → duration event

Date formats: `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `YYYY-MM-DD HH:MM`, `YYYY-MM-DD HH:MM:SS`, plus `YYYY BCE`/`BC`/`CE`/`AD`
Duration units: `s`, `min`, `h`, `d`, `bd` (Mon–Fri), `w`, `m`, `q`, `y`, any number of decimals (`1.125w`). A timeline has no sprints. `duration: 3 days` is the error `E_DURATION_WORDS`: write `3d`.

**Relative events** (no real dates — gantt's arrow line, §13.9 in the spec). An undated name line with a trailing duration is the first event; an indented `-> Next 4w` starts `Next` when its parent ends. Lag `-3w->` and lead `--2w->` work as in gantt. The axis counts `Week 1`, `Week 2`… (`Month N` / `Quarter N` for a long span), and an era or marker can name an event:

```
timeline Launch plan

era Kickoff -> Build Discovery and build blue

Kickoff 1w
  -> Build 4w
    -> Launch 0d
```

- An arrow line's length counts from minutes up: `5s` and `2sprint` are warnings and the length becomes `0d`.
- A trailing `1w` on an undated line is a length **only in a chart that has an arrow line**. With no arrows an undated line is no event, and a dated line's trailing `30d` stays part of its name (use `duration:`).
- Date the first event to anchor to real dates: `2026-06-01 Kickoff duration: 1w`, then the arrow lines unchanged. Undated targets take their dates from the schedule.
- A chart with no dated start drops a dated event, era, marker or `now-marker` with a warning. A cycle or an arrow to an unknown event is a warning, as in gantt.

**Week N / Month N / Quarter N in the date position** (no real dates, the rule of a gantt with no `start-date`, §13.2). `Week 3`, `Month 2` or `Quarter 4` stands where a date goes — an event, a range end, an era end, a marker. The axis counts in the unit written first, and tooltips read `Week N`, never a year:

```
timeline Product Launch
era Week 1 -> Week 11 Discovery
era Week 11 -> Week 35 Build blue
Week 3 Customer interviews done
Week 11 Build starts
Week 35 Beta release duration: 2w
```

- `Week N` is where week N starts, so `Week 1 -> Week 11` ends where week 11 starts, as `1716 -> 1718` ends where 1718 starts. Units may mix; each is placed to scale on the one axis. `duration:` works as on a dated event.
- A chart that uses one has no calendar: a dated event, era, marker or `now-marker` is dropped with a warning, and so is a dated event that starts an arrow chain, with its arrows. A range cannot mix `Week N` with a date (an error).
- `Week N` can start an arrow chain: `Week 2 Kickoff duration: 1w`, then `-> Build 4w` under it.

### 15.3 Eras

**Flat form:**

```
era 1716 -> 1718 Nassau Republic
```

**Block form:**

```
era
  1716 -> 1718 Nassau Republic
  1718 -> 1720 Woodes Rogers Era orange
```

### 15.4 Markers

**Flat form:**

```
marker 1718-07 Woodes Rogers arrives orange
```

**Block form:**

```
marker
  1718-07 Woodes Rogers arrives orange
  1720-01 End of Golden Age red
```

### 15.5 Groups

```
[Royal Navy]
  1718-07 Woodes Rogers arrives
```

A bare `collapsed` flag on the group line (`[Royal Navy] collapsed`, `[Royal Navy] blue collapsed`) starts the group folded to one summary row with the collapse bar. Groups fold only in the grouped layout.

### 15.6 Options (Space-Separated, NO Colon)

```
// opt out of group bands — flat, time-sorted layout
sort time
// one lane per value of a tag group
lane-by GroupName
// a full-height line plus a tab in the header (§2B.1)
now-marker now
```

`lane-by GroupName` is portable view-state the app writes when the reader picks a lane group. It takes priority over `[Group]` bands.

---

## 16. Data Charts

<!-- TYPE:bar -->

<!-- TIPS start -->

**Styling tips:** pick the form from the question — `bar` to compare categories, `line` for a trend over time, `pie` only for parts of one whole (≤6 slices); sort bars by value unless the category order is inherent (time, size); give one highlighted series a distinct color and keep the rest neutral; always label units.

<!-- TIPS end -->

### Conventions shared across all data charts

Every section under §15 follows the same two rules.

**Rule A — data rows are space-separated; commas are tolerated.** Spaces are the canonical separator. A comma in a value position is **accepted** since 0.43.0 (#28 reversed the short-lived hard error): a separator comma (`Q1 400, 700`) and a thousands grouping (`Revenue 1,000` → 1000) both parse. Still, write the canonical form — whole numbers without thousands commas (`1000`, or `1_000` if you want digit grouping), values separated by spaces. Every chart that reads numbers from a row does this. Inside a `key: value` pair (`heat: 1_000`) a comma separates pairs, so only `1_000` groups digits there.

```
Q1 400 700 300 500     ✅  canonical
Q1 400, 700, 300, 500  ⚠️  tolerated — spaces are canonical
Revenue 1000           ✅  canonical
Revenue 1,000          ⚠️  tolerated — parses as 1000; prefer 1000 or 1_000
```

**One number token on every chart.** A value may start with `+`, `-` or `−` (the true minus): `Change +3` and `Change −3` read on every chart type. A value never carries a symbol — `%`, `$ € £ ¥`, or a `k`/`M`/`B` suffix. Write the plain number and say how it prints with `format` (§16.1.4): `Share 12` plus `format percent`, `Revenue 5` plus `format currency USD`, `Users 1500` plus `format compact`. A symbol in the value slot is an error that names that fix. In a label it is label text (`Top 10% 5` is the label `Top 10%`). Percent fields (goal bands, gantt `progress`, infra `split`) keep their `%`.

```
Revenue 5              ✅  with `format currency USD` it prints $5
Revenue $5             ❌  write '5' and add the line 'format currency USD'
Users 1.5k             ❌  write '1500' and add the line 'format compact'
```

**Rule B — list-of-labelled-items directives (e.g. `series`, `columns`) prefer the indented one-per-line form.** Short one-line forms are tolerated for ≤3 items with no colour annotations or spaces.

```
series                            ✅  preferred
  Cloud Platform blue
  Legacy Suite red
  Mobile App green

series Cloud blue, Legacy red ⚠  tolerated; prefer the block
```

Parsers accept either form. The rules above are authoring guidance.

### 16.1 Simple Charts (bar, line, pie, polar-area, radar)

**Declaration:** `bar [Title]`, `line [Title]`, etc.

**Repeated labels.** On bar and line, every row's label is its own spot on the
x axis. On a **line**, a label used twice puts both rows on one spot — the line
doubles back — and the later row gets the warning `W_DUPLICATE_CATEGORY` naming
the first one's line (#2256). Make the labels unique, for example by adding the
date (`2026-11-22 07:00`). On a **bar**, a repeated name is the error
`E_DUPLICATE_BAR_CATEGORY`: the first row is drawn, and each repeat is flagged
with the line it repeats and not drawn (#2495). The same label under two
different cluster headers is two spots, on either chart.

**Multi-series:**

- **bar** — declare multiple series with a layout block header: `stack` (stacked
  bars, one bar per category), `group` (clustered, side-by-side) or `mirror`
  (two series back to back). `series` is **not** accepted on bar — the header
  names the layout.

  ```
  stack            // or: group
    Cloud Platform blue
    Legacy Suite red
  ```

  **`stack diverging`** (bar; survey / Likert form) replaces `stack` and
  centres each bar on 0. In its series block, the neutral series carries a
  trailing `neutral` flag, after its color:

  ```
  bar Crew Morale Survey
  orientation-horizontal
  stack diverging
    Strongly disagree red
    Disagree orange
    Neutral gray neutral
    Agree green
    Strongly agree blue

  Rations 10 20 10 30 30
  ```

  - Series declared before the neutral one grow left of 0 (down, on vertical
    bars); series after it grow right (up). Each side stacks nearest to the
    centre first, in declared order, so the bar reads in declared order.
  - The neutral segment is split, half left and half right of 0.
  - No `neutral` flag: with an even count the split falls between the two
    middle series; with an odd count the middle series is neutral.
  - More than one `neutral` flag is an error; the first one is used.
  - Vertical and `orientation-horizontal` (the common survey form) both work.
  - Values are magnitudes: value labels and hover show each segment's own
    value, never negative, and the axis reads positive both ways from 0.
    The legend lists the series in declared order. `sort` orders by each
    bar's total; `lollipop` cannot draw it (it is a `stack`).
  - `neutral` is a flag only under `stack diverging`; elsewhere it is part of
    the series name.

  **`mirror`** (bar; butterfly / population pyramid, #1878) is a third
  layout header beside `stack` and `group`. It takes **exactly two series**
  and draws them back to back: the first grows left from a centre gutter, the
  second grows right.

  ```
  bar Population by age, 2025
  mirror
    Women purple
    Men   teal
  85+   2.1 1.3
  0–4   2.7 2.8
  ```

  - Always horizontal; rows run top to bottom in source order. Both sides
    share one scale, so equal values draw equal lengths, and the ticks read
    positive both ways.
  - The category names sit in the centre gutter; each value label sits off
    its bar's free end. The legend is on the title row.
  - Each side is a magnitude: a negative value is an error on its row, and so
    is any series count but two. `sort` is ignored (a warning), `lollipop` and
    the statistics overlays do not apply, and rows indented under a category
    are an error.
  - On a chart other than `bar`, `mirror` warns and draws no layout.

    **`stack 100%`** (bar and line, #1846) draws every category, or every x
    position, as shares of its own total. The source keeps raw values. The value
    axis reads 0–100% and ignores a range or scale on `y-axis` (a warning).
    Segment labels on a bar show the share; hover shows the raw value and the
    share (`120 · 46%`). A negative value is an error (`E_VALUE_NEGATIVE`) that
    names the row and the series, and drops the row. `group 100%` is an error.

  **Stacks grouped by category** (bar, #1879): write each category on its
  own line with no numbers, and indent one row per column under it — a
  period label, then one number per `stack` series. Each category draws one
  stacked column per period, on a two-level axis: the period under each
  column, then a bracket and the category name under the cluster.

  ```
  bar Revenue by region and year
  stack
    Hardware blue
    Software green

  North
    2024 40 22
    2025 44 30
  South
    2024 31 18
    2025 29 26
  ```

  - The period label is free text (`2024`, `Q1 2025`, `Plan`), never read
    as a date. The parser takes exactly one number per series from the end
    of the row; the rest is the label, so `Q1 2025 44 30` does not warn.
  - A category name that ends in a number is quoted (`"Fleet 7"`), or it
    reads as a row.
  - Periods line up across categories in order of first appearance. A
    category without a period leaves that slot empty.
  - Colour is the series only. `stack 100%` scales each column on its own.
  - Errors: indented rows without a `stack` block; `stack diverging`; a flat
    row among indented ones. `sort` and `orientation-horizontal` warn and
    are ignored. Fewer numbers than series warns and drops the row.

  **Marimekko — variable-width columns** (bar, `widths`, #1872): add the
  bare `widths` flag above a `stack` block. The first number on each row is
  then that column's width, and every column fills to 100%.

  ```
  bar Cloud market by region, 2025
  widths
  stack
    AWS   orange
    Azure blue
    GCP   green
    Other gray

  US     42%  38 30 18 14
  EU     28%  30 36 16 18
  APAC   22%  28 24 20 28
  LATAM   8%  34 26 14 26
  ```

  - A width written `42%` is a share; the shares must add up to 100. A plain
    number (`105`) is a size, drawn in proportion and labelled in the
    chart's `format`. Every row uses the same form.
  - Segments are normalised per column, so raw counts work as well as
    shares. Labels inside segments show the share of the column.
  - The width sits above each column and the name below. The y axis is the
    share of the column; the x axis is the cumulative share, 0–100%.
  - Hover on a segment gives its share of the column, its share of the
    whole (its area), and its value (the raw input, or the share of the
    size when widths are sizes).
  - `highlight`, `fill-*`, `no-value`, `x-axis` and `y-axis` work as on
    any bar. Negative values are an error, as under `stack 100%`.
  - Errors: no `stack` block; `group` instead of `stack`; shares that do not
    add up to 100; a mix of shares and sizes; a width of 0 or less;
    `orientation-horizontal`; `stack diverging`; rows indented under
    categories. A row with one segment too few or too many warns that the
    first number is the width.

- **line** — use a `series` block (every series is plotted):

  ```
  series
    Cloud Platform blue
    Legacy Suite red
  ```

  Short one-line form is tolerated: `series Revenue` or `series A B`.

- **line, stacked area** — use a `stack` block in place of `series` (#1846).
  Each series sits on top of the one below, so the top edge is the total.
  `stack` always fills and the axis always starts at 0. Names go in the
  legend; no point values are printed; hover shows the raw value and its
  share of the total. `stack 100%` draws shares, as on bar.

  ```
  line Stores in the hold
  stack
    Rum orange
    Powder blue

  Jan 120 60
  ```

  - A negative value is an error (`E_VALUE_NEGATIVE`) naming the row and the
    series. `stack` and `series` on one chart, `y-right-axis`, a series
    `band`, `fill-between` and `y-axis log` are errors with a stack.
  - `stack diverging` is bar-only; on line it draws an ordinary stack and warns.

- **bar and line, small multiples** — add the bare `facet` flag (#1853).
  Each series gets its own panel, in declaration order, in a grid under one
  title block. The series come from a `group` block on bar and a `series`
  block on line.

  ```
  line Unemployment by region
  facet
  y-axis Percent
  series
    North
    South
    East
    West

  2019 4.1 6.2 3.8 5.0
  2020 7.9 9.4 6.1 8.8
  2021 6.3 8.1 5.2 7.0
  ```

  - Each panel is headed by its series name in the series colour. There is
    no legend. The x-axis and y-axis titles are drawn once, for the grid.
  - All panels share one value axis, so equal values sit at equal heights.
    Its tick labels stand on the first column only. `facet-free-y` gives
    each panel its own range and labels every panel.
  - A line panel draws the other series in light grey behind its own.
    `no-context` turns them off. Bars never draw them, and neither does a
    `facet-free-y` chart, whose panels share no scale.
  - The grid has as many columns as fit at a readable panel width.
    `facet N` sets the count, as in `facet 3`.
  - Per-panel options carry over: `fill`, `step` / `step-before`, eras,
    `orientation-horizontal`, markers, bands and the statistics overlays.
    A `note` stays with its own series' panel.
  - Errors, each drawing the chart as one plot: `stack`, `stack 100%`,
    `mirror`, a `y-right-axis` group, `mark:` on a series, a series `band`
    and `fill-between` — each needs several series in one plot. One series
    warns and draws one chart. `facet-free-y` and `no-context` without
    `facet` warn and are ignored; `facet` on another chart type warns, and
    so does a count that is not a whole number of 1 or more.

- **radar** — use a `series` block to plot one polygon per series over the shared
  axes, each in its series color, with the standard series legend (same block
  form as line; dual-axis grouping is line-only):

  ```
  series
    Black Pearl blue
    Flying Dutchman purple
  ```

**Data rows** — follows Rule A:

```
Label 100
Label 100 200 300
Label color 100        // trailing color before numeric values (never after: `Label 100 color` is an error)
Q1 400 700 300 500
```

**Options (space-separated, NO colon):**

```
x-axis X Label           // the axis line, §15.1.2
y-axis Y Label 0..       // title, range, scale
orientation-horizontal   // bar: horizontal bars
fill                     // line: fill the area under the line
fill-between A B         // line: shade between two series (§15.1.5)
band Forecast Low High   // line: uncertainty band between two series (§15.1.5)
hole                     // pie: doughnut ring (optional ratio, e.g. `hole 0.5`)
no-center-total          // pie: hide the center total (shown by default when `hole` is set)
waffle                   // pie: draw the rows as a 10×10 grid, one cell per percent
sort                     // pie, bar: largest first (`sort asc` = smallest first)
sort Crew                // bar: order the categories by one series
lollipop                 // bar: a thin stem with a dot at each value
other-below 5%           // pie: merge slices under 5% of the total into one "Other"
no-auto-y                // line: anchor the y-axis at 0 (opt out of auto-fit)
step                     // line: hold each value until the next point (§15.1.3)
step-before              // line: steps that reach each value at its own point
facet                    // bar, line: one panel per series (small multiples)
facet 3                  // facet with 3 panels per row (default: as many as fit)
facet-free-y             // facet: each panel takes its own value range
no-context               // facet line: no grey lines for the other series
```

- `orientation-horizontal` (bar; default is vertical bars). A vertical bar
  chart of up to 12 categories whose names would have to rotate or be cut
  draws as horizontal bars on its own; longer axes (dates, many points) still
  thin and rotate their labels. Horizontal either way, `x-axis` still names
  the categories (drawn on the left) and `y-axis` the values (drawn below)
- `fill` (line; fills the area under the line)
- `hole` (pie; renders the doughnut ring — bare `hole`, or `hole <0–0.9>` for a
  custom inner-radius ratio. The value total shows in the center by default;
  suppress with `no-center-total`)
- `waffle` (pie; bare. Draws the same rows as a 10×10 grid of square cells
  instead of wedges. Each cell is one percent of the total, rounded so the
  cells always sum to 100 (largest remainder; a row under half a percent can
  get none). Cells fill row by row from the top left in row order, so `sort`
  and `other-below` apply. A key beside the grid names each row as
  `Name — value (N%)`, where N is its cell count; `no-name` / `no-value` /
  `no-percent` and `highlight` work as on the pie. `hole` has no effect on a
  waffle and warns)
- `sort` (pie, bar; largest first — `sort asc` for smallest first; default is
  source order). On a pie it orders the slices. On a bar it orders the
  categories, in both orientations (a horizontal bar puts the first one at the
  top): a single series by its value, a `group` by its first series, and a
  `stack` by each category's total. `sort <series name>` orders a bar by that
  series instead, and takes `asc` after the name (`sort Crew asc`). An
  unknown name warns and falls back to the default. Ties keep source order.
  Elsewhere `sort` warns and is ignored
- `lollipop` (bar; draws each bar as a thin stem from 0 with a dot at its
  value). Works vertical and `orientation-horizontal`, with `group` (the dots
  of one category stand side by side, one stem each), with negative values
  (the stem runs from 0 down or left to the dot), with `sort` and with
  `highlight`, which recedes the other stems and dots as it does bars. With
  `stack` it is an error and the chart draws ordinary stacked bars. On any
  other chart type it warns and is ignored
- `other-below N%` (pie; slices under N% of the total merge into one trailing
  **Other** slice, placed last even under `sort`; needs at least two slices to
  qualify, otherwise nothing merges). A pie (and its waffle) draws at most
  12 slices, **Other** included (`MAX_PIE_SLICES`): past that the largest 11
  keep their order and the rest fold into one trailing **Other**, merged with
  any `other-below` Other, with the warning `W_PIE_TOO_MANY_SLICES`
- `no-auto-y` (**line only**) — by default a line chart auto-fits its y-axis to a
  padded window around the data (min→max across all series, not a forced 0
  baseline), so a tight high-valued series fills the plot. `no-auto-y` restores
  the 0 baseline. Bars always anchor at 0 and ignore the flag. Negative bar
  values are supported: the domain spans `[min(0, dataMin), max(0, dataMax)]`
  and bars grow either direction from the 0 baseline (diverging), in both
  orientations; stacks accumulate positive and negative segments into
  separate runs. Signed values are a bar/line/scatter/slope/quadrant/heatmap
  privilege — magnitude-channel charts (pie, polar-area, radar, funnel,
  sankey flows, arc link weights, wordcloud weights, map `size:`/`width:`)
  reject negatives with the `E_VALUE_NEGATIVE` error; map `heat:` and
  treemap `heat:` ramps stay signed.
- `title` directive removed — the chart title is line 1 (`bar My Chart`). Using
  `title` raises an error diagnostic, as on every chart type (§1.1).
- Legend shows by default whenever the chart is multi-series; suppress it with
  the universal `no-legend` flag (§1.8). Single-series charts render no legend,
  and take the flag as a no-op.

**Value-display flags — show-everything default.** Every renderable part is on by default. Suppress with `no-*`. Line's `values` is the one positive flag here: a line prints each series' high, low and latest by default, and `values` prints every point. It and org's `show-sub-node-count` are the only flags that turn something on; no other is added.

- `no-name` — hide name (segment / point / cell / node / set)
- `no-value` — hide numeric value
- `no-percent` — hide the percentage (share-of-total on pie-family; stage-over-stage conversion on funnel)

Each chart honors the subset of flags that has a renderable atom on it:

- pie / polar-area: all three
- funnel: all three (`no-percent` hides the conversion %)
- bar / line / radar: `no-value`
- line: `values` prints every point's value, not only each series' high, low and latest
- scatter: `no-name`
- heatmap: `no-value`
- sankey: `no-value` (the node values)
- sankey, arc, slope, quadrant, venn: name-suppression deferred — names render by default and cannot yet be hidden

`no-percent` on a chart with no percent atom is silently ignored. Bar renders a value on each bar by default; line prints each series' high, low and latest. A value-display flag the chart does not honour (`values` on a bar, `no-extremes` on a pie) is dropped silently. When two values would print over each other — two line series a few
pixels apart, thin side-by-side bars — one moves aside (a line value goes below,
right or left of its point), and where no room is left the smaller value is
dropped; it still shows on hover.

**Eras (line only):**

```
era Day 1 -> Day 3 Rough Seas red
```

**Dual y-axes (line, and bar with lines):** to compare two metrics with unrelated units on one chart, group the `series` block under `y-axis` (left) and `y-right-axis` (right) headers — series indented under each header bind to that axis. Each header is a whole axis line, so it may carry a range and `log` (§16.1.2); otherwise that axis auto-scales independently:

```
line Oil Price vs Strategic Reserve
series
  y-axis $ / barrel
    Oil Price blue
  y-right-axis Million barrels
    SPR Size green

2020 40 640
2021 68 620
2022 95 372
```

The right axis may hold more than one series; data rows stay positional across both groups (one value per series, document order). A flat `series` block is single-axis as before.

**Combo — bars and lines in one chart (line):** a series line takes a same-line `mark:` key (§1.4.1) — `mark: bar` draws that series as bars, `mark: step` as a step line (the bare `step` flag's `after` reading, for that series alone), `mark: line` is the default. It works in a flat or a dual-axis `series` block. Lines draw over bars, several bar series stand side by side in each x slot, an axis with bars on it reaches 0, and the legend's swatch shows each series' mark:

```
line Revenue and Margin
series
  y-axis Revenue ($M)
    Revenue blue mark: bar
  y-right-axis Margin (%)
    Margin green

Q1 42 18
Q2 48 21
Q3 51 19
```

On a time axis the bars stand at their time (§16.1.3). `mark:` is an error on a stacked area (`line` + `stack`), and an unknown value is an error. A trailing `bar` or `line` word is part of the name (`Bottom Line`), never a mark.

**Combo — lines over bars (bar):** a `bar` chart hosts the combo the other way round. In its `stack` or `group` block, `mark: line` or `mark: step` on a series draws it as a line over the bars; a series without `mark:` stays a bar. The line series are left out of the stack or the cluster — a `stack` stacks only its bars, a `group` sets only its bars side by side. The `stack` or `group` block takes the same `y-axis` / `y-right-axis` grouped form as line, at most two axes: the bars stay on the left axis, and a line under `y-right-axis` gets its own scale on the right:

```
bar Output against target
group
  y-axis Units
    Day blue
    Night green
  y-right-axis Yield (%)
    Yield red mark: line

Q1 120 80 91
Q2 135 90 94
Q3 128 85 89
```

`mark:` is an error under `mirror`, `stack 100%` and `stack diverging`, on a Marimekko (`widths`) or a clustered stack, on a bar series under `y-right-axis`, and when every series is a line (use `line`). A combo draws columns, so `orientation-horizontal` and `lollipop` are ignored with a warning. Other chart types peel a `mark:` off the series name and warn.

> **Migrated in 1.0:** the former standalone `area`, `multi-line`, and `doughnut` chart types were removed. Use `line` + `fill` (area), `line` + a `series` block (multi-line), and `pie` + `hole` (doughnut). `bar-stacked` became `bar` + a `stack` header.

#### 16.1.2 The axis line — title, range and scale (bar, line, scatter, function, slope)

One line sets an axis: its title, its range and its scale, in that order, every
part optional. Space-separated, no colon, lowercase at column 1 (decision #60):

```
x-axis Crew 1..1000 log
y-axis Range (yards) 0.1..100,000 log
y-axis Revenue        // title only
y-axis 0..            // floor only
y-axis ..100          // ceiling only
y-axis log            // scale only (linear is the default)
```

`x-axis | y-axis | y-right-axis  [title] [min..max] [log | linear]`

- **Read from the end**, the way a data row sheds a trailing colour (§1.4): an
  optional `log` / `linear`, then an optional range. What is left is the title.
  A title that is literally `log` or `linear`, or ends in a word holding `..`,
  is quoted: `y-axis "log"`, `x-axis "Years 2020..2024"`.
- **Range** is `min..max`, the spelling `band 400..600` uses (§1.15). Either end
  may be open: `0..` fixes only the floor, `..100` only the ceiling. A number
  may use `,` or `_` separators. An unquoted last word holding `..` that is not
  two numbers warns (`W_AXIS_DIRECTIVE_INVALID`) and only that part is dropped.
- **Which axis.** On a bar, `x-axis` is the **category** axis and `y-axis` the
  **value** axis, in either orientation (#2122). Every chart type with axis
  titles takes a title on both (bar, line, scatter, function). A range or scale
  needs a numeric axis: `y-axis` on bar, line, scatter, function and slope;
  `x-axis` on scatter and function. A range or scale on an axis the chart type
  does not have warns (`W_AXIS_DIRECTIVE_INVALID`) and is ignored; the title
  still applies. Slope draws no axis titles, so a title there warns.
- **Function x.** On a function chart, `x-axis 0..250` sets the sampled x
  range (default `-10..10`; an open end keeps its default). Its x-axis is
  always linear: `log` there warns.
- **Dual-axis line.** `y-axis` sets the left axis and `y-right-axis` the right
  one (§15.1.1); each takes its own range and scale. The range is checked
  against that axis's own series.
- **The range** replaces the auto-fit end it names, drawn as a labelled tick;
  a free end still rounds outward. A fixed end overrides `no-auto-y` and the
  bar 0 baseline: a bar whose axis starts above 0 grows from the axis floor.
  Values outside the range are cut off at the edge, and the chart warns
  (`W_AXIS_DATA_OUTSIDE_RANGE`). A function curve breaks at the edge instead.
  A stacked bar column whose total passes a fixed end is an error
  (`E_STACK_PAST_AXIS_RANGE`) and the chart is not drawn, because its segments
  above the cut would have no height; raise the range or drop the bound.
  Slope draws no tick axis; there the range fixes the vertical span, so two
  slope charts can share one scale. A range whose low end is not below its high
  end drops both ends (`W_AXIS_DIRECTIVE_INVALID`).
- **`log`** draws a base-10 log axis. Ticks fall on every power of ten in
  range; under three decades, the 2× and 5× steps are added. Tick labels are
  compact (1, 10, 100, 1K, 10K, 1M) unless the chart sets `format`; value
  labels keep full digits. When labels would touch, the axis labels every 2nd
  decade, then every 3rd, and keeps a gridline on each. Unbounded ends
  round out to whole decades. Every value and bound must be above 0. Otherwise
  the axis stays linear and the chart warns (`W_AXIS_LOG_NOT_POSITIVE`). A
  function chart plots only the samples above 0. **A stacked bar cannot be
  log**: its segments would not add up, so it warns and stays linear.
- **Repeats.** A second line for the same axis replaces the first one's range
  and scale; a title it carries replaces the title.
- **The old directives are errors.** `x-label`, `y-label`, `y-right-label`,
  `x-min`, `x-max`, `y-min`, `y-max`, `x-scale`, `y-scale` and the function
  chart's `x <min> to <max>` error (`E_AXIS_OLD_DIRECTIVE`), name the line to
  write instead, and are ignored.
- 🔴 **A new per-axis setting is an indented child of the axis line**
  (diagrammo/diagrammo#2116), never a new top-level `x-<thing>` directive.
  The first is the per-axis number format (§16.1.4). Date ticks are §16.1.3.

#### 16.1.3 Time axis and steps (line, bar, scatter)

**Time axis.** When **every** row's label is a time label, a line chart places
each row at its time, not in an evenly spaced slot (#1880, #2208). All times
are local; a `Z` or an offset is not read.

| Label     | Examples                                  |
| --------- | ----------------------------------------- |
| Date      | `2026-11-21`, `2026-11`                   |
| Date-time | `2026-11-21 06:30`, `2026-11-21T06:30:15` |
| Bare time | `06:30`, `23:59:59`                       |

- Dates and date-times mix in one column. A date sits at its midnight.
- Bare times need every row to be one. They run in row order: a time earlier
  than the row before it is on the next day, so `23:30` then `00:15` are 45
  minutes apart. Their ticks print the clock only, and a day tick reads `Day 2`.
- The axis labels its own ticks, picked by span (years, months, weeks, days,
  hours, minutes), with the same generator gantt and timeline use.
- Anything else keeps the category axis: bare years (`2024`), quarter names, a
  mix of dates and words, bare times among dated rows, or an impossible date or
  clock (`2023-02-30`, `24:00`). When at least half the labels are times,
  `W_TIME_AXIS_MIXED` names the first row that stops the time axis.
- Eras (§16.1) on a time axis span from their start row's time to their end
  row's time.

**Gaps.** On a time axis, a gap between two rows longer than three times the
median interval breaks the line there, and its area, stacked area, band and
fill-between with it (#2208). A 6-hour outage in 24-minute readings shows as a
hole, not a straight bridge — below, the line breaks before `14:06`. A gap of
exactly three intervals stays joined.

```
line Anchor CPU
y-axis Load (%)
2026-11-21 07:18 41
2026-11-21 07:42 44
2026-11-21 14:06 38
2026-11-21 14:30 36
```

- `join-gaps` (a bare flag, line and bar) keeps the line joined across gaps.
  On any other chart type it warns and is ignored.
- A step line (`step`, `step-before`, or a `mark: step` series) never breaks:
  its value holds across the gap.
- A row with no value for a series still breaks that series' line, on any axis.

**Bars on a time axis.** A vertical `bar` chart, and `mark: bar` series in a
line chart, use the time axis on the same rule: every row a time label (#2208).
Each bar stands at its time, 70% of the smallest interval between rows wide, so
a missing period shows as a missing bar. Grouped bars split that width, and
`stack` and `stack 100%` stack in place. A dated chart never turns horizontal
to fit its labels. These keep evenly spaced categories: horizontal bars,
`lollipop`, `widths` (marimekko), `mirror`, `stack diverging`, pareto and
clustered stacks.

**Scatter on a time axis.** A scatter row may give its x as a time label,
followed by a comma: `Deploy 42 2026-11-21 06:30, 12` or `Lunch 12:30, 5, 3`
(name, x, y, size). When every point's x is a time, x is a time axis. Bare
times sit on one day and do not wrap, because scatter rows need not be in time
order. A column that mixes numeric and time x, or bare times and dates, keeps
the first kind and drops the other points with a warning. On a time axis the
trend overlay, the `x-axis` range, scale and format, and x bands and markers
are ignored.

**Points.** Each point draws a dot when the points are spread out. When they
sit closer than a few dot widths apart, the dots are dropped so the line reads,
and hovering grows the nearest one (#2203). The chart's rendered width decides
this, not the row count, and there is no directive for it. Dots that carry data
always stay: each series' high and low, and points that reach a `target`.
**Values.** A line prints each series' latest value, plus its high and low
(#2220); hovering shows any other. `values` prints every point's value; a dense
line still prints only its latest (#2209). `no-value` prints none.

**Steps.** Two bare flags draw every series as steps — each value holds flat
until the next point, then jumps:

```
line Fed funds rate
step             // or: step-before
y-axis Rate (%)
2022-01 0.25
2022-03 0.50
2023-07 5.50
```

- `step` — the new value starts on its own x (horizontal, then vertical).
- `step-before` — the new value is reached on its own x (vertical, then
  horizontal), as for a balance at month end.
- Setting both is an error. On any chart type but line they warn and are
  ignored.
- The flag covers the whole chart. They combine with `series`, `fill` and the
  time axis. The last value stops at the last point; nothing is drawn past it.
- Points, hover and value labels stay on the data values at each row.

#### 16.1.4 Number format (every data chart)

How every number a chart prints reads — axis ticks, value labels, hover text,
the pie centre total and the generated description (#1831, decided
2026-11-10). Space-separated, no colon, lowercase at column 1:

```
format currency USD      // $1,200 — any ISO 4217 code; `format currency EUR 2` fixes 2 decimals
format percent 1         // 12.5 prints as 12.5% — values are percentages as written
format compact           // 1.2K, 39.5M, 2.3B — `format compact 2` for two decimals; a value too small for the axis unit takes its own
format ",.2f"            // any d3-format pattern, quoted: the escape hatch
unit ms                  // what the numbers count: a word goes on the axis title, a symbol on every number (21°)
locale de-DE             // separators and currency placement: 1.234,5 · 1.200 €
```

- **Where** (#3495). Every chart that prints a value: bar, line, pie,
  polar-area, radar, scatter, function, heatmap, funnel, sankey, boxplot,
  histogram, slope, waterfall, dot, treemap, goal, map, calendar and arc. On
  scatter and function the format applies to the y values; x stays plain
  unless its axis block sets it. On a histogram it applies to the x values,
  and counts print plain. A map takes `format` and `unit` only: its
  `locale` is the name scope (§24B). A calendar takes `format` and `locale`;
  its `unit` is its own singular noun, made plural after the formatted number
  (§41.7). Word cloud and venn print no numbers and take none of the three.
- **Unit placement** (#2088). A unit that starts with a letter (`votes`,
  `ms`) is stated once, on the value-axis title, and the ticks and value labels
  print bare numbers. A title that holds the word keeps it as written
  (`y-axis Crew votes`), another title gains it (`Crew (votes)`), and an
  untitled axis is titled with the unit (`Votes`; an abbreviation such as `ms`
  keeps its case). A symbol unit (`%`, `°`, `$`) stays on every number. A chart
  with no value axis (pie, funnel, sankey, heatmap, radar, polar-area, slope,
  treemap, goal, map, arc) keeps the unit on every number, and the generated description always does.
- **Decimals.** A named format with no count trims trailing zeros: currency
  shows up to 2 decimals, percent and compact up to 1. A count fixes them.
- **Data held as fractions** (0.125 for 12.5%) takes the pattern form:
  `format ".1%"` multiplies by 100.
- **The pattern** is a d3-format specifier. Its separators follow `locale`;
  `$` in a pattern is always the dollar sign — use `format currency` for any
  other currency.
- **Last one wins** among `format` lines; `unit` and `locale` combine with any
  format. `unit` or `locale` alone keep the default number style.
- **Not read:** a line that names `format`, `unit` or `locale` but cannot be
  read warns (`W_NUMBER_FORMAT_INVALID`) and is ignored. Without any of the
  three, numbers print as before.
- **Per axis — the axis block** (#2116). Indent `format`, `unit` or `locale`
  under an axis line, and it sets that axis only:

  ```
  line Oil Price vs Strategic Reserve
  y-axis $ / barrel
    format currency USD
  y-right-axis Million barrels
    unit bbl
  series
    y-axis
      Oil Price blue
    y-right-axis
      SPR Size green
  ```

  A child replaces the matching part of the chart-wide format: its `format`
  the format, its `unit` the unit, its `locale` the locale. The rest comes from
  the chart-wide lines, wherever they sit in the file. The right axis of a
  dual-axis line starts from the chart-wide format, not from the left axis's
  block. The x-axis of scatter and function starts plain, so a block there is
  the only way to format x. Inside a grouped `series` block, the same lines
  may sit under a `y-axis` / `y-right-axis` header beside its series. A word
  unit on its own axis goes on that axis's title; an untitled axis is titled
  with it when the other axis does not already state it. The generated
  description gives each axis its own range. Which axes take a block: `y` on
  bar, line, boxplot and slope; `y-right` on a dual-axis line or a bar with
  lines; `x` and `y` on scatter and function; `x` on histogram. A block on
  another axis, or an indented line that is not a setting, warns
  (`W_AXIS_SETTING_INVALID`) and is ignored. A blank line ends the block. The
  range and scale stay on the axis line.

#### 16.1.5 Bands and fills between series (line)

Two line directives shade between two declared series (#1981, #1997).

**Uncertainty band** — `band <label> <low series> <high series>`:

```
line Rum sales forecast
series
  Actual blue
  Low teal
  High teal
band Forecast Low High

Jan 120 112 128
Feb 132 120 146
```

- The band shades between the two named series, in the low series' colour at
  reduced opacity. The low and high series are not drawn as lines.
- The legend shows the band's label once, where the low series was declared;
  the low and high series get no entry. `highlight` takes the band's label and
  greys or keeps the band like a series.
- The band counts toward the auto-fit y-axis. It follows `step` /
  `step-before`.
- A value band `band 40..60` (§1.14) is a different directive: two numbers
  joined by `..` make a value band, a label and two series make a series band.
- A low or high name that is not a declared series is an error.

**Fill between** — `fill-between A B [ahead] [behind]`:

```
series
  Haul blue
  Quota gray
fill-between Haul Quota green red
```

- Shades the gap between series A and B: `ahead` where A is above B, `behind`
  where B is above A. Both are palette colour names; omitted, they are green
  and red. One colour alone sets `ahead`.
- Where the lines cross, the colour switches at the crossing point. It follows
  `step` / `step-before`.
- It never extends the y-axis, with or without `no-auto-y`.
- More than one `fill-between` is allowed (different pairs). Each draws in
  declared order, beneath every line.
- An unknown series name is an error. `fill` and `fill-between` together is an
  error, and `fill` is ignored.

**Layering**, bottom to top: value bands and eras, series bands, fills between
series, then each series' `fill` area, line and points. A fill between series
recedes under `highlight` only when both of its series do.

**Gaps.** A row missing a value breaks the band or fill there, as it breaks the
line. A data row cannot yet leave a value empty: a row with fewer values than
series is dropped with a warning.

#### 16.1.6 Statistics overlays (bar, line, scatter)

One bare directive per overlay (#1954). dgmo computes the value from the
chart's own data and draws it as a reference line behind the series.

```
line New sign-ups, 2026
mean
median

Jan 310
Feb 295
Mar 340
Apr 1180
May 360
```

| Directive          | Charts           | Draws                                                                                                           |
| ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------- |
| `mean`             | line, bar        | a dashed horizontal line at the mean                                                                            |
| `median`           | line, bar        | a dotted horizontal line at the median                                                                          |
| `target N`         | line, bar        | a line at N; bars and points that reach it are lit, the rest go grey; `target N below green` paints what met it |
| `target N below`   | line, bar        | the same, but at or under N is good (costs, error rates)                                                        |
| `trend`            | line, bar        | a dashed least-squares line through each series, labelled with its slope per x step                             |
| `moving-average N` | line             | each series' trailing N-point average, drawn heavier; the raw line stays, drawn thinner                         |
| `no-extremes`      | line             | hides the high and low a line marks on each series by default                                                   |
| `pareto`           | bar (one series) | sorts the bars largest first and adds a cumulative-percent line on a right 0–100% axis, with a dashed 80% guide |

- Each overlay is labelled in the line's colour: `mean 441`, `median 380`,
  `target 100`. There is no legend entry. A label hugs the right end of its
  line; when that spot is crowded it slides along the line to open space, and
  when the line has none it moves off it with a thin leader back (#2217). A
  series' label drops the series name (`mean 72.9`) before it is dropped
  altogether. No overlay label prints over another label, a point or a line. Labels
  round to a whole number above 100, else three significant figures, and
  follow the chart's `format` / `unit`.
- On a chart of several series, `mean` and `median` draw one line per series in
  the series' colour, labelled with its name (`EU mean 56.9`). A dual-axis line
  draws each on its own axis. `target` is one line on the left axis.
- A `target` beyond the data widens the value axis to reach it.
- `trend` fits each series against its row position, so its slope is per x
  step: `trend +1.68/step`. A one-word `x-axis` title names the step
  (`x-axis Week` → `trend +1.68/week`). The line runs from the first row with
  a value to the last, and stops at the plot edge. On scatter it is one line
  per category, labelled with its R² (§16.2).
- `moving-average N` averages each row with the N-1 rows before it, so the
  smoothed line starts at row N. N is a whole number, 2 or more. A window over
  a missing row is missing. The label reads `3-pt avg`, or `3-week avg` with
  `x-axis Week`.
- A line chart marks each series' highest and lowest point by default (#2213):
  its value (`41`) above the high, below the low, on the same open ring as
  every other point; a tie goes to the first row. An extreme equal to the
  line's last value is not marked, since the last value already prints it
  (#2369). The point's own value label gives way to it, and takes it back
  when the mark's label finds no room. `no-extremes` turns the marks off;
  writing `extremes` warns, since it is already on.
- `pareto` needs one value per bar: on a `stack` or a `group` it is an error
  and is ignored. It overrides `sort`, and draws columns even with
  `orientation-horizontal` (which warns). Each cumulative point is labelled
  with its share (`44%`); the last, always 100%, is not.
- Overlays are lowercase and stand alone on their line, so a data row named
  `Target 120` or `mean 40` stays data.
- There is no `average` (write `mean`) and no mode. An unknown overlay word
  warns and is ignored; `target` without a number is an error.
- Overlays do not apply to stacked charts (`stack`, `stack 100%`, Marimekko,
  rows under categories), nor to pie, polar-area or radar; they warn and are
  ignored there.

### 16.2 Scatter / Bubble Charts

<!-- TYPE:scatter -->

<!-- TIPS start -->

**Styling tips:** label both axes with units; group points into categories with `[Category] color` brackets (points indented under each) so clusters read at a glance — scatter colors by bracketed category, not by a tag group; reach for a second category only when the comparison is the point; keep marker labels off unless a few outliers need calling out.

<!-- TIPS end -->

**Data rows** — follows §15 Rule A (space-separated):

```
Name x y
Name x y size
```

**Categories:**

```
[Caribbean] red
  Blackbeard 90 8500
```

**Options:**

```
x-axis Weight log  // §15.1.2: title, range and scale on both axes
y-axis Height 0..
size-label Crew
no-name
connect          // join the points in row order
```

Point names render by default. Use `no-name` to hide them.

**Connected scatter** — a bare `connect` joins the points in row order with
straight segments, to show a path through time (#1982):

- An arrowhead on the last segment shows the direction.
- The first and last points always show their names, even under `no-name`.
- With `[Category]` groups, each category gets its own path in its colour, with
  its own arrowhead and end names. Points outside any category share one muted
  path.
- On a bubble chart the segments join the point centres; sizes do not change.
- A single point, or a category with one point, draws no path and no
  arrowhead.
- `highlight` greys the paths it does not name, with their points.

**Trend line** — a bare `trend` draws a dashed least-squares line through the
points (#1954):

```
scatter Skill score vs training hours
trend
[Mentored] blue
  Ana 4 31
  Ben 12 44
```

- One line per `[Category]`, in its colour, across that category's x range,
  labelled with its R² at the right end: `Mentored R² 0.95`. Points outside
  any category share one line; a chart with no categories gets one line
  labelled `R² 0.95`.
- A category with fewer than two points, or with every x equal, draws none.
- `mean`, `median` and `target` are not drawn on scatter; they warn and are
  ignored (§16.1.6).

### 16.3 Heatmap

<!-- TYPE:heatmap -->

<!-- TIPS start -->

**Styling tips:** Sort rows and columns by their totals (not alphabetically) so the strongest cells gather in one corner and the high-to-low pattern reads at a glance; keep every cell on the same numeric scale so the colors stay comparable.

<!-- TIPS end -->

**Columns** — follows §15 Rule B (prefer the indented block for multiple columns):

```
columns
  Jan
  Feb
  Mar
```

Short one-line form is tolerated: `columns Jan Feb Mar`.

**Data rows** — follows §15 Rule A:

```
RowLabel 5 4 3
```

**Colour bar.** A legend above the grid keys the colours: `Value`, the lowest value, the ramp, the highest value. `no-legend` removes it.

**Diverging scale** — `scale diverging <mid>` colours values below `mid` blue and above it red, through a neutral at `mid`. Use it when the values are a change, a gap or a margin, where above and below the midpoint mean opposite things. `mid` defaults to 0; a `mid` outside the data widens the colour bar to include it. Without the line the ramp runs primary → cyan → yellow → orange from the lowest value to the highest.

```
heatmap Margin vs Plan
scale diverging 0
columns Q1 Q2 Q3
North -4 0 8
South 2 -1 4
```

### 16.4 Function Charts (Colon REQUIRED)

<!-- TYPE:function -->

<!-- TIPS start -->

**Styling tips:** Pick a domain (`x-axis <min>..<max>`) that frames the interesting behavior and keep to a few curves for legibility. Give each curve a short readable name before the colon (`Sine: sin(x)`), not the expression repeated.

<!-- TIPS end -->

```
function Trajectories
x-axis Distance 0..250
y-axis Height

15 degrees blue: -0.001*x^2 + 0.27*x
45 degrees red: -0.003*x^2 + 0.75*x
```

The colon between name and expression is **required** — both sides can contain spaces, so colon is the unambiguous delimiter.

**Options:**

- `x-axis [title] [min..max]` sets the sampled x range (default `-10..10`); `y-axis [title] [min..max] [log]` sets the value axis (§16.1.2)
- `fill` (boolean; off by default) — shades the area below each curve down to the y=0 baseline, the same directive as the `line` chart. Soft 25% tint by default; opaque under `fill-solid` (`fill-outline` warns `W_UNKNOWN_DIRECTIVE` and is ignored — hollowing the band would erase it)

### 16.5 Sankey Charts

<!-- TYPE:sankey -->

<!-- TIPS start -->

**Styling tips:** Feed flows in process order (left to right) and let each connection’s value set its band width — the layout already orders nodes to reduce crossings. Fold flows into one "Other" band only when many are individually negligible; never rename a single meaningful node.

<!-- TIPS end -->

**Tree structure (indented, space-separated):**

```
Sugar Plantations green
  Tortuga Distillery orange 3000
  Nassau Distillery 2500
```

**Explicit links:**

```
Source -> Target 3500
Source -- Target 2000
Source -> Target red 3500    // optional link color, before the value
```

`->` = directed, `--` = undirected. Values follow §15 Rule A. A color word before the value colors the link; a word after the value (`Source -> Target 3500 red`) is `E_UNRECOGNIZED_LINE`. To color a node, put the color after its name on a bare line (`Target red`) or after the source (`Source red -> Target 3500`).

Each node's label carries its throughput in bold after the name — the larger of what flows in and what flows out (`Landing Page 1,120`), in the chart's number format (`format`, `unit`, `locale`). A long name is truncated; the value never is. `no-value` takes the values off. Link values are not drawn. Node bars and ribbons take a desaturated tint of their colour; `fill-solid` draws them in the full colour, and `fill-outline` warns `W_UNKNOWN_DIRECTIVE` (a hollow ribbon erases the flow).

**Alluvial mode** — the same categories in every column, to show who moved where. A `period` line (or indented block, as on `slope`) names the columns; each row is one full path with its count, one category per period:

```
sankey Customers by plan

period Q1 Q2 Q3

Free blue
Pro orange

Free -> Free -> Pro 80
Free -> Pro -> Pro 120
Pro -> Pro -> Pro 200
```

- Declare a category once on a bare line, with an optional colour (`Free blue`); an undeclared one takes a palette colour. The same name in every column is the same category.
- Categories sit in the same order in every column: declaration order, else first appearance.
- A band keeps the colour of its first-column category (its cohort) through every column; node bars take their own category's colour.
- A path whose length differs from the number of periods is an error (`E_SANKEY_PATH_LENGTH`), so is a path with a count of 0 (`E_SANKEY_PATH_ZERO`), and so is a tree-form or `--` flow in the same chart (`E_SANKEY_MIXED_ROWS`). A negative count is `E_VALUE_NEGATIVE`. When no row is left to draw, the chart also warns that no paths were found.

### 16.6 Funnel Charts

<!-- TYPE:funnel -->

<!-- TIPS start -->

**Styling tips:** order stages largest→smallest, top to bottom; keep each stage name to a noun phrase; let the stages auto-color (each gets a distinct hue — no tag group needed); cap it at ~6 stages and merge minor drop-offs rather than crowding.

<!-- TIPS end -->

**Data rows** — follows §15 Rule A (space-separated):

```
Visits 1200
Signups 800
Purchases 200
```

Each stage renders its name to the left of the band (in the band's color), its value centered inside the band (falling back beside it when the band is too narrow), and a muted stage-over-stage conversion % to the right — no leader lines. The first stage has no % (nothing to convert from). `no-percent` hides the conversion %; `no-name` / `no-value` hide the other parts.

### 16.7 Box Plots

<!-- TYPE:boxplot -->

<!-- TIPS start -->

**Styling tips:** Put one `[Name]` header per group and its raw numbers under it, any number per line; the chart works out the quartiles and flags outliers itself. Add `points` when the groups are small enough to show every value, `mean` when skew matters, and `y-axis` with a title and unit. Use one colour unless a group must stand out. For the shape of one distribution, use a histogram instead.

<!-- TIPS end -->

```
boxplot Cycle time by team (days)
y-axis Days
points
mean

[Platform]
2 2 2 2 3 3 3 3 3 3 3 3 3 4 4 5 5 5 5 5 5 5 6 6 7 8 8 10 21 26

[Payments] red
3 3 3 4 4 4 4 4 4 4 5 5 5 5 6 6 7 9
```

**Values** — free numbers, any number per line, separated by spaces or commas. A `[Group]` header (with an optional colour after the `]`) starts a group; values before the first header form one unnamed group. The input is the histogram's, so changing the first word switches between the two views of one dataset.

**The box.** Each group draws one box from Q1 to Q3, with the median as a thicker line. Quartiles use linear interpolation between ranks (Excel `QUARTILE.INC`, R type 7). The whiskers reach the last value within 1.5 × the box height (Tukey); every value beyond them is an outlier, drawn as a hollow dot. `n = 30` is always printed under the group name.

**Colour.** Every box takes one colour. A group takes another only when its header names one, so colour never encodes the groups by default.

**Options:**

| Option                                    | Effect                                                               |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `points`                                  | Every value as a dot beside its box, spread sideways by a fixed hash |
| `mean`                                    | A hollow diamond at each group's mean                                |
| `orientation-horizontal`                  | Groups down the left, values across (the same flag as bar)           |
| `y-axis [title] [min..max] [log]`         | The value axis, in either orientation (§16.1.2)                      |
| `x-axis [title]`                          | A title for the groups; it takes no range                            |
| `format`, `unit`, `locale`                | Number format for the values (§16.1)                                 |
| `fill-tint`, `fill-solid`, `fill-outline` | The box fill                                                         |

The same source always draws the same picture: `points` spreads the dots by a hash of the group, the index and the value, never at random. Pre-computed five-number summaries, notches, violin shapes and other whisker rules are not supported.

**Diagnostics:**

| Code                     | Fires on                                                       |
| ------------------------ | -------------------------------------------------------------- |
| `E_BOXPLOT_NOT_A_NUMBER` | a word in a value row; the word is left out, the numbers count |
| `W_BOXPLOT_EMPTY_GROUP`  | a `[Group]` header with no values under it                     |
| `W_BOXPLOT_FEW_VALUES`   | a group with fewer than 5 values; the box is still drawn       |

### 16.8 Histograms

<!-- TYPE:histogram -->

<!-- TIPS start -->

**Styling tips:** feed raw numbers and let the bins count them, setting `bin-width` only when the edges must fall somewhere meaningful; label the x axis with units; overlay groups with `[Name] color` headers only when comparing a few distributions, and add `percent` when the groups differ in size; mark the centre with `mean` or `median` rather than annotating by hand.

<!-- TIPS end -->

Raw numbers in, counted bins out. Bare numbers, any number per line, spaces or commas. No labels.

```
histogram Delivery time by area
x-axis Minutes
bin-width 2.5
mean

[Downtown] blue
17.2 21.5 14.8, 19.0 23.1

[Suburbs] orange
26.4 31.0 22.9 28.5
```

| Directive                   | Does                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| (none)                      | automatic width (Freedman–Diaconis, rounded up to 1, 2, 2.5 or 5 × 10ⁿ); edges on multiples of the width |
| `bin-width W`               | exact width                                                                                              |
| `bins N`                    | about N bins with round edges (`bins 10` may give 9 or 12) — never with `bin-width`                      |
| `bin-start S`               | the first edge is S                                                                                      |
| `percent`                   | y is each group's share (each group sums to 100%) instead of the count                                   |
| `mean`, `median`            | vertical reference line per group                                                                        |
| `x-axis [title] [min..max]` | values' axis; a range drops values outside it                                                            |

- **Groups** are `[Name] color` headers; values before the first header form one unnamed group. Groups share bins and draw overlaid with a legend.
- **Pre-counted rows:** `10-20 31` (range, then count). Never mix them with raw values. Unequal widths draw true to area.
- `format` / `unit` / `locale` apply to the x values; counts print plain.
- No horizontal form, no stacked or side-by-side groups, no labelled values.

---

## 17. Visualizations

### 17.1 Slope Charts

<!-- TYPE:slope -->

<!-- TIPS start -->

**Styling tips:** Slope auto-labels both endpoints and colors each line — recolor only when one line is the story, then color just that mover and leave the rest to the default palette. It compares exactly two periods; use a line chart for more.

<!-- TIPS end -->

```
slope Fleet Strength

period 1715 1725

Blackbeard 40 4
Roberts 12 52
```

- Period directive required: `period Label1 Label2` (one-line) or indented block for multi-token labels:
  ```
  period
    Before COVID
    After COVID
  ```
- Data rows: `Label value1 value2` — follows §15 Rule A (space-separated canonical; commas tolerated)
- Digit grouping is accepted, `1,000` or `1_000` (§16 Rule A)
- Color annotations: `Label color value1 value2` (trailing color word before numeric values)
- Minimum 2 periods required; any number more is drawn
- `y-axis 0..100 log` (§16.1.2) fixes the vertical range, so two slope charts can share one scale
- `rank` (its own line) draws a bump chart: each value is a position as written (1 = first), not converted from a value. Position 1 is at the top with one row per position and no value axis; each point is a dot showing its position, each name sits at both ends, and each segment is an S-curve, so a crossing reads as a swap. Items sharing a position in one period sit side by side. A position that is not a whole number from 1 is an error naming the row and period, and the row is dropped; `y-axis` has no effect.

  ```
  slope League position
  rank

  period W1 W2 W3 W4
  Arsenal 3 1 1 2
  City 1 2 3 1
  Liverpool 2 3 2 3
  ```

### 17.2 Wordcloud

<!-- TYPE:wordcloud -->

<!-- TIPS start -->

**Styling tips:** Make the largest and smallest terms differ enough in size to read at a glance — set an explicit `word-size <min> <max>` when raw weights are bunched together. Keep to the signal terms: cap the list (~30–40) and drop filler words.

<!-- TIPS end -->

```
wordcloud Pirate Skills
rotate none
max 50
word-size 14 80

swordsmanship 95
navigation 88
```

- Data: space-separated (`word value`); a colour name before the value colours that word (`rum purple 65`)
- Options: `rotate none|mixed|angled`, `max N`, `word-size <min> <max>` (smallest and largest word, in px; `size` is the canvas, §1.15)
- Colour: each word takes the next colour in the default order (red, orange, yellow, green, blue, purple, teal, cyan), by line order, as mindmap branches and clock places do. `color-by none` draws every word in the palette's primary; `color-by word` is the default spelled out. `heat <Label> [low] [high]` colours words along a ramp by weight instead: the shared ramp line (§14.8), its low end at the lightest word; one colour ramps from a pale tint of it, none ramps to the primary. A word's own colour wins over both. No legend is drawn.

### 17.3 Arc Diagrams

<!-- TYPE:arc -->

<!-- TIPS start -->

**Styling tips:** Set `order appearance` and list links so the busiest pairs sit next to each other — heavy connections then read as short arcs hugging the axis instead of long sweeps (otherwise placement is automatic and row order is ignored). Add `layout chord` for the circular ("chord") layout when relationships are genuinely reciprocal and many-to-many; leave it off (linear default) for hub-and-spoke or mostly one-directional flows.

<!-- TIPS end -->

```
arc Pirate Alliances

[Caribbean] red
  Blackbeard -> Bonnet 8
  Blackbeard -> Vane 5

order group
```

- Link: `Source -> Target [color] [weight]` — the color goes before the weight; `A -> C 8 red` is `E_UNRECOGNIZED_LINE`
- Options: `order appearance|name|group|degree`
- `chord` — draws the same links as ribbons on a ring instead of arcs on a line (the default). Each node is an outer segment sized by its total flow (given + received), labelled outside the ring with that total (`no-value` hides it; `format`, `unit` and `locale` set how it prints, §16.1.4). Each link is one ribbon whose width at both ends is its weight, so `A -> B` and `B -> A` stay two ribbons. A ribbon takes the colour of the larger of its two nodes (a tie goes to the source); a link colour wins. Direction is not drawn — hovering a ribbon names it. Each `[Group]` is set apart by a wider gap on the ring, its segments in the full group colour; a bracket in the group's colour spans its nodes outside every label, with the name beyond it as straight bold text (a long name wraps onto two lines). Hovering the name or bracket highlights the group's nodes and ribbons. The chord layout is reachable **only** through arc + `chord` (there is no standalone `chord` chart type).

### 17.4 Event Line Diagrams

<!-- TYPE:event-line -->

<!-- TIPS start -->

**Styling tips:** an event line is the annotated _narrative_ timeline (Super Bowl halftime shows, "a history of X") — reach for it over `timeline` when each event carries a real description, and over `timeline` when the spacing should NOT be to scale. Keep to ~5–25 events; lead each with a terse title and write a sentence or two of body; color by category with a tag group.

<!-- TIPS end -->

**When to use vs `timeline`:** `timeline` is a to-scale date axis with eras, markers, and range bars (roadmaps, project history). `event-line` is point events with rich prose cards that auto-alternate above/below a spine — and is to-scale by default but drops to even spacing with `no-scale`.

#### Declaration

```
event-line [Title]
```

#### Events

A bare line is an event, in source order. An optional **ISO date** leads the line (timeline-style line-prefix), then the title, then optional trailing tag metadata. The indented body beneath is the description.

```
event-line Super Bowl Halftime Shows

tag Genre as g
  Pop blue
  R&B teal

2012-02-05 XLVI  g: Pop
  **Madonna** with LMFAO, Nicki Minaj, M.I.A.
  - Greek-temple set, gladiators
  - Marching-band finale

2013-02-03 XLVII  g: R&B
  Beyoncé reunites Destiny's Child.
```

- **Date** — optional, ISO only (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `+HH:MM` / `+HH:MM:SS`, plus `YYYY BCE`/`BC`/`CE`/`AD`), formatted for reading as the card subtitle (`2008-09-02` → `Sep 2, 2008`). No `date:` key; no `M/D/YYYY`.
- **`TBD` (future events)** — write the literal `TBD` (case-insensitive) in the date slot for a **not-yet-scheduled** event: `TBD Console Port  t: Engine`. Its caption reads `TBD` and it draws a **hollow dot + faded leader** (a faded shelf edge in `no-box`) so it reads as pending. To scale, its position is **inferred from its source-order dated neighbors**: a `TBD` followed by a dated event is interpolated into that gap; a **trailing** `TBD` (nothing dated after it) parks past the last real date and the spine **trails off dashed** — the open horizon. `TBD`s never trip the bad-date / out-of-order warnings.
- **Tag** — trailing same-line metadata (`g: Pop`), like timeline; colors the dot, leader, and card.
- **Description** — bare indented body lines (like `pyramid`/`ring`); `- ` makes a bullet; inline markdown (`**bold**`, `*italic*`, `` `code` ``) supported. Lines join into one paragraph — a blank line or a trailing `\` keeps a break (§1.11).

#### Eras

Group a run of events into a labeled section with a `[Name]` bracket, then **indent the events beneath it** (the org / version-control nesting idiom). An event belongs to the era it is indented under; its description sits one level deeper still. An event at indent 0 sits **outside** any era.

```
[The Early Web]
  1991 WorldWideWeb  t: Protocol
    Tim Berners-Lee publishes the first site.
  1993 Mosaic  t: Browser

[The App Era] collapsed
  2005 Ajax  t: Platform
```

- **Trailing tokens** after `]` — an optional bare `collapsed` flag (§1.8) and/or a named color, in either order (`[The 1960s] collapsed blue`).
- **`collapsed`** folds the era into a single summary card (its name + a bulleted list of member events) while a bracket stays on the spine; in the app a reader toggles it live.

#### Directives

- `no-scale` — space events evenly instead of by date (dates become captions).
- `side above` / `side below` — place all cards on one side instead of alternating (`side alternate` is the default).
- `no-box` — card-less style for slides: a tag-colored label, a rule, and the description below (no box / fill / border).
- `active-tag <Group>` — colour the events by another tag group (the first declared is active); `active-tag none` turns tag colouring off.
- `no-legend` — hide the tag legend.
- `now-marker <value> [caption] [color]` — plant the **now pin** (§2B.1) on the spine: a red diamond with a short stem to a tab that auto-slots into a card-free lane. `now-marker now` resolves at each draw; `now-marker 2026-01-01` pins a date. The tab reads the date as the event cards format theirs, so a reader can tell a diagram that redraws from a picture of one that stopped; a caption replaces it (`now-marker 2026-01-01 Launch`). A trailing **named color** recolors the pin (`now-marker now blue`). The tab honors the fill family. To-scale only — ignored under `no-scale`. A pin past the last date rides onto the open horizon when a trailing `TBD` is present; otherwise, outside the span, it stands past the edge with a break and the distance.

### 16.4C Body Diagrams

<!-- TYPE:body -->

<!-- TIPS start -->

**Styling tips:** Reach for `body` when the drawing IS the human figure — colour muscle groups over a skin layer to show which parts a workout targets, where an injury sits, or how the musculature is organised. Choose the figure with `male`/`female` and `front`/`back`; each named muscle group takes a tag so the legend carries the meaning. Best for fitness, medical, exercise, and educational diagrams — not for generic part-to-whole (that's `pie`/`treemap`).

<!-- TIPS end -->

**Figures:** male and female, front and back — four figures. `skin` form renders any figure as a plain silhouette (with head + hair) instead of the segmented muscle map. `skeletal` is reserved.

#### Declaration

```
body [Title]
```

#### Form / sex / view (bare directives)

Set the figure with bare directives before the parts: `muscle` (default) or `skin`; `male` (default) or `female`; `front` (default) or `back`. Each is optional. **Name both `front` and `back`** to render the two views side by side in one diagram — a part is drawn on whichever view(s) contain it (`chest` on front, `lats` on back, `deltoids`/`calves` on both).

#### Parts

A bare line is a **catalog muscle name**, in any order, with optional trailing tag metadata and an indented body note. Names accept gym shorthand or formal anatomy (`pecs` / `pectoralis-major` → `chest`; `quads` → `quadriceps`).

```
body Push Day
muscle

tag Effort as e
  Primary red
  Secondary orange

chest        e: Primary
  Barbell bench press — 4×8
deltoids     e: Primary
triceps      e: Secondary
abs          e: Secondary
```

- **Part** — a catalog name for the active figure. Front: `chest`, `deltoids`, `biceps`, `triceps`, `abs`, `obliques`, `trapezius`, `forearm`, `quadriceps`, `adductors`, `calves`, `tibialis`. Back: `lats`, `trapezius`, `rear-delts`, `triceps`, `lower-back`, `glutes`, `hamstring`, `calves`, `forearm`. Fine heads (`vastus-lateralis`, `serratus-anterior`, `biceps-femoris`, …) and gym/anatomical aliases (`pecs`/`pectoralis-major`→chest, `quads`→quadriceps, `glutes`→gluteal) both resolve. Unknown names warn.
- **Tag** — trailing same-line metadata (`e: Primary`); colors the highlighted muscle, its leader, and its label.
- **Note** — bare indented body line (like `pyramid`/`ring`); the first note prints beneath the muscle's gutter label.

#### Options

- `active-tag <Group>` — colour the parts by another tag group (the first declared is active); `active-tag none` turns tag colouring off.
- `no-legend` — hide the tag legend.

### 16.4B Version-Control Diagrams

<!-- TYPE:version-control -->

<!-- TIPS start -->

**Styling tips:** the git / version-control branch-and-merge graph (GitFlow, trunk-based, release trains). The grammar is keyword-less — a bare top-level line is a branch, a bare indented line is a commit; only `merge` / `cherry-pick` are required verbs. Keep to ~3–6 branches and ~5–30 commits; name branches meaningfully (`feature/login`); tag releases. Use it for branching strategy, not real timestamps (use `timeline`/`gantt` for dates).

<!-- TIPS end -->

**When to use vs `timeline`:** `version-control` shows commit/branch **topology** (who branched from whom, what merged where), not wall-clock time. It is the git-graph picture; `timeline` is a date axis.

#### Declaration

```
version-control [Title]
```

#### Branches and commits (no keywords)

A bare top-level line is a **branch**; its indented lines are **commits** (the text is the message). Re-naming a branch resumes it — that replaces `checkout`. `from` sets a branch point; a trailing color token sets the lane color.

```
version-control Feature Branch Workflow

main
  Initial commit
  Add README

develop from main
  Set up CI
  Add test suite

feature/login from develop
  Login form

develop
  merge feature/login

main
  merge develop tag: v1.0.0
  Hotfix typo type: highlight
```

- **Branch** — `name [from parent] [order: N] [color]` at indent 0. No `branch` keyword.
- **Commit** — a bare indented line; same-line metadata `id:` (show a SHA), `tag:` (ref pill), `type: normal|highlight|reverse`. No `commit` keyword (optional, for an empty commit).
- **Merge / cherry-pick** — `merge <branch> [tag:] [squash|ff|no-ff]`, `cherry-pick <commit>` (indented).

#### Beyond parity

- **HEAD / remote-tracking / ahead-behind** — `ref origin/main at <commit>` drops a pointer; `origin/…` is ghosted and ahead/behind is auto-labeled. HEAD auto-sits on the active tip.
- **Operations** — `rebase <branch> onto <target>`, `reset <branch> to <commit>` (top-level); `revert <commit>` (indented). Abandoned commits render faded.
- **`note <text> [color]`** — indented under a branch: a numbered step annotation on its current commit. A trailing colour word fills the badge.

#### Directives

- `direction-lr` / `direction-tb` — booleans, last one wins; `direction-lr` is the `LR` default (newest right), `direction-tb` the git-log column view.
- `no-labels` (hide messages), `no-lanes` (hide branch lanes), `no-head`.

### 17.5 Venn Diagrams

<!-- TYPE:venn -->

**Beta — expect rough edges and syntax changes.**

<!-- TIPS start -->

**Styling tips:** Use 2–3 sets. Circles are equal by default, so the picture shows only which sets overlap; add `proportional` and a `size:` on every line when the counts are the point.

<!-- TIPS end -->

```
venn Skill Overlap

Swordsmanship as sw red
Navigation as nav blue
Leadership as lead green

sw + nav Sea Raiders
sw + nav + lead Legendary Pirates
```

- Set declaration: `Name [as <alias>] [color]` — the alias comes first, the color is the line-trailing token (universal modifier order, §2A.2)
- Intersections: `Set1 + Set2 Label` — label follows the last set reference (no colon)
- `proportional` (bare line): each circle's area follows its set's `size:`, and each overlap's area follows its own `size:` — two sets exactly, three sets approximately. Without it, circles are equal and `size:` warns `W_VENN_SIZE_UNUSED`

```
venn Engineers by Language
proportional

Python as py blue size: 480
JavaScript as js orange size: 360
Go as go teal size: 150

py + js Python and JavaScript size: 140
py + js + go All three size: 25
```

- `size:` is same-line metadata: a set's count, or the count every listed set shares (a pair's count includes the all-sets items). A set needs a positive number, an overlap may be 0 (the circles then do not touch)
- Under `proportional`, a line with no `size:` warns `W_VENN_SIZE_MISSING` and draws at equal size (a set at the average size, a pair at the default depth); an overlap larger than a set it holds warns `W_VENN_SIZE_TOO_LARGE` and draws at that set's size
- Leader lines start where a pair's circles cross on the figure's outer edge and never cross a circle. The all-sets label in a three-set venn is the exception: its region touches no outer edge, so its leader runs from its centre
- Legacy `Name(color) alias X` is silently absorbed into the set name (no dedicated error since 0.43.0) — use `as X`

### 17.5 Quadrant Diagrams

<!-- TYPE:quadrant -->

<!-- TIPS start -->

**Styling tips:** Name the four quadrants as meaningful categories (not just positions) and call out the outliers; normalize values to 0–1 so the points spread across the whole space.

<!-- TIPS end -->

```
quadrant Crew Assessment
x-labels Low Skill, High Skill
y-labels Low Loyalty, High Loyalty

top-right Promote green
top-left Train yellow
bottom-left Maroon red
bottom-right Watch Closely purple

Quartermaster 0.9 0.95
Navigator 0.85 0.8
```

- Axis labels: `x-labels Low, High` / `y-labels Low, High` — comma-separated (low/high pair, not a data row; comma is the delimiter here by design). The axes hold no numbers, so an `x-axis` / `y-axis` line here warns (`W_UNKNOWN_DIRECTIVE`), names the `x-labels` line, and is ignored
- Position labels: `top-right Label` — space-separated
- Data points: `Label x y` — follows §15 Rule A (space-separated canonical; a comma between x and y is tolerated, and axis labels above keep their comma)

---

## 18. Mindmap Diagrams

<!-- TYPE:mindmap -->

<!-- TIPS start -->

**Styling tips:** keep each node to 1–3 words; let depth carry the structure — don't echo a parent's word in its child; color the top-level branches distinctly with a tag group; favor breadth over long single chains.

<!-- TIPS end -->

A hierarchy of ideas branching out from a central root. By default the top-level branches split left and right, balanced by leaf count, joined by S-curves, each branch in its own hue; `radial` puts the root at the centre with one ring per depth. Hierarchy is established by indentation, nodes accept descriptions and tag-driven coloring, and any subtree can be collapsed by default.

```
mindmap Product Strategy

tag Priority as p
  High red
  Low green

Research
  User Interviews p: High
  Competitor Analysis
Development p: High
  MVP Features
    Auth System
      description: Login, signup, OAuth
    Dashboard
  Nice-to-haves p: Low collapsed
    Dark Mode
```

### Declaration

```
mindmap [Title]
```

The title doubles as the root node — `mindmap Product Strategy` renders a root labeled "Product Strategy". Indent-0 lines under the title become its children.

Omitting the title enables **multi-root mode**: each indent-0 line starts its own tree, and the title is inferred from the first root.

```
mindmap

Q1 Goals
  Ship MVP
Q2 Goals
  Launch marketing
```

### Hierarchy

Indentation alone defines parent / child. Any indent step (typically two spaces) nests a node under the line above it.

```
mindmap Root
  Branch A
    Leaf A1
    Leaf A2
  Branch B
```

### A label is plain text

A node label is plain text, as on every chart type (spec §1.12): `**`, `*`, `_`, backticks and `[text](url)` draw as typed. Put emphasis, code and links in the node's `description`, which reads inline markdown.

```
Charts
  Soundings
    description: Depth in **fathoms**, from [the almanac](https://example.com)
```

### Descriptions

Nodes accept a `description` field as either same-line metadata or an indented sub-line. Both populate the same field; same-line wins if both are present.

```
mindmap Onboarding

Surveys description: Quarterly NPS survey
Auth System
  description: Handle login, signup, OAuth flows
  description: OAuth supports Google and GitHub
  Login Page
```

- Multiple `description` lines accumulate into a multi-line description.
- Indented descriptions must appear **before** any child node — placing one after a child emits a warning.
- Only the literal key `description` is recognized as indented metadata; everything else indented under a node is treated as a child node (e.g. `role: Engineer` becomes a child labeled "role: Engineer").
- Empty `description:` is silently skipped.
- Inline markdown is supported: `**bold**`, `*italic*`, `` `code` ``, `[links](url)`, and `- bullet` lines render as `• bullet`.

### Metadata keys

Same-line metadata uses the universal `key: value, key2: value2` form (§1.4). Recognized keys:

| Key                         | Effect                                 |
| --------------------------- | -------------------------------------- |
| `description`               | Description text (see above).          |
| Tag alias (e.g. `p:`, `d:`) | Assigns the node to a tag-group value. |

```
Task p: High, d: Engineering
Demo Video description: 2-min product walkthrough
Nice-to-haves p: Low collapsed
```

### Node color

Color comes from **tag groups** (§1.3 of the spec). Declare a tag, then reference it via its alias in same-line metadata. A trailing color word on a node (`Ship MVP blue`) colours that node alone and wins over its tag (spec §17.7A). In the preview legend, a colour that no tag value names shows faint and unnamed, as on the whiteboard. With no `tag` block, this happens only when two or more colours are in use:

```
mindmap Roadmap

tag Priority as p
  High red
  Medium yellow
  Low green

Ship MVP p: High
Polish UX p: Medium
```

### Collapse

Any node with children may be collapsed. Add a bare `collapsed` trailing flag to the node line (§1.8) to make a subtree start collapsed; collapsed nodes render with an accent drill-bar so they remain discoverable. The flag is case-sensitive lowercase — a node actually named "… Collapsed" (capitalized) or a quoted name keeps the word as label text. Collapse is **portable view-state** — because the `collapsed` marker lives in the source, every renderer (app, `dgmo` CLI, remark-dgmo, Obsidian, code-fence embeds) reproduces the collapsed view from the `.dgmo` alone; in the app, collapsing/expanding a node writes/removes the marker in the source (source stays the single source of truth), and a runtime `viewState.cg` from a Snapshot link is applied in addition to source markers.

```
Nice-to-haves p: Low collapsed
  Dark Mode
  Export PDF
```

### Options

| Option                 | Effect                                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `active-tag GroupName` | Sets the default active tag group.                                                                                                                       |
| `color-by-depth`       | Bare flag; colour nodes by depth instead of by tag (off by default).                                                                                     |
| `radial`               | Bare flag; the root at the centre, each depth on a ring around it, each branch given room by its leaf count, joined by straight spokes (off by default). |

The `palette` line applies as elsewhere (§1.10).

---

## 19. Wireframe Diagrams

<!-- TYPE:wireframe -->

<!-- TIPS start -->

**Styling tips:** Keep it low-fidelity — boxes, labels, and one primary action `(Sign in) primary` per screen, grouped by region. Links are bare text (`Forgot password?`); `[brackets]` is an input field.

<!-- TIPS end -->

Wireframe diagrams use **visual-mnemonic syntax** where bracket characters communicate element type.

### Declaration

```
wireframe Page Title
```

### Form Factor

```
mobile
```

Switches to narrow vertical layout (375px). Desktop (1200px, horizontal regions) is the default.

### Visual-Mnemonic Elements

| Syntax                    | Element         | Example                         |
| ------------------------- | --------------- | ------------------------------- |
| `[text]` (leaf)           | Text input      | `[Email address]`               |
| `[Name]` (with children)  | Group/region    | `[Sidebar]` + indented children |
| `(Label)`                 | Button          | `(Submit)`                      |
| `{A \| B \| C}`           | Dropdown/select | `{Small \| Medium \| Large}`    |
| `<x>` / `< >`             | Checkbox        | `<x> Remember me`               |
| `(*) Label` / `( ) Label` | Radio button    | `(*) Option A`                  |
| `# Text` / `## Text`      | Heading         | `# Sign In`                     |
| `---`                     | Divider         | `---`                           |
| `- text`                  | List item       | `- Electronics`                 |
| Bare text                 | Text/paragraph  | `Welcome to our app`            |

### Keyword Elements

| Keyword       | Type           | Parameters                             |
| ------------- | -------------- | -------------------------------------- |
| `nav`         | Block          | Children are nav items                 |
| `tabs`        | Block          | Children are tab labels                |
| `table`       | Block          | Comma-separated rows; first = header   |
| `table RxC`   | Skeleton table | `table 5x4` + optional header row      |
| `image`       | Leaf           | `round`, `wide` hints                  |
| `modal Title` | Block          | Rendered as separate panel below       |
| `skeleton`    | Block          | Children render as grey placeholders   |
| `alert`       | Block          | Optional semantic state                |
| `progress N`  | Leaf           | Value 0-100: `progress 60`             |
| `chart type`  | Leaf           | `chart line`, `chart bar`, `chart pie` |

### Flags (States)

Wireframe uses flag keywords as a trailing-keyword list (not `key: value`):

```
(Submit) disabled
(Delete) destructive
(Cancel) ghost
[Email] password
[Notes] textarea
[Cards] horizontal
[Advanced] collapsed
[Messages] scrollable
<x> Dark mode toggle
```

Available states: `disabled`, `active`, `selected`, `empty`, `ghost`, `destructive`, `success`, `warning`, `info`, `scrollable`, `collapsed`, `toggle`, `password`, `textarea`, `horizontal`, `primary`.

### Multi-Element Lines

Two or more spaces between segments create separate elements:

```
Email  [user@example.com]    // label + field (2 segments)
(-)  1  (+)                  // 3 inline items
$299.99  ~~$349.99~~         // 2 inline texts
```

- **2 segments** (bare text + element): label-for-element pairing
- **3+ segments**: inline items, no label pairing
- **Single space = same element**: `Cart (3)` is one text element

### Group Disambiguation

- `[Name]` with indented children = group/container
- `[Name]` with no children = text input
- `[Name] horizontal/scrollable/collapsed` = group (even without children)

### Table Syntax

Explicit rows (comma-separated, first row = header):

```
table
  Name, Email, Role
  John, john@, Admin
  Sally, sally@, Editor
```

Skeleton shorthand:

```
table 5x4
  Name, Email, Role, Status
```

A wireframe draws at most 2500 table cells, counted across all its tables (rows times columns; a header row sets the column count, and a table with no data rows counts its header row as one row). Past that the diagram is refused with `E_WIREFRAME_TABLE_TOO_LARGE`: a mockup shows a few sample rows, not the whole data set.

### Layout Model

- Desktop: 1200px wide, top-level regions arrange horizontally
- Mobile: 375px wide, all regions stack vertically
- Smart sizing: `sidebar` → ~25%, `main`/`content` → fill, `header`/`footer` → full width
- `horizontal` flag on groups arranges children in a row

### Example

```
wireframe Login Page

[Header]
  nav
    Home active
    Settings

[Main]
  # Sign In
  Email  [user@example.com]
  Password  [****] password
  <x> Remember me
  (Sign In)
  (Forgot Password?) ghost
```

---

## 20. Tech Radar Diagrams

<!-- TYPE:tech-radar -->

<!-- TIPS start -->

**Styling tips:** Group blips into the four domain quadrants and let the rings carry adoption stage (Adopt→Hold); annotate movement with a `trend`. When the source is a numeric score, bucket it into a ring and keep the number in the description.

<!-- TIPS end -->

```
tech-radar Title

rings
  Adopt
  Trial
  Assess
  Hold

top-right Techniques
  Continuous Deployment ring: Adopt, trend: stable
    Fully adopted across all services.
  Micro Frontends ring: Trial, trend: up

top-left Tools
  Vite ring: Adopt, trend: up
  Webpack ring: Hold, trend: down
```

### Rings

Declared in a `rings` block, one per indented line. Order: innermost (first) to outermost (last). Any names, any count.

Aliases supported: `Adopt as a` — then blips can use `ring: a`. (Universal alias syntax per §2A.)

### Quadrants

Exactly 4 required. Each is a top-level header that leads with its position, then the quadrant's name, as on a `quadrant` chart's label line:

```
position Name [color]
```

**Positions:** `top-left`, `top-right`, `bottom-left`, `bottom-right` — each used exactly once.

Optional color override, a trailing color word: `top-left Tools purple`. The old `Tools quadrant: top-left` form is an error that names the rewrite.

Default colors: top-left=blue, top-right=green, bottom-left=red, bottom-right=orange.

### Blips

Indented under their quadrant. Require `ring` metadata (case-insensitive match). Optional `trend`:

```
  Item Name ring: Adopt, trend: stable
```

**Trends:** `new` (double circle), `up` (inward crescent), `down` (outward crescent), `stable` (plain circle). Omitting renders plain circle.

### Descriptions

Further-indented lines below a blip. Supports inline markdown (bold, italic, code, links).

```
  Rust ring: Assess, trend: new
    Evaluating for **performance-critical** services.
```

### Numbering

Blips receive sequential global numbers. Order: quadrants clockwise (top-left → top-right → bottom-right → bottom-left), then by ring (innermost first), then declaration order.

### Directives

- `no-blip-legend` — suppress the four-column blip listing. The listing renders by default on every surface (export and live/interactive alike).

---

## 21. Cycle Diagrams

<!-- TYPE:cycle -->

<!-- TIPS start -->

**Styling tips:** Aim for 3–6 stages so the loop stays legible; name each as a short step and let the closed ring imply repetition (no wrap-around edge needed). An indented line adds a description.

<!-- TIPS end -->

Circular process flows where nodes sit on a ring and directed edges connect each to the next, wrapping from last back to first. Common use: OODA loops, PDCA, product lifecycles, continuous improvement.

### Declaration

```
cycle [Title]
```

### Nodes

Non-indented lines declare nodes. Nodes are positioned on the circle in source order. Minimum two nodes.

```
cycle PDCA

Plan
Do
Check
Act
```

Color via the trailing-token form when it's the only setting:

```
Plan green
Do blue
Check orange
Act red
```

### Tag Groups

Color the steps by category with a tag group (§1.3) declared before the first step. Values are indented under `tag <Name> [as <alias>]`; a bare value auto-picks a palette color. A step takes its value as `<alias>: <Value>` on its declaration line; a space after the colon is optional (`t:big` = `t: big`).

```
cycle The Pirate Raid Cycle

center CENTER
autonumber

tag type as t
  big green
  small yellow
  tiny red

Scout t:big
  Spot merchant vessels from afar
Pursue t:small
  Raise the colors, trim the sails
```

- A step's own color wins over its tag color. Write it before the tag: `Plan green p: Do` (a color after the tag value would read as part of the value). An edge inherits its source step's color.
- Several groups on one step are comma-separated: `Scout t: big, r: Fast`.
- The first value is the group's default: a step with no value takes it. Mark another with a trailing `default`.
- The first declared group colors the steps; `active-tag <Name>` picks another, `active-tag none` turns tag coloring off. The legend lists every group; `no-legend` hides it.
- The `tag` keyword is lowercase and goes before the first step: a lowercase `tag` line after a step is an error (`E_TAG_DECLARED_AFTER_CONTENT`), while a step called `Tag assets` stays a step.

### Descriptions

Indented lines under a node become the description. Inline markdown is supported (`**bold**`, `*italic*`, `` `code` ``, `[links](url)`), and `- item` renders as `• item`. Lines join into one paragraph — a blank line or a trailing `\` keeps a break (§1.11).

```
Observe
  Gather raw information from the environment
  Monitor **unfolding** circumstances
```

A same-line `description:` works too, and concatenates with any indented lines (same-line first):

```
Plan description: Set the objective and the route
```

### Edges

Edges are **implicit** — every node connects to the next, with the last wrapping to the first. Use `->` lines when you want to label or style an edge, or to send it somewhere else. Indent the edge line under its source node, before or after description lines.

```
Observe blue
  -Unfold circumstances->
    Synthesize raw data into actionable context
```

Each `->` line under a step is one arrow. A line with **no target** (`->`, `-Label->`), or one naming the next step, labels and styles the step's own arrow to the next step. A line naming **any other step** (`-Rework-> Plan`) is an arrow to that step. The target matches a step label, ignoring case; it is the text after `->` and before any `key: value` metadata.

**Back edge** — keep the forward arrow AND add a way back. Write both lines under the step. The back edge is drawn dashed, inside the ring, in the source step's colour unless `color:` is set:

```
cycle Release Train

Plan
Build
Review
  -Approved->
  -Rework-> Plan color: red
Ship
```

**Redirect** — a step whose only `->` lines name other steps loses its arrow to the next step; the named arrows replace it and are drawn solid:

```
cycle a process

T1
T2
T3
T4
  -Rework-> T2
```

Here T4 returns to T2, and T1 is a lead-in step with no arrow into it. Steps keep their ring places in source order. An arrow to the previous step runs just inside the ring; an arrow to any other step crosses the interior, bowed clear of the other steps, the `center` text and the other labels. A target that names no step, or the step itself, is an **error** on that line (with a "Did you mean" hint) and that arrow is not drawn. Several lines for the next step, or for the same other step: the last one wins.

### Edge Metadata

Edges use the long-form `color: <name>` (narrow exception per §1.5 — edges have no trailing-token slot). `width` is in pixels.

| Key     | Default                    | Notes                   |
| ------- | -------------------------- | ----------------------- |
| `color` | inherits source node color | Long-form only on edges |
| `width` | 3–4 px                     | Stroke width            |

```
Decide orange
  -Commit to action-> color: orange, width: 5
Act red
  -> width: 4
```

### Shape and Direction Directives

| Directive          | Effect                                                                             |
| ------------------ | ---------------------------------------------------------------------------------- |
| `circle-nodes`     | Render nodes as uniform-diameter circles instead of rounded rectangles             |
| `counterclockwise` | Run the cycle counterclockwise (default: clockwise)                                |
| `center TEXT`      | Text in the middle of the ring (`center PDCA`; quotes optional, lowercase keyword) |
| `autonumber`       | Number the steps 1, 2, 3… in source order, as a badge on each node's outer edge    |

### Span Metadata

`span` controls the relative arc distance from a node to the next one. Default is `1`; decimals are allowed. Zero or negative values are a parse error. Use this to bias a step's footprint on the ring.

Because `span` rides alongside other keys, use the same-line metadata form — color reverts to long-form when sharing a line:

```
Plan color: green, span: 2
Do color: blue, span: 1
Check color: orange, span: 1
Act color: red, span: 1.5
```

### Parsing Notes

- Node labels cannot contain `->` or `<-` — parse error with hint.
- A bare `-` followed by non-arrow text inside an indented block is a bullet, not an edge.
- Minimum 2 nodes required.

### Complete Example

```
cycle OODA Loop

Observe blue
  Gather raw information from the environment
  Monitor unfolding circumstances
  -Unfold circumstances-> color: blue
    Synthesize raw data into actionable context
    Identify **key patterns** and anomalies

Orient green
  Analyze and synthesize observations
  Form a mental model of the situation
  -Form hypothesis-> color: green

Decide orange
  Select a course of action
  -Commit to action-> color: orange

Act red
  Execute the chosen course of action
  -Generate feedback-> color: red
    Results flow back into observation
```

---

## 22. Journey Map Diagrams

<!-- TYPE:journey-map -->

<!-- TIPS start -->

**Styling tips:** A journey map is a story about one specific person, so author it richly even when the prompt is thin — fill the gaps with plausible, concrete detail rather than leaving it skeletal. **Persona:** give them a real first name, a color, and a short background — `persona Gina green`, then a sentence or 2–3 indented bullet (`- …`) lines covering who they are, their goal, and their constraints. Always color the persona (trailing color word after the name, or `persona Name color: green`) so the protagonist's card stands out. When the prompt implies a customer archetype, let the name's first letter echo it (a fanatic → Fred, a casual user → Carl, a beginner → Betty) — a light touch, never forced. **Structure:** organize the journey into 2–4 `[Phase]` sections, each holding 1–3 steps — and never one step per phase across the board. If every phase has exactly one step you've just bracketed a flat list; that 1:1 mapping is wrong — either give phases multiple steps or drop the brackets and let the steps run flat. Give every step a 1–5 `score:` (and a single-word `emotion:` at the highs and lows) so the mood curve has shape. **Depth per step:** every step gets a `description:` (what actually happens there) plus 2–5 annotations drawn from `pain:` (friction, red), `opportunity:` (a fix, green), and `thought:` (what they're thinking, italic) — choose the ones that genuinely fit that moment; a smooth early step might be all `thought:`/`opportunity:`, a trough heavy on `pain:`. Don't pad every step identically — let the friction cluster where the score dips so the arc reads true.

<!-- TIPS end -->

Persona-centric mood landscapes. Steps carry a 1–5 score and optional emotion label; the renderer draws an emotion curve over phase-grouped step cards. **Declaration is required** — the `journey-map` keyword must appear on the first line (no inference, to avoid colliding with kanban's `[Column]` + indented items shape).

### Declaration

```
journey-map [Title]
```

### Persona

One persona per diagram. Name is the rest of the line; an indented line under it is a description.

```
persona Tech-Savvy Shopper
  28yo developer, price-sensitive, does extensive research
```

A persona takes a trailing colour word (`persona Captain Mara green`), or the indented `color:` key:

```
persona Captain Mara
  color: green
  description: Veteran navigator chasing one last horizon
```

### Phases

Phases are `[Bracket]` headers at indent 0. Steps live indented under them. Phases are optional — omit them for a continuous flat flow.

A bare `collapsed` flag on the phase line (`[Research] collapsed`) starts the phase folded to a narrow column with the collapse bar. Nothing else may follow a phase header.

```
[Research]
  Compare specs score: 4
  Watch reviews score: 5
```

### Steps and Scores

Steps are step-name lines with §1.4 same-line metadata. `score` (1–5 integer, higher = better) and `emotion` (single word) are explicit, reserved keys. Scoreless steps render as cards but contribute no curve point.

```
Compare specs score: 4
Hit error score: 1, emotion: Frustrated
Got resolution score: 5, emotion: Relieved, ch: Mobile
Browsed casually                                      // no score = no curve point
```

- `score` outside 1–5, floats, or negatives → parse error.
- Multi-word emotion labels (e.g. `emotion: Very Happy`) → parse error.
- The legacy bare-score form (`Step | 4 Delighted`) is removed — the pipe tail is absorbed into the step name and only the "has no score" warning surfaces. Use `score: <N>, emotion: <Word>`.

### Reserved Metadata Keys

Six keys are reserved on step lines and indented annotation lines. `score` and `emotion` belong on the step line; the rest are typically indented under the step as their own lines.

| Key           | Meaning           | Render                        |
| ------------- | ----------------- | ----------------------------- |
| `score`       | 1–5 integer       | curve point + card intensity  |
| `emotion`     | single-word label | emoji/label badge on the card |
| `description` | general context   | plain text under the card     |
| `pain`        | pain point        | red callout                   |
| `opportunity` | improvement idea  | green callout                 |
| `thought`     | inner monologue   | italic callout                |

Multiple annotations per step are allowed; each goes on its own indented line.

```
Forced account creation score: 1, emotion: Frustrated
  pain: Wants guest checkout
  pain: Password requirements too strict
  opportunity: Add social sign-in
  thought: This should not be this hard
  description: Spent ~4 minutes wrestling the form
```

### Tag Groups

Standard tag blocks with aliases color the step cards by a categorical dimension (channel, device, persona segment, …). Reference the tag via its alias in step metadata.

```
tag Channel as ch
  Web blue
  Mobile purple
  Email teal
  In-Person green

[Research]
  Compare specs score: 4, ch: Web
  Ask friends score: 4, ch: In-Person
```

### Directives

| Directive              | Effect                                          |
| ---------------------- | ----------------------------------------------- |
| `active-tag GroupName` | Set the active tag group for step-card coloring |
| `palette`              | The universal palette line (§1.10)              |

### Flat Mode

Omit `[Phase]` headers for a single horizontal strip:

```
journey-map Quick Feedback

Opened app score: 4
Searched for feature score: 3
Hit error score: 1, emotion: Frustrated
  pain: No helpful error message
Contacted support score: 2
Got resolution score: 5, emotion: Relieved
```

### Rendering Notes

- Emotion curve is the hero — filled area chart with gradient (green above the 3 midline, red below).
- Step cards tint by score (1=red → 5=green, palette-aware); phase headers tint to the phase's average score.
- Sharp-drop zones (≥ 2 between consecutive scored steps) auto-accent.
- Subtle horizontal grid lines at 1–5; score legend auto-generated.

---

## 23. Pyramid Diagrams

<!-- TYPE:pyramid -->

<!-- TIPS start -->

**Styling tips:** Keep to a few tiers (3–5), widest at the base, and label each tier with its value — bands are uniform height, so the number carries the magnitude. For a funnel-shaped dataset, list the smallest stage first.

<!-- TIPS end -->

Hierarchical pyramid visualization with stacked layers, descriptions, and optional per-layer color. Source order reads apex-first (top of file = top of pyramid).

### Declaration

```
pyramid [Title]

LayerLabel
LayerLabel blue
LayerLabel green
  Indented description
```

The first line declares the chart type and an optional title. Each non-indented, non-directive line declares one layer. At least two layers are required.

### Example

```
pyramid Maslow's Hierarchy

Self-Actualization purple
  Morality, creativity, acceptance of facts.

Esteem blue
  Respect, recognition, confidence.

Love & Belonging green
  Friendship, intimacy, family.

Safety yellow
  Security, employment, health.

Physiological orange
  Food, water, warmth, rest.
```

### Layer Metadata

| Key           | Type         | Default | Description           |
| ------------- | ------------ | ------- | --------------------- |
| `color`       | palette name | auto    | Layer color           |
| `description` | string       | —       | One-liner description |

### Descriptions

Indented lines under a layer are description text. Markdown inline formatting (`**bold**`, `*italic*`, `` `code` ``, `[links](url)`) is supported. Bullets written as `- item` render as `• item`. Lines join into one paragraph — a blank line or a trailing `\` keeps a break (§1.11).

### Directives

| Directive  | Effect                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| `inverted` | Flip apex to the bottom (funnel orientation). Source order is preserved — the first layer is always the visual top. |

### Overflow Handling

When descriptions don't fit a layer's band the renderer wraps at the column edge, truncates with `…`, auto-alternates descriptions left ↔ right when one column can't hold them, and (in-app) reveals the full description on highlight while hiding siblings.

---

## 24. Ring Diagrams

<!-- TYPE:ring -->

<!-- TIPS start -->

**Styling tips:** Order rings core→outward by hierarchy, not by size — band thickness is uniform and carries no proportional meaning (use pie/funnel for part-of-whole). Keep any value you want read at a glance in the ring’s own label.

<!-- TIPS end -->

Concentric-ring visualization for nested or hierarchical categories. Source order reads core-out: top of file = innermost element (rendered as a filled disc), last line = outermost ring. Min 2 layers, max 15.

### Declaration

```
ring [Title]

LayerLabel
LayerLabel blue
LayerLabel green
  Indented description
```

### Example

```
ring Captain's Sphere of Influence

fill-solid

Captain purple
  Final word on heading and plunder,
  keeper of the ship's charter.

Quartermaster description: "Second-in-command, divvies the booty"

Crew green
  Deckhands, gunners, and powder monkeys.

Allied Crews orange
  Loose alliances kept by oath.

The Open Sea cyan
  Weather, currents, and rival flags.
```

### Layer Metadata

| Key           | Type         | Default | Description           |
| ------------- | ------------ | ------- | --------------------- |
| `color`       | palette name | auto    | Ring color            |
| `description` | string       | —       | One-liner description |

### Descriptions

Indented lines under a layer are description text. Markdown inline formatting is supported. Bullets written as `- item` render as `• item`. Lines join into one paragraph — a blank line or a trailing `\` keeps a break (§1.11). Descriptions appear in a stacked side list with colored accent bars.

### Directives

| Directive                     | Effect                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `fill-solid` / `fill-outline` | Render rings with full intent color, or outline-only, instead of the default 25% tint (fill family). |

`inverted` is **not** valid on ring diagrams (rings are rotationally symmetric). Using it emits an error-severity diagnostic and the line is discarded.

### Color Validation

Unknown color names emit an error-severity diagnostic with a "Did you mean…?" hint, and the layer falls back to its series color so the chart still renders.

### Label Degradation

When ring band thickness would force the in-band label below the readable floor (12 px), in-band labels are skipped entirely and the side list shows the layer names instead.

---

## 24C. Treemaps

<!-- TYPE:treemap -->

<!-- TIPS start -->

**Styling tips:** Format the values with `format currency USD`, `format compact` or `unit` (§16.1.4); with none they compact (`320k`). Reach for `depth N` once a tree goes past ~3 levels (deeper subtrees collapse to a drillable block) and `other-below N` to fold a long tail of tiny categories into one **Other** box. Pick the color mode to match intent: tags for categories, `heat` for a gain/loss heatmap, branch for zero-config structure. Add `sunburst` to render a **sunburst / hierarchical pie** — best for shallow trees where you want "share of a circle"; keep the rectangular default for deep trees or precise magnitude comparison.

<!-- TIPS end -->

Nested rectangles sized by value — the canonical way to show a hierarchy's proportions at a glance (budgets, disk usage, portfolios, taxonomies). Indentation is the hierarchy; a bare trailing number on a leaf is its size; parents auto-sum their children. Built on a squarified layout so cells keep good aspect ratios.

### Declaration

```
treemap [Title with units, e.g. "Cloud Spend ($)"]

Branch
  Leaf 320
  Leaf 180
```

### Example

```
treemap Q3 Budget

tag Team as t
  Eng blue
  Sales green
  Ops orange

Engineering t: Eng
  Platform 320
  Mobile 180
  Data 140
Go-to-Market t: Sales
  Ads 90
  Field Sales 130
Operations t: Ops
  Cloud 110
  Support 70
```

### Value & hierarchy

- **Indentation** sets the hierarchy (same model as mindmap / org).
- A **bare trailing number** on a leaf is its size (`Platform 320`) — the funnel/sankey idiom (§1.5). Digit grouping is accepted, `1,000` or `1_000` (§16 Rule A).
- **Parents auto-sum** their descendants; a trailing number on a branch line stays part of its name (`Level 0`), never a size.
- To keep a label that genuinely ends in a digit, **quote it** (`"Region 5"`); unquoted `Region 5` parses as label `Region`, value `5`.

### Color modes

Three modes, with the source-declared default selected as **heat → tag → branch** — the universal precedence shared with map and boxes-and-lines. The `active-tag` directive pre-selects a dimension from source; the desktop app adds a runtime switcher that previews the others without editing source:

| Mode       | When it's the default                   | Coloring                                                |
| ---------- | --------------------------------------- | ------------------------------------------------------- |
| **heat**   | any `heat:` value / `heat` directive    | value ramp over a second per-node `heat:` metric        |
| **tag**    | a `tag` group is declared (and no heat) | categorical color per tag value (legend hover-dims)     |
| **branch** | neither tags nor heat                   | each top-level branch a distinct hue, tinted with depth |

### Tags

Declare a `tag` group before content and apply it inline (`Engineering t: Eng`); children inherit the tag unless they override it. See §1.3.

### Heat metric & ramp

Add a per-node `heat:` number (a second metric, distinct from size; negatives/floats ok) and name the ramp with a `heat <Label> [low] [high]` directive. Colors are optional and **data-aware**: data that crosses zero defaults to a diverging `red·neutral·green` ramp with the midpoint pinned at 0; one-sign data defaults to a sequential `neutral·accent` ramp. One explicit color = `neutral→hue`; two = `low → high` (with a neutral midpoint). **Named palette colors only — no hex.** `heat:` is used instead of `score:` (which journey-map reserves for 1–5 emotion, §22).

### Node Metadata

| Key     | Type           | Default | Description                               |
| ------- | -------------- | ------- | ----------------------------------------- |
| `heat`  | number         | —       | Color-by-value metric (signed / float ok) |
| `<tag>` | declared value | —       | Tag value via the group's alias or name   |

### Directives

| Directive                             | Effect                                                                                                                                                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heat <Label>`                        | Name (and optionally color) the value ramp; pairs with the `heat:` key.                                                                                                                                                                            |
| `active-tag <GroupName \| HeatLabel>` | Pre-select the resting color dimension from source: a tag group name for categorical fill, or the heat ramp's label (`Value` if unnamed) for the ramp. `active-tag none` forces branch mode. The app's runtime switcher still previews the others. |
| `depth N`                             | Render N levels; deeper subtrees collapse to a drillable solid block (a render budget).                                                                                                                                                            |
| `no-value`                            | Hide value labels.                                                                                                                                                                                                                                 |
| `no-percent`                          | Hide percentage labels.                                                                                                                                                                                                                            |
| `no-headers`                          | Hide parent header bars (a no-op in `sunburst` and `icicle` mode).                                                                                                                                                                                 |
| `no-legend`                           | Hide the legend.                                                                                                                                                                                                                                   |
| `sunburst`                            | Render as a **sunburst / hierarchical pie** (concentric rings) instead of rectangles. Formerly `radial`, which is now an error.                                                                                                                    |
| `icicle`                              | Render as an **icicle**: root on the left, one column per depth level, each node's height its share of the whole. Not with `sunburst`.                                                                                                             |

With no `format`, numbers compact (1.2M, 940k); `format`, `unit` and `locale` set them (§16.1.4).

### Sunburst mode (hierarchical pie)

Add a bare `sunburst` flag and the same hierarchy renders as a sunburst: the center disc is the whole (chart title + grand total), the first ring is the top-level groups, and each outer ring breaks a group into its parts. Tags, `heat`, and `no-value`/`no-percent`/`no-legend` all carry over; `no-headers` is a no-op. An arc's angle is its share of the whole; radius is depth only, so slices stay in **source order** and very thin arcs drop their inline label. Best for shallow trees (≈3 levels); for deep trees or precise magnitude, prefer the rectangular treemap. The flag was called `radial` before; `radial` is now an error that names `sunburst`.

```dgmo
treemap Plunder Spend ($k)
sunburst

Sailing & Rigging
  Rigging 320
  Helm 180
Cannon Battery
  Powder 90
  Shot 130
```

### Icicle mode

Add a bare `icicle` flag and the same hierarchy renders as bands: the top-level groups are the first column on the left, and each column to the right breaks a group into its parts, so depth reads left to right. A band's height is its share of the whole; columns are equal width, and bands stay in **source order**, top to bottom. Each band is labelled with horizontal text — the name, then value · share — and a band too short for its label drops it. Tags, `heat`, and `no-value`/`no-percent`/`no-legend` carry over as in sunburst mode; `no-headers` is a no-op. `icicle` and `sunburst` are two layouts of one hierarchy, so setting both is an error. Prefer it to the sunburst for deeper trees or long names.

```dgmo
treemap Plunder Spend ($k)
icicle

Sailing & Rigging
  Rigging
    Lines 200
    Sails 120
  Helm 180
Cannon Battery
  Powder 90
  Shot 130
```

### Interactivity vs export

In the desktop app a treemap is interactive: click a parent to drill in (with a breadcrumb), hover for a tooltip (path / value / % / heat), and flip the color mode. Static SVG / PNG export is the clean, full tree with none of that chrome — the same interactive-vs-export split the map chart uses.

---

## 24D. Block Diagrams

<!-- TYPE:block -->

<!-- TIPS start -->

**Styling tips:** Reach for `block` when the **arrangement is the message** (system/hardware/architecture layouts) — not when you just want boxes auto-connected (that's `boxes-and-lines`/`flowchart`). Group with **containers** (indent a sub-grid) and **tag the container** so the colour cascades to its children. Don't write `columns` unless you need to override the inferred width; a lone block on a row already fills it. Mark a busy subsystem `collapsed` to keep the overview readable.

<!-- TIPS end -->

An author-controlled **grid** of rectangular blocks — for diagrams where the 2-D arrangement itself is the meaning (system block diagrams, hardware/signal chains, layered stacks, deployment topologies). Unlike the auto-layout diagrams, you place the blocks; the renderer still derives every pixel (column widths, row heights, gaps). One source line = one row; `[Label]` is a block; `_` is an empty cell.

### Declaration

```
block [Title]

[Web] [Mobile] [CLI]
[API Gateway]
[Auth] [Orders] [Billing]
```

### Example

```
block Web Service Architecture

tag Layer as l
  Edge blue
  Service green
  Data orange

[Clients] l: Edge
  [Browser] [Mobile] [CLI]

[Backend] l: Service
  [Auth] [Orders]
  [Inventory] [Billing]

[Data] l: Data collapsed
  [Postgres] [Redis]
```

### Grid & columns

- One **source line = one row**; blocks fill it left-to-right.
- **Columns are inferred** from the widest row — you rarely write `columns`. A lone block on a row **fills the width**; a short row whose block count evenly divides the column count **spreads to fill** (two blocks in a 4-column grid → two half-width blocks).
- `columns N` overrides the inferred width (e.g. to leave trailing empty cells).
- `_` is a deliberate **empty cell**; repeat `_ _` for a wider gap.

### Tags (outside the bracket, cascade)

Metadata goes **after** the `]`, never inside — the boxes-and-lines group idiom (so a colon inside a label, `[API: v2]`, stays label text). Tag a **group** and the colour **cascades** to its children; tag an **individual box** to **override** the cascade.

```
[Services] s: Healthy        ← group: cascades to children
  [Auth] [Orders] s: Degraded ← Auth inherits Healthy; Orders overrides
```

Declare the `tag` group before content; named palette colours only. See §1.3.

### Containers & collapse

- A block becomes a **container** by indenting a sub-grid under it. Sibling containers **stack vertically** (each needs its own body); the horizontal grid is for the leaf blocks inside a container.
- Add the bare `collapsed` flag to start a container **folded** — it renders as a header band with the standard collapse-bar (the org / sitemap / mindmap signal). Collapse / expand is interactive in the desktop app; static export renders the authored state.

### Span

For an **uneven** span (a block covering some but not all columns), use the same outside-metadata idiom: `[Ingress] span: 2`. A span larger than the column count clamps to it.

### Tall boxes

`rows: N` makes a block **N rows tall**: `[Key Partners] rows: 2`. The rows below it place their blocks in the first columns it leaves free, so they flow around it — you never write a placeholder for a covered cell. A `rows:` value past the last row stops at it. A row a tall block starts in or covers keeps its spans as written (no spread-to-fill).

```
block Business Model Canvas
[Key Partners] rows: 2, span: 2 [Key Activities] span: 2 [Value Propositions] rows: 2, span: 2 [Customer Relationships] span: 2 [Customer Segments] rows: 2, span: 2
[Key Resources] span: 2 [Channels] span: 2
[Cost Structure] span: 5 [Revenue Streams] span: 5
```

### Notes

`- note` lines indented under a block **alone on its line** are drawn inside the box, as bullets under its label; the box grows to hold them.

```
[Frontend]
  - React and Vite
  - Served from the edge
```

Under a row of several blocks, a note names its box with the label the row already uses: `[Label] - note`. Each box gets its notes in source order, so every box of a canvas can carry its own.

```
[Key Partners] rows: 2, span: 2 [Key Activities] span: 2 [Value Propositions] rows: 2, span: 2
  [Key Partners] - Suppliers
  [Value Propositions] - Works offline
```

A bare `- note` under such a row warns and is left out, since no one box owns it. A label that is not in the row, or is in it twice, warns and its note is left out. The `[Label] - note` form is read only as an indented line under a row of several blocks; at row level it is a block, and under a lone block it starts that block's sub-grid.

### Node Metadata

| Key         | Type           | Default | Description                                |
| ----------- | -------------- | ------- | ------------------------------------------ |
| `span`      | integer ≥ 1    | 1       | Column span (clamps to the column count)   |
| `rows`      | integer ≥ 1    | 1       | Row span (stops at the last row)           |
| `collapsed` | flag           | —       | Start this container folded (collapse-bar) |
| `<tag>`     | declared value | —       | Tag value via the group's alias or name    |

### Directives

| Directive                  | Effect                                                                  |
| -------------------------- | ----------------------------------------------------------------------- |
| `columns N`                | Override the inferred column count for a grid.                          |
| `active-tag <Group>\|none` | Colour by another tag group (the first is active); `none` turns it off. |
| `no-legend`                | Hide the tag legend.                                                    |

### Interactivity vs export

In the desktop app a block diagram is interactive: click a container header to collapse / expand it (the rest of the grid re-flows). Static SVG / PNG export renders the authored state — the same interactive-vs-export split the map and treemap charts use.

---

## 24Ea. Whiteboard Diagrams

<!-- TYPE:whiteboard -->

**Beta — expect rough edges and syntax changes.**

<!-- TIPS start -->

**Styling tips:** Whiteboard is a canvas-first format: people draw on it, and pen strokes (`ink` lines) only ever come from drawing — never write an `ink` line. Generate the readable parts only: `rectangle`, `ellipse`, `database`, `queue`, `document` (a page with a wavy bottom, for a document or file) with a label, `at: X Y` (top-left, integer pixels) and `size: W H`; `arrow` with `from: X Y, to: X Y` and an optional label, or `line` the same way for a connection with no head; add `style: dashed` to an arrow or line for a tentative or optional link, or to a shape for a loose grouping frame; `heads: both` for a two-way arrow; `bend: 40` (px, sign picks the side) to curve a link around something in its way; `text` at a point; `note` with `at: X Y` for a sticky-note comment or open question (a 160 × 99 yellow card by default; `size:` and `color:` are optional). A shape label or a note wraps to its width on its own, so never break a sentence by hand to fit; for separate lines (a heading, a list), drop the inline label and indent each line two spaces under the element line. A note's text (only a note's) reads simple markdown: `**bold**`, `*italic*` or `_italic_`, and a line starting `- ` or `1. ` is a list item whose wrapped lines hang under its text. Leave ~40px between shapes and keep boards small (under ~15 elements). Label a connection on the `arrow` or `line` itself (`arrow emails a code from: …`), never as a separate `text` beside it, and draw one arrow per connection; the label starts at the midpoint and slides clear of shapes and other lines. Draw a zone or group as one `rectangle` with `fill: outline` (add `style: dashed` for a loose frame), never as four `line`s. Colours are palette names (red, green, blue, teal, purple, orange, yellow, cyan, gray); leave colour off for the default ink. When colours mean something, declare `tag Kind as k` with one entry per meaning (`Service blue`) and write `k: Service` on each element instead of `color:` — the colour then lives on the tag line only. An arrow or line end placed inside a shape or note attaches to it and is drawn to its border, so point ends at shape centres. `no-notes` hides every note when the board is shown. Reach for `whiteboard` for a loose drawing someone will scribble over; reach for `boxes-and-lines` when topology should auto-lay-out.

<!-- TIPS end -->

A **free-form whiteboard** on an infinite canvas: rectangles, ellipses, databases, queues, documents, sticky notes, free arrows and lines, text, pasted images and freehand ink, each at absolute pixel positions. Shapes are clean vector outlines; only ink looks hand-made. The export is cropped to the drawing plus a margin. Elements draw in kind bands, bottom to top: images; shapes, sticky notes, arrows and lines (`rectangle`, `ellipse`, `database`, `queue`, `file`, `note`, `arrow`, `line`); text; ink. A band always draws above the one before it. Inside a band, file order decides: a later line draws on top, so shapes, notes and arrows stack either way — except that an arrow or line always draws just above the latest shape or note it is attached to. No syntax sets the band.

### Declaration

```
whiteboard [Title]
```

### Example

```
whiteboard Login ideas
rectangle Sign in at: 60 60, size: 180 70
ellipse OAuth? at: 345 53, size: 170 84, color: blue
arrow from: 150 95, to: 430 95
rectangle Magic link at: 60 250, size: 180 70, color: green
arrow emails a code from: 150 95, to: 150 285, color: green
database Users at: 420 160, size: 140 100, color: purple
queue Email jobs at: 300 380, size: 200 64, color: orange
arrow from: 150 285, to: 400 412, color: orange, style: dashed
line from: 60 340, to: 240 340, style: dashed
text keep it to ONE screen at: 62 184
text 2FA here?? at: 560 -4, color: red
note ask legal about SSO at: 600 300
```

### Elements

One line = one element, led by its keyword. The label is a **bare name** before the first `key:`; metadata is same-line `key: value` pairs. Quote a label that itself contains `word:` (`text "todo: ship" at: 0 0`).

A label can run over several lines: indent them under the element line. An inline label, when present, is the first line. This works on every labelled element — shapes, `note`, `arrow`, `line` and `text`:

```
whiteboard
rectangle at: 0 0, size: 140 60
  Sign in
  with email
text at: 0 90
  keep it to
  ONE screen
```

Body lines are literal — trimmed, but never read as metadata, quotes or comments. A blank line between two of them is an empty line of the label. `image` and `ink` take no indented lines; any are ignored with a warning.

A **shape** label, and a note's text, wraps to its width: each written line is kept and wraps on its own, so a long line breaks at words inside the box. Arrow, line and `text` labels never wrap — each written line is drawn as written.

| Line                                   | Meaning                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `rectangle <label> at: X Y, size: W H` | Box; label centred, wrapped to the box                                                     |
| `ellipse <label> at: X Y, size: W H`   | Ellipse inside that box                                                                    |
| `database <label> at: X Y, size: W H`  | Upright cylinder                                                                           |
| `queue <label> at: X Y, size: W H`     | Cylinder on its side                                                                       |
| `note <text> at: X Y[, size: W H]`     | Sticky note: tinted card, text top-left, wrapped; default 160 × 120, yellow                |
| `arrow <label> from: X Y, to: X Y`     | Arrow, head at `to:`; label optional; starts at the midpoint, slides clear of shapes       |
| `line <label> from: X Y, to: X Y`      | Free line — an arrow with no head; otherwise identical                                     |
| `text <words> at: X Y`                 | Free text; `at:` is the top-left of its first line                                         |
| `image <ref> at: X Y, size: W H`       | Picture; `<ref>` is a path relative to the diagram (`board.assets/9f3c.webp`), never a URL |
| `ink <colour> <width> <path>`          | One freehand stroke — **canvas-written only**                                              |
| `router <label> at: X Y, size: W H`    | A glyph from a shape set (see _Shape sets_); any glyph keyword leads the same way          |

An `arrow` or `line` end inside a shape or a sticky note attaches to it and is drawn to its border (where shapes overlap, the one latest in the file wins; not when both ends are inside the same one).

The label is optional on shapes, notes, arrows and lines. `at:` is a top-left corner in canvas pixels; every number is an integer and may be negative. `size:` is width then height, each at least 1.

Arrows, lines and shapes take `style: dashed` for a dashed stroke; on a shape it dashes the outline. Solid is the default and is never written; `dashed` is the only value `style:` accepts. Notes take no `style:`.

An `arrow` takes `heads: both` for a head at each end. Arrows and lines take `bend: N` (whole px) to curve: the curve's middle sits `N` px to the right of travel from `from:` to `to:` (negative bends left); `0` is straight and never written. There are no elbow connectors. Shapes take `fill: solid` (filled with their colour) or `fill: outline` (hollow); the pale `tint` is the default and never written. Shapes take `label: top` or `label: middle` to place the label at the top centre or the middle; left off it is automatic — top on a rectangle that encloses another shape, note or image, middle otherwise. A top label is larger and semibold, and fits the space above the shapes inside — it shrinks and ends in `…` rather than running into them. A middle label also moves into the clear space nearest the centre rather than run into a shape overlapping its box.

### Colours

`color:` takes a palette **name**: `ink` (the default, never written — the theme's text colour, near-black on light and near-white on dark), `red`, `green`, `blue`, `teal`, `purple`, `orange`, `yellow`, `cyan`, `gray`. Each takes the palette's own light or dark shade. No hex values. A `note` defaults to `yellow` instead of `ink`, and writes `color:` only when it is not yellow.

A `tag` block gives a colour a **meaning**, and the meaning owns its colour. Each entry is a name and the colour it names. An element names an entry with the block's alias (or its name) as the key, in place of `color:`, and takes the entry's colour — so changing the colour on the entry's line repaints every element that names it. Plain `color:` stays for an element whose colour means nothing yet:

```
whiteboard Launch plan
tag Status as s
  Blocked red
  Done green
rectangle Legal review at: 0 0, size: 160 80, s: Blocked
rectangle Copy at: 200 0, size: 160 80, s: Done
rectangle Ideas at: 400 0, size: 160 80, color: orange
```

Shapes, glyphs, notes, arrows, lines and text all take a meaning. Write the `tag` block before the elements that name it. A value that is not an entry warns and draws in the element's `color:` (or `ink`); an element with both a meaning and `color:` keeps the meaning's colour and warns.

With two or more colours on the board, a legend sits centred above it, below the title, one dot per colour. A colour with an entry shows its name; while no colour is named the legend is drawn faintly, as bare dots. Under two colours there is no legend. `ink` is no colour, and a note in its default yellow does not count. An entry must end with one of the nine colour names, or it is ignored with a warning. Only the first `tag` block is shown.

### Shape sets

A whiteboard draws its five shapes and notes by default. A `shapes` line turns on bundled glyph sets for that file, separated by commas:

```
whiteboard Office network
shapes network
router Edge at: 120 40, size: 48 48
server App at: 300 40, size: 48 48, color: blue
arrow from: 144 64, to: 324 64
```

| Set       | Glyph keywords                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `network` | `router`, `switch`, `firewall`, `server`, `access-point`, `cloud`, `globe`, `lock`, `user`, `users`, `laptop`, `mobile`, `storage` |

A glyph is a line icon, scaled to the shorter side of its box and centred in it, in its `color:` (default `ink`). Its label is drawn beneath the box, one line per written line, never wrapped. It takes `at:`, `size:` and `color:` only — no `fill:` or `label:`. An arrow or line end inside a glyph's box attaches to the box. Database, queue and file are already whiteboard shapes, so no set repeats them.

A glyph used without its set's `shapes` line still draws, with a warning naming the line to add. An unknown set name is a warning and is ignored. The line may sit anywhere in the file; it is written under the title.

For editors: `@diagrammo/dgmo/completion` exports `SHAPE_SETS` (each set's id, label and glyph keywords, for completion) and `shapeSetEdits(source, set, on)`, the text edits that add a set to the `shapes` line or remove it. A new line goes under the title; an existing line is appended to; a line left empty is deleted. The missing-line warning carries `fix: { kind: 'shape-set', set, title }`, which an editor applies with `shapeSetEdits(doc, set, true)`.

### Images

An image whose ref cannot be loaded — a local file that is not there, or a copied fence — draws a plain box at its size labelled _image not uploaded_. It is never an error.

### Directives

| Directive  | Effect                                                 |
| ---------- | ------------------------------------------------------ |
| `no-title` | Keep the title in the source; do not draw it.          |
| `no-notes` | Keep the sticky notes in the source; do not draw them. |

### Sticky notes

`note` drops a sticky note: a tinted card with its text top-left, wrapped to the card. `size:` is optional (default 160 × 120) and `color:` defaults to `yellow`. An empty `note at: X Y` is valid. Notes are an overlay layer — `no-notes` hides every note, and a host can show or hide them whatever the directive says (the `showNotes` render option). A hidden note is not drawn, takes no room in the crop, and no arrow end attaches to it.

### Leniency

A malformed line is a warning and is skipped; the rest of the board renders. Only a first line that is not `whiteboard` is an error; a board with no elements is a blank canvas and is valid.

---

## 24E. Goal

<!-- TYPE:goal -->

<!-- TIPS start -->

**Styling tips:** A progress-toward-a-target reading — one `actual` against one `target`, answering "how close am I?". Reach for it for a KPI tile, a fundraising thermometer, a quarterly quota, or a completion percentage; there is no time axis or series (use `line` for a trend, `countdown` for a live deadline). Format the values with `format currency USD`, `unit L` or `locale de-DE` (§16.1.4). `actual` and `target` are **space-separated `key value`** directives, no colon (`actual 6400` / `target 10000`); the percent is `actual / target` and, with no `format`, values compact (`6.4k`, `1.2M`). Pick the face for the story with a bare flag on its own line: the default progress **bar** for a plain KPI, `thermometer` for fundraising/fill-the-tank framings, `gauge` for a speedometer/quota dial — all three read the same value pair. With no `bands` the fill is **auto traffic-light** by completion (`< 50%` red, `50–80%` orange, `≥ 80%` green) — leave it unless you have reason to override with a trailing color on the title line (`goal Marathon Fund ($) green`) or `no-auto-color` (flat palette color). To name the zones, add a **`bands` block** (`4000 Poor red`, `6000 OK`, `80% Good`) — each edge is where a band starts; the fill takes the color of the band the actual is in, the zones tint the bar's track (thermometer and gauge: a thin ribbon beside it), and the readout reads `64% · OK`. A last line with only a number (`12000`) closes the scale, so a band can run past the target; the target then draws as a tick. For **several measures at once — a bullet chart, a KPI dashboard — add `[Measure]` header rows**, each with its own `actual` / `target` / optional `bands`; top-level `bands` and `target` are the defaults for rows without their own. Add a `note` — inline (`note Still waiting on three crews`) or a block header on its own line with an indented body — to caption the chart (one note for the whole chart); it takes simple markdown (`**bold**`, `*italic*`, `` `code` ``) and `- ` bullets. `fill-solid` for a bolder fill; `no-percent` / `no-value` / `no-title` / `no-notes` to drop labels; `no-ribbon` / `no-ribbon-labels` to drop the ribbon or just its names.

<!-- TIPS end -->

A progress-toward-a-target value: one `actual` measured against one `target`, drawn in one of three static faces, optionally with named `bands`, and optionally with several `[Measure]` rows (a **bullet chart** is a goal with `[Measure]` rows — there is no `bullet` keyword). No time axis, no series — just "how close am I?". The face is a bare-flag mode directive under the title (like treemap's `sunburst`); all three faces consume the same value pair.

### Declaration

```
goal [Title with unit]

[thermometer | gauge]     // omit for the default progress bar
bands                     // optional
  <edge> [Label] [color]  //   edge: number or N% of target
  [<closing edge>]        //   last line, number only: sets the scale end
actual <number>
target <number>
[Measure] [color]         // optional rows — the bullet chart
actual <number>
target <number>
bands                     // optional, per measure
```

### Example

```
goal Doubloons Recovered ($)

thermometer

actual 6400
target 10000
```

### Directives

| Directive                              | Effect                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `thermometer` / `gauge`                | Select the render face (bare flag; omit for the progress bar).                                              |
| `actual <number>`                      | Current value (required; may exceed the target). `now` is an error naming `actual`.                         |
| `target <number>`                      | Goal value (required; must be > 0).                                                                         |
| `bands` + indented lines               | Named zones: `N [Label] [color]`, `N` a number or `80%` of target. See Bands.                               |
| `[Measure] [color]`                    | Start a row (several measures = bullet chart). See Several measures.                                        |
| `no-percent`                           | Hide the `%` label and the band name beside it.                                                             |
| `no-value`                             | Hide the raw `actual / target` label.                                                                       |
| `fill-solid`                           | Full-saturation fill instead of the default 25% tint (`fill-outline` hollows the meter — color on the rim). |
| `no-title`                             | Hide the banner title.                                                                                      |
| `no-notes`                             | Suppress the `note` block even if one is authored.                                                          |
| `no-auto-color`                        | Disable the status color; use the flat palette color (an authored ribbon still draws).                      |
| `no-ribbon`                            | Drop the ribbon and its labels; fill stays status-colored, readout keeps `· OK`.                            |
| `no-ribbon-labels`                     | Keep the ribbon, hide the names on it.                                                                      |
| `shared-scale`                         | Bullet chart only: every row on one scale (warning on a single goal).                                       |
| `note <text>` / `note` + indented body | Free-text caption beside/below the face (§ note block).                                                     |

### Note block

An optional caption. Inline (`note Still waiting on three crews`) or a block header on its own line followed by an **indented body**:

```
goal Grog Barrel Fill (L)
thermometer
actual 34
target 50
note
  **Great job, crew!** Still waiting on tallies from:
  - Seattle — first mate says "soon"
  - Columbus — *almost there!*
```

The body supports inline `**bold**` / `*italic*` / `` `code` ``, `- `/`* ` bullets, and blank-line gaps. It renders in the left column for `thermometer`/`gauge` and under the bar for the default face. `no-notes` hides it even when authored. A chart has one note; a `note` inside a `[Measure]` is a warning.

### Bands

An optional `bands` block names the zones. Each indented line is `N [Label] [color]`; label and color are optional. **An edge is where a band starts** and it runs to the next edge; the last band runs to the end of the scale. Edges must ascend. Below the first edge is a plain track (grey fill, no status). `80%` means 80% of `target`. A last line with only a number closes the last band and sets the scale end (needs at least two lines), so a band can run past the target. Colors not given follow a traffic light by position, worst first (1 band green; 2 red, green; 3 red, yellow, green; 4 red, orange, yellow, green; 5 or more interpolated, last blue).

```dgmo
goal Doubloons Plundered ($)

bands
  4000 Poor red
  6000 OK yellow
  7000 Good green

actual 6400
target 10000
```

The fill takes the color of the band the actual is in. On the bar the zones tint the track itself and the fill covers what has been reached; each band wholly ahead of the actual is named inside, when it fits. On the thermometer and gauge a 5px ribbon maps the zones left of the tube or outside the arc, with labels. The readout reads `64% · OK` (the gauge shows the band name under the hub). The scale runs to `max(target, closing edge, actual)`; when it runs past the target, the target draws as a dark tick.

```dgmo
goal Treasure Haul (chests)

bands
  40 Lean
  80 Good
  100 Target met blue
  140

actual 112
target 100
```

### Several measures (bullet chart)

A `[Measure]` header starts a row, and any header switches the chart to multi-measure mode. Each section holds `actual`, `target` and `bands`; a top-level `bands` and `target` apply to rows without their own. On the bar face each row shows the name, the bar with fill and banded track, `/ <target>`, and the readout `84% · OK`; each row names the bands still ahead of its actual. Each row has its own scale unless `shared-scale` is set. `thermometer` and `gauge` put the measures side by side, wrapping after 4. A color word after the header's `]` (`[New customers] green`) sets that row's fill; a color inside the brackets is part of the name. Rows draw in source order. Errors: a measure with no `actual`, no `target` (and no top-level `target`), or a duplicate name.

```dgmo
goal Q3 targets

bands
  0% Poor
  60% OK
  90% Good

[Revenue ($k)]
actual 760
target 900

[NPS]
actual 41
target 45
bands
  0 Poor
  30 OK
  40 Good

[New customers] green
actual 1450
target 1300
```

### Values & color

Values accept digit grouping, `1,000` or `1_000`, and a sign, `+3` or `−3` (§16 Rule A); `format`, `unit` and `locale` set how they print (§16.1.4). `actual 12%` and `actual 1.5k` are errors: write `actual 12` with `format percent`, or `actual 1500`. Color precedence: (1) an explicit trailing color token on the title line (`goal Marathon Fund ($) green`, §1.5), or on a `[Measure]` header, always wins for the fill; (2) otherwise the color of the band the `actual` is in — the authored `bands`, or with none the hidden default `< 50%` red, `50–80%` orange, `≥ 80%` green (no ribbon), which needs a `target`; (3) `no-auto-color` disables the status color and falls back to the palette series color. The fill is a 25% tint of the resolved color; `fill-solid` opts into full saturation; `fill-outline` hollows the meter (color on the rim, advancement reads from the outlined extent).

### Semantics

Percent is `actual / target`. Without bands, over-target clamps the fill at 100% while the `%` label shows the true value (e.g. `120%`); the gauge needle pins at max. A negative `actual` clamps the fill to 0% but keeps the label truthful. A missing or ≤ 0 `target` emits an error-severity diagnostic and the chart falls back to a 0% shell; a missing `actual` is treated as 0 with a warning.

---

## 24E. Countdown

<!-- TYPE:countdown -->

<!-- TIPS start -->

**Styling tips:** The only dynamic chart — it ticks every second and is accurate on every load, so use it for a live "N days until X" widget, not a static report. Keep the title to the event (`Trip to Japan`); the target date renders as a caption automatically. `target` is a space-separated `key value` directive (no colon): a bare date (`2026-08-21`) counts to the viewer's local midnight, a datetime or offset is honored. Default `units days` reads best for weeks/months out; use `units full` for a launch-day `Nd HH:MM:SS` clock. Set `expired` to the celebration text (`🚀 Shipped!`); after the target passes every live surface shows it and the tick stops. On images (PNG export, `.svg` via `<img>`, GitHub camo) it can't tick and shows the whole-day count baked at export time — the correct fallback.

<!-- TIPS end -->

The only _dynamic_ dgmo chart: a single "N days until X" recomputed against the viewer's clock on every load and ticking every second on any live surface. Distinct from `goal` (static) — a countdown has no `actual`/`target` pair, just one future instant: either an absolute `target`, or the next occurrence of a recurring block anchored by `since`. The renderer bakes a whole-day fallback number (the no-JS floor); a tiny page-level ticker overwrites it live and, in `units full`, upgrades it to `Nd HH:MM:SS`.

### Declaration

```
countdown [Title]

// one-shot — an absolute instant
target <ISO date | datetime | now>

// recurring — one date, and it lives on `since`
since <date | datetime>   // the anchor instant (required for a recurring block)
every <cadence>           // cadence only; omit the line and yearly is assumed
since-label <template>    // opt-in ordinal eyebrow: `Nth` → "7th", `N` → "7"
on-day <text>             // shown on the occurrence day itself

units <days | full>       // default days
expired <text>            // default "Now!" (one-shot only)
```

A block carries **either** `target` **or** `since`/`every`, never both.

### Example

```
countdown Trip to Japan

target 2026-08-21
```

Recurring — `since` carries the whole date (here a time too), `every` only the cadence:

```
countdown Team Retro

since 2026-01-05T18:00
every 2 weeks
```

### Directives

| Directive            | Effect                                                                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `target <iso>`       | The future instant of a **one-shot** block. `2026-08-21`, `2026-08-21T18:00`, or with a tz offset. The literal `now` resolves at render (→ immediately expired; for testing).                                                                |
| `since <date>`       | The anchor instant of a **recurring** block, and the only date in it — month, day, weekday and time are all read from here (`since 2026-01-05T18:00` recurs at 18:00; a bare date is all-day). Liberal date grammar (§2B).                   |
| `every <cadence>`    | How often it comes round, and nothing else: `year`, `month`, `month by weekday`, `month by last weekday`, `week`, `day`, or `N days\|weeks\|months`. Omit the line entirely and **yearly** is assumed.                                       |
| `since-label <tmpl>` | Opt-in eyebrow numbering the occurrence — `Nth` → `7th`, `N` → `7` (`since-label Nth Anniversary`, `since-label Year N`). With no `since-label` there is no eyebrow.                                                                         |
| `on-day <text>`      | Shown on the occurrence day itself (`on-day 🎂 Today!`).                                                                                                                                                                                     |
| `tz <IANA>`          | Pin authored times to a zone (`America/New_York`, `Asia/Kolkata`, `UTC`) so the count is the **same for every viewer** and doesn't drift when the host moves zones. Default viewer-local. Footer then shows the in-zone time + a `UTC±` tag. |
| `units <days\|full>` | `days` (default) shows whole days (ceil); `full` ticks `Nd HH:MM:SS` on live surfaces.                                                                                                                                                       |
| `no-visual`          | Bare flag: drop the default-on calendar band, leaving the header only (title, resolution line, hero).                                                                                                                                        |
| `compact`            | Bare flag: one-row shape for notes and embeds — title, count and a mini calendar. With `no-visual`, the title, resolution line and hero alone.                                                                                               |
| `expired <text>`     | Shown once the target passes; the tick stops. Default `"Now!"`. One-shot blocks only — a recurring block rolls forward to its next occurrence instead.                                                                                       |

### Values & color

A bare `YYYY-MM-DD` counts to **midnight** and a datetime with no offset to that wall-clock time — both in the `tz` zone if one is set (`tz America/New_York`), otherwise **viewer-local**; an explicit ISO offset is always an absolute instant. Pin a `tz` when a shared page must show everyone the same countdown (a launch, a livestream); leave it off for a personal "my local deadline" widget. The trailing-token color rule (§1.5) applies to the title line (`countdown Trip to Japan blue`) and tints the figure.

### Semantics

A recurring block always counts to the **next** occurrence: the anchor's calendar fields are stepped forward by the cadence until the result is in the future, and it rolls again as each occurrence passes. `month` keeps the anchor's day-of-month, `month by weekday` its nth weekday (a 2nd Sunday stays a 2nd Sunday), `month by last weekday` the last one of each month. The **ordinal** — what `since-label` prints — is the number of complete cadence units elapsed since the anchor, so the anchor occurrence itself is the 0th (birthday semantics), and it reads for every cadence, not just yearly. Days mode uses `ceil` — a target later _today_ reads "1 day", not "0". Full mode floors the days and shows `HH:MM:SS` for the remainder. Once the target passes, the `expired` text replaces the number and that node stops ticking (no negative counts). Live surfaces recompute from the absolute target on every load/route-change/note-open, so there is **no persisted state** and no drift; image surfaces (PNG, `.svg`-as-image, GitHub camo) show the whole-day count baked at export time.

---

## 24Eb. Clock

<!-- TYPE:clock -->

<!-- TIPS start -->

**Styling tips:** A live world clock — one panel per person or place, each showing the CURRENT time in its zone and ticking every second, accurate the instant the page loads. Reach for it to answer "what time is it for the crew right now": a distributed team's local times, a single collaborator's clock, or the overlap window for scheduling a call. The first line declares the type and a title (`Crew standups`). Each entry is one line, `<anchor> [as <label>]`, where the **anchor** names the zone in one of three forms (first match wins): (1) a **city name** resolved through a built-in gazetteer — just write it the way you'd say it (`London`, `New York`, `Los Angeles`, `Tokyo`, and aliases like `NYC`/`LA`/`Bombay`) — this is the easiest and preferred form; (2) an explicit **IANA id** containing a `/` (`Europe/London`, `America/New_York`) for anything ambiguous or obscure; (3) a raw **UTC offset** (`UTC`, `UTC+5:30`, `UTC-7`, `GMT+2`) — a FIXED offset that does not track daylight saving, so it renders with a small "no DST" marker and no sunrise line (use it for `UTC` itself or regions that don't shift, e.g. India `UTC+5:30`). You name the zone ONCE — do NOT write a place and an IANA zone as two tokens. Use `as <label>` to name the person or role (`New York as Dani (NY)`); the label becomes the caption and defaults to the resolved city. The single-clock case is common and encouraged — one title, one entry (`clock Dani` / `New York`). An ambiguous city (e.g. `San Jose`) errors listing the candidate zones; an unknown place is skipped with a did-you-mean. Global directives are flat, no colon: `analog` for analog dials (digital is the default face), `time-24` for a 24-hour readout (12h am/pm is the default), and optional context bands `hours 9-17` + `workweek mon-fri` (the window accepts `HH:MM` and am/pm, e.g. `hours 8:30-17:15`) to shade each zone's working window so out-of-hours people read at a glance. `no-sun` hides the sunrise/sundown indicator (on by default). Add `hours`/`workweek` only when the point is scheduling overlap; drop them for a plain "current time" widget. Zones are **colorized by default** (`color-by`, default `place` — a distinct palette accent per place); reach for a semantic mode when color should _mean_ something: `color-by time` or `color-by daylight` make an at-a-glance world board read as day-vs-night (order the zones west→east so the daylight sweeps across), and `color-by work` turns a standup/team board green/amber/grey by availability — it needs `hours` set. A hand-set per-zone color (`London as UK team purple`) is a **defined** shade that always wins over the dimension, so you can pin one zone and let the rest follow. `color-by none` goes neutral. On image surfaces (PNG, `.svg` via `<img>`, GitHub camo) it can't tick and bakes the time at export — the correct graceful fallback.

<!-- TIPS end -->

The second _dynamic_ dgmo chart (with `countdown`): a live board of world clocks recomputed against the viewer's clock every second. Flat syntax — the first line is `clock <Title>`; every other non-blank line is either a board-level directive (its first token is an option keyword) or a place row. Order-independent; no colons anywhere.

### Declaration

```
clock [Title]

analog                      // analog dials; digital is the default face
hours <start>-<end>         // optional working window (24h, HH:MM or am/pm)
workweek <mon-fri | mon,wed,fri> // optional working days (default mon-fri)
no-sun                      // hide the sundown/sunrise line (on by default)
time-24                     // 24-hour readout (12h am/pm is the default)
no-title                    // suppress the board title
direction-lr                // lay the panels out in a row (columns); direction-tb restates the default rows
color-by <place|work|daylight|time|none> // zone coloring; default place

<anchor> [as <label…>] [color]
```

### Example

```
clock Crew standups
hours 9-17
workweek mon-fri

London        as UK team
New York      as Dani (NY)
Los Angeles   as West coast
```

A UTC-offset board (offsets are fixed — no DST, no sun line):

```
clock Bridge watch
time-24

London        as UK team
UTC+5:30      as Bangalore ops
UTC           as Servers
```

### Directives

| Directive | Effect |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `analog` | Analog dials for the WHOLE board. Digital is the default face. |
| `hours <start>-<end>` | Working window (e.g. `9-17`, `8:30-17:15`, or am/pm); drives the status chip, evaluated in each row's own zone. |
| `workweek <range\|list>` | Working days: `mon-fri` or `mon,wed,fri`. Default Mon–Fri. No effect without `hours`. |
| `no-sun` | Hide the sundown/sunrise line (on by default when the zone's city coordinates are known). |
| `time-24` | 24-hour readout (12-hour am/pm is the default). |
| `no-title` | Suppress the board title. |
| `direction-lr` | Lay the panels out in a row (columns) instead of stacked; `direction-tb` restates the default rows.
| `color-by <place\|work\|daylight\|time\|none>` | Which dimension colors the zones. Default `place`; `color-by none` goes neutral. `place` = identity accent per place; `work` = green/amber/grey by the `hours` window; `daylight` = warm sun-up / cool sun-down; `time` = local-hour dawn→night ramp (order zones west→east). A hand-set (**defined**) per-zone trailing color always wins over the dimension. |

### Entry grammar

Each place row is `<anchor> [as <label…>] [color]`. The **anchor** names the zone exactly once and is resolved in this order:

1. **UTC/GMT offset** — `UTC`, `UTC+1`, `UTC-7`, `UTC+5:30`, `GMT+2`. A **fixed** offset with no DST (bare `UTC`/`GMT` = +00:00); renders a "no DST" marker and no sun line.
2. **IANA id** — the token containing `/` (`Europe/London`, `America/New_York`). DST-correct.
3. **City name** — via the bundled gazetteer (`London`, `NYC`, `Bombay`, `Los Angeles`). Resolves to the canonical IANA zone and displays the canonical city. An ambiguous name (`San Jose`) errors and lists the candidates; an unknown name is skipped with a warning and a did-you-mean.

`as <label>` sets the display alias (default = the resolved city, or the offset label for a fixed row). A trailing palette color token pins the row's shade (`London as UK team purple`, or `London purple`).

### Semantics

Each row's time comes from `Intl.DateTimeFormat` with that row's zone, so DST is always correct. The renderer bakes the time, hands, offset, status, and sundown line at render (the no-JS floor); a tiny page-level ticker recomputes them from the baked zone/coords every second — no persisted state, no drift. Image surfaces (PNG, `.svg`-as-image, GitHub camo) show the time baked at export.

---

## 24F. Bracket

<!-- TYPE:bracket -->

<!-- TIPS start -->

**Styling tips:** A single-elimination tournament bracket: winners auto-advance rightward toward a championship. Reach for it for playoff trees, knockout draws, and seeded fields. Two ways to author: seed the field for a **day-0 skeleton** (`seed 1 Team A`, `seed 2 Team B` …) and let matches fill in, or list results casually as `A beats B` / `A vs B` lines and let winners flow forward. Name the columns with `rounds` (comma-separated, e.g. `rounds Quarterfinals, Semifinals, Final`) or an indented `rounds` block with per-round colors. The two sides mirror inward to the final. Color a competitor's box outline with a `tag` group; `accent` overrides the winner highlight (default blue). `single-elim` is the default; opt-outs are `no-round` (hide column labels) and `no-legend`.

<!-- TIPS end -->

A single-elimination tournament bracket. Winners auto-advance up a tree that builds itself from the results — a one-sided ladder for a simple pool, or two `[Side]` columns that mirror inward and meet at a championship (MLB / NBA / NCAA-style). A side-less field of 16 or more entrants splits at its final the same way, so a 64-team draw reads wider than tall. The center column takes the round name after the last per-side round, else `Final`. Any `seed` line switches on **seeded mode** (day-0 skeleton); otherwise the bracket is **casual** (structure inferred from `beats` / `vs` lines).

### Declaration

```
bracket [Title]
rounds [Col1, Col2, ...]         // optional column names, entry round → inner

[Side] [color]                   // optional — two sides mirror to a center final
  seed N [Competitor]            // seeded mode: declare the field (day-0 skeleton)
  [Winner] beats [Loser] [score] // decided match — WINNER on the left, score cosmetic
  [A] vs [B]                     // pending match — no winner yet
```

### Example

```
bracket Grog Cup

Black Pearl beats Sea Serpent 5-3
Salty Dog beats Kraken 4-2
Black Pearl beats Salty Dog 6-5
```

### Directives

| Directive                                 | Effect                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `rounds A, B, C`                          | Name the columns entry-round → inner (or an indented block with per-round `Name color`); absent → generic `Round N` / `Final`.             |
| `seed N [Name] [k: v]`                    | Declare a seeded entrant → seeded mode + day-0 skeleton (top seeds get byes); trailing `k: v` tags the team.                               |
| `tag Group [as g]`                        | Tag group (block/kanban idiom) — a competitor's tag value colors its box outline; a legend renders.                                        |
| `[Side] [color]`                          | A bracket column (kanban idiom); two sides mirror to a center championship.                                                                |
| `[Winner] beats [Loser] [score] [@ Home]` | A decided match — the left name advances; score is cosmetic; `@ Home` marks the host. Indent prose under it for commentary.                |
| `[A] vs [B]`                              | A pending, undecided match (both boxes drawn, no winner emphasis).                                                                         |
| trailing color on the title line          | Winner accent color override (default blue), e.g. `bracket Champions Cup red` (§1.5 title-line accent slot). Tags/sides still win per-box. |
| `no-round`                                | Suppress the round/column labels.                                                                                                          |
| `active-tag <Group>` / `active-tag none`  | Colour the outlines by another tag group (the first declared is active); `none` turns tag colouring off.                                   |
| `no-legend`                               | Hide the tag legend (outlines still colored).                                                                                              |
| `single-elim` / `double-elim` / `seeded`  | Format flags. `double-elim` reserved — not yet supported; `seeded` forces seeded mode.                                                     |

### Semantics

The winner is always the left operand of `beats`, regardless of the score; a score that shows the winner lower emits a warning but keeps the declared winner. Reusing a name advances that competitor (same string = same entrant); a competitor whose first appearance is a later round simply never played round 1 (a bye). In seeded mode the field builds the standard single-elim skeleton (recursive 1-vs-N seeding: `3v6` / `4v5` for a six-team side, top seeds bye), every slot renders on day 0, and `beats` lines overwrite the `TBD` slots as games are played. Duplicate competitor names error (names are identifiers); `double-elim` parses but emits a "not yet supported" diagnostic.

---

## 24A. RACI Matrices (RACI / RASCI / DACI)

<!-- TYPE:raci -->

<!-- TIPS start -->

**Styling tips:** Put each task at indent-0 with its `Role: A/R/C/I` cells indented one level under it — never nest tasks inside the `roles` block (it swallows them). Give every task exactly one Accountable (ideally one Responsible) and keep roles small (≤~6) so the matrix stays scannable.

<!-- TIPS end -->

A tasks × roles responsibility matrix with author-time linting. **One chart type — `raci` — covers all three variants.** The variant is **inferred from the markers used**: any `D` marker → DACI, any `S` marker → RASCI, otherwise RACI. There is no directive to lock a variant; just use the markers you want. Using both `D` and `S` in one chart is an error (`E_RACI_MIXED_VARIANTS`).

| Variant | Marker alphabet | Inferred when | Constraint                                   |
| ------- | --------------- | ------------- | -------------------------------------------- |
| RACI    | `R A C I`       | no `D` or `S` | Exactly one Accountable per task             |
| RASCI   | `R A S C I`     | any `S`       | Exactly one Accountable per task             |
| DACI    | `D A C I`       | any `D`       | Exactly one Driver and one Approver per task |

### Declaration

```
raci [Title]
[directives]
[Phase Label] [color]                         // optional bracketed phase header (trailing-token color)
  Task name
    Optional description line                  // multi-line, before the first role
    Role: <markers>                            // space-delimited markers from the alphabet
```

Three-level indentation: phase → task → role assignment / description. Phase headers are optional. Combined-marker cells are written space-delimited (e.g. `Cap: A R`).

### Example — RACI with phases

```
raci Voyage Operations
roles
  Cap  red
  QM   orange
  Bos  yellow
  Nav  blue
  Crew gray

[Departure] teal
  Plot the course
    Heading, currents, weather window
    Cap: A
    Nav: R
    QM: C
  Provision the hold
    QM: A R
    Crew: I

[At Sea] purple
  Stand the watch
    Bos: A
    Crew: R
```

### Example — DACI (variant inferred from `D`)

```
raci Choose the next port
roles Cap, Nav, QM, Bos

Pick destination
  Cap: D
  Nav: A
  QM: C
  Bos: I
```

> Without a `[Phase]` header, put each task at **indent-0** and its role cells one level in (as above). Only nest tasks under a phase when a `[Phase]` header is present — otherwise the indented `roles` block greedily swallows the following lines.

### Directives

| Directive    | Effect                                                                                                                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roles`      | Declare column order. Inline (`roles Cap, QM, Bos`) is name-only; the indented block form supports per-role color via the trailing-token form (`Cap red`). When present, unknown roles in tasks emit `W_RACI_UNKNOWN_ROLE`. |
| `active-tag` | Universal option; `palette` is the universal line (§1.10).                                                                                                                                                                  |

### Phase metadata

Phase headers accept a trailing-token color for per-phase styling:

```
[Departure] teal
[At Sea] purple
```

The phase's name draws in that colour, on no tint. Phases without a color take an automatic accent.

A bare `collapsed` flag on the phase line (`[Departure] collapsed`, `[Departure] teal collapsed`) starts the phase folded: its task rows hide and the band keeps its summary chips and the collapse bar, with one dot per hidden task after the name (past eight, one dot and the number).

### Display vs source ordering

Markers in cells are always **rendered in canonical alphabet order** (`R A C I`, `R A S C I`, `D A C I`) regardless of source order. Source casing and order are preserved in the file; mutations operate on source order to keep round-trips byte-stable except for the cell that changed.

---

## 25. Map Diagrams

<!-- TYPE:qr -->

**Beta — expect rough edges and syntax changes.**

<!-- TIPS start -->

**Styling tips:** A code someone will scan with a phone: a link, a Wi-Fi network, a contact, an event, a place. Pick the kind and fill its fields; dgmo builds the code's contents. Use `payload` only for contents no kind covers. Write the subtitle and footnote in your own words — dgmo never builds them from the fields. A shorter text makes a smaller, easier code. For a set paper size give the ratio: `aspect 85:55` is a business card.

<!-- TIPS end -->

A card: the title, an optional subtitle, the QR code, the printed details, an optional footnote. One code per file.

### Declaration

```
qr [Title]
subtitle <text>            // optional
<kind>                     // one of: link, wifi, contact, event, place, payload
  <field>: <value>         // the kind's fields, indented
footnote <text>            // optional
```

### Example

```
qr Guest Wi-Fi
subtitle Make yourself at home
wifi
  network: Lighthouse Guest
  password: kraken;tide42
footnote Point your phone camera at the code
direction-lr
```

### Kinds

The line after the title names the kind. The fields go indented under it, each `field: value`.

| Kind      | Form                                         | Fields                                                                                               |
| --------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `link`    | `link <url>` on one line                     | none — `tel:`, `mailto:` and `sms:<number>` work too                                                 |
| `wifi`    | fields                                       | `network:` (required), `password:`, `security: wpa \| none` (default `wpa`), `hidden: yes`           |
| `contact` | fields                                       | `name:` (default: the title), `role:`, `org:`, `mobile:`, `phone:`, `email:`, `website:`, `address:` |
| `event`   | fields                                       | `when:` (required), `where:`, `description:`, `every:`, `until:`, `count:`, `tz:`                    |
| `place`   | fields                                       | `at: <lat>, <lng>`, or `address:` with `maps google` or `maps apple`                                 |
| `payload` | `payload <text>`, or the text indented below | none — encoded exactly as written                                                                    |

- The title names the event, and the contact when there is no `name:`.
- `when:` takes a date or a datetime, then optionally `-> <end>`: `2027-04-17 14:00 -> 17:00`. A date with no time is an all-day event.
- `every:` repeats the event: `day`, `week`, `month`, `month by weekday`, `month by last weekday`, `year`, `N days|weeks|months`. End it with `until: <date>` or `count: <n>`, never both.
- `tz: Europe/London` pins the times to that zone. Without it they are the reader's local times.

```
qr Thursday swim class
event
  when: 2027-01-14 18:30 -> 19:30
  where: Harbour Pool
  every: week
  until: 2027-03-25
```

### Options

| Directive                                   | Effect                                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `direction-lr`                              | Code on the left, details on the right. Stacked (`direction-tb`) is the default.                   |
| `fill-tint` / `fill-solid` / `fill-outline` | The title band: a tint of the primary colour (default), the solid colour, or no fill and a frame.  |
| `no-details`                                | Leave off the printed details. Wi-Fi prints its password in plain text; this hides it on the card. |
| `no-title`                                  | Leave off the title band. The title still goes into an event or a contact.                         |
| `maps google` / `maps apple`                | The map app a place opens. Without one, `at:` opens the phone's own.                               |
| `contact-mecard`                            | A contact as MeCard: a smaller code, without the role or organisation.                             |

- **Printed details** follow the kind: a link prints its address, Wi-Fi its network and password, a contact its numbers, email and website, an event its `where:`. A place and a payload print nothing. Each detail is a small uppercase caption with its value under it. The title, the code, the details and the footnote share one left edge, and a Wi-Fi password is set monospaced.
- The code is always dark squares on light ones. A dark palette draws it on a light plate. An embedded palette whose `text` is too close to its `bg` warns (`W_QR_LOW_CONTRAST`).
- Contents too long for one code (about 2,300 characters) are an error. `$…$` math is not rewritten in a `qr` file.

<!-- TYPE:map -->

<!-- TIPS start -->

**Styling tips:** the zero-config map already looks good — name places and stop. When POIs fall into categories, tag them so each category gets its own color; keep place labels to the place name; leave region colorize and coastlines on unless the user asks to hide them. **For flights and airport routes, use IATA codes, not city names** — `LHR ~> JFK`, `LHR ~> DXB`, `LHR ~> SIN`, `LHR ~> HND` — the bundled airport set (large international hubs + all US commercial airports) resolves them to the right coordinates and labels them with the code. **For cities, use the exact canonical name**: "New York City" (NOT "New York"), "Washington, D.C.", etc. — a name the gazetteer doesn't have **silently drops that point** and the map just reframes around the rest, so it looks fine but is wrong. When unsure of the exact token, look it up: `dgmo map-search "<place>"` (or the `lookup_map_location` MCP tool) returns the city name or airport code to paste; fall back to coordinates (`poi Name as 40.71,-74.0`) for anything not found. **For routes/flows from a hub** (an airport's daily flights, a distribution center's shipments), write ONE edge per line and repeat the origin — never indented edges (those error). Use **arcs** (`~>`) for flights and long-haul links so the spokes separate; the connector label carries the relationship (`~daily~>`, `~2x daily~>`). Endpoints auto-create POIs, so don't add separate `poi` lines for places already in an edge. Reach for a `route` block only when the trip is an **ordered voyage** that continues stop→stop (a cruise itinerary), not a set of independent routes from one origin.

<!-- TIPS end -->

Geographic concept maps: highlight/shade political subdivisions, drop points of interest (POIs), and connect them with routes or edges. For "share a concept" business maps, not cartography. Renders at a fixed, auto-fit position — no pan/zoom. Basemap and viewport are **inferred from the content you reference** — most maps need no directives. v1 boundaries: world countries + US states.

**The zero-config map is the good-looking map.** Type `map`, name some places, and you're done — coastlines, mountain relief (on reference maps), region/POI labels, and orientation labels all render by default. There is no projection, scale, or label directive; the only knobs are the bare `no-*` opt-outs.

**How the map type is decided (inference):** the resolver takes the bounding box of everything referenced (valued/tagged regions + POIs + edge endpoints), pads it, and measures its span. Projection is **always inferred — never configured**: `albers-usa` (US conic + AK/HI insets) when the map is US-oriented; at world/multi-continent scale a **data** map (any region/POI carries `value:` or a tag) gets **Equal Earth** (equal-area — honest for thematic comparison) while a **dataless reference** map gets **natural-earth** (the prettier curved compromise); `mercator` for a tight regional or single-continent cluster. The US-state mesh is added whenever you name a US state (or the map is US-oriented).

### Declaration

```
map [Title]
```

Requires the explicit first line `map` — no content inference.

### Region fill — heat (choropleth)

A subdivision name on its own line with a `heat:` fills with a single-hue tint ramp (auto min→max, ~15% floor). Each map element kind carries its own numeric channel key: regions take `heat:` (choropleth shade), POIs `size:` (marker radius), edges `width:` (line thickness):

```
map US Sales
region-heat Sales ($M)

California heat: 92
Texas heat: 78
Florida heat: 51
```

- `region-heat <label> [low] [high]` labels the ramp in the legend; one trailing color sets the high hue over a neutral low (`region-heat Sales ($M) blue` → blue ramp, default red), two set explicit `low high` endpoints (`region-heat Peril green red` → a straight green→red fade, no midpoint hue). Order is literal — polarity is your choice.
- The ramp **auto-fits** from the lowest value to the highest.
- `format` and `unit` (§16.1.4) set how region values, bin ranges and the ramp ends print (`format currency USD` → `$39,500,000`). A map has no number `locale`: `locale` is the name scope below.
- **Diverging scale** — `scale diverging <mid>` colours regions below `mid` blue and above it red, through a neutral at `mid`; the legend bar shows the same three colours. Use it when the values are a change, a gap or a margin, where above and below the midpoint mean opposite things. `mid` defaults to 0, and each side spans its own distance from `mid`. Two `region-heat` colours replace blue and red (`region-heat Net green purple`). A `mid` outside the data widens the range to include it.

```
map Budget Margin by State
region-heat Margin (%)
scale diverging 0

California heat: -4
Texas heat: 0
Florida heat: 8
```

- **Binned scale** — `scale binned <n>` groups regions into `n` classes (2–9), each one flat colour, and the legend shows one swatch per class with its range. Breaks are **quantiles**, so each class holds about the same number of regions, rounded to two significant figures: `under 2 · 2–5 · 5–11 · 11–15 · 15 and up`. Use it when a reader should sort regions into a few groups rather than read exact shades.
- `scale binned <t1> <t2> …` names the breaks yourself (two to eight rising numbers). Use it to compare two maps: the same thresholds give the same classes and colours on both. An open end class (`under t1`, `tN and up`) shows only when a region falls in it.
- A value **on** a break starts the upper class: with a break at 10, a 10 is in `10–20`.
- When tied values leave quantile classes empty (many regions at 0), the empty classes merge and the map warns `W_MAP_BINNED_CLASSES_MERGED` ("only 4 distinct classes from 5 requested").
- Colours spread evenly along the ramp; with one ramp colour the palest end is skipped, so the lowest class still shows against the page. `region-heat` colours set the ramp as usual.
- Any other `scale` form warns `W_MAP_SCALE_INVALID` and the one-way ramp draws.

```
map Unemployment by State
region-heat Unemployment (%)
scale binned 5

California heat: 5.3
Utah heat: 2.8
Texas heat: 4.1
Ohio heat: 4.2
Iowa heat: 3.0
```

- A subdivision with no `heat:`/tag renders as the neutral base.

### Region fill — categorical (tags)

Uses the universal tag model (§1.3): declare a `tag` group and apply its alias as a key. The first declared group colors regions by default; `active-tag` only selects a different dimension (another group, or the value ramp).

```
map Global Presence

tag Market as m
  HQ blue
  Region teal
  Prospect orange

United States m: HQ
Germany m: Region
Japan m: Region
```

`heat:` + a tag on the same region (bivariate): both are kept as **two selectable colouring dimensions**. The top legend shows the heat ramp and each tag group as mutually-exclusive, collapsible groups; the active one fills the map. Default is the heat ramp (whenever any `heat:` exists). `active-tag <GroupName>` colours by that tag; `active-tag <HeatLabel>` (the `region-heat` label, or `Heat`) re-selects the ramp. In the app, clicking a legend group flips the active dimension (live preview only — no source edit); hovering a tag entry highlights the regions with that value, and scrubbing across the heat gradient highlights the regions whose value is near the cursor (non-matching regions dim). No warning.

A **trailing color** on a region line (§1.5) is the lightweight highlight: `Texas red` (or `Texas red heat: 90`, color before metadata) paints a flat fill with no tag group, ignoring the active dimension and adding no legend entry. It wins over the ramp and any tag on that region.

### Points of interest (`poi`)

```
poi <name | <lat> <lon>> [as <alias>] [<key>: <value>, …]
```

```
poi Austin                          // label defaults to "Austin"
poi Austin label: West HQ           // anchored at Austin; shows "West HQ"
poi 39.74 -104.99 as dcw            // positional coords (lat lon), signed
poi Dallas size: 320                // size: scales the marker radius (a data channel)
poi Chicago m: Office               // categorical color via a tag alias
poi 28.41 -80.62 as cvl label: Port Canaveral, m: Office   // label + tag: comma between
poi Austin red                      // direct marker color (trailing token, §1.5)
```

- **Coordinates are positional** — two leading signed numbers (lat then lon); cities never start with a number.
- **Separate every `key: value` pair with a comma** (§1.4). `label:` runs to the next comma or the end of the line, so `label: Port Canaveral m: Office` labels the marker "Port Canaveral m: Office" and leaves it untagged; write `label: Port Canaveral, m: Office`. The validator warns on the comma-less form.
- `size:` scales marker area (use `poi-size <label>` for the legend key). A trailing color (`poi Austin red`) sets the marker fill directly — winning over a tag color and over the fallback fill. A POI that names no value for ANY declared tag group takes that group's default value (the entry marked `default`, else the first) and is colored as that category — DGMO's universal convention, the same assumption a region makes. That includes a group used solely on connector lines: a `Leg` group of Sail/March/Row paints every untagged harbor `Sail`. **To keep untagged markers reading as untagged, declare that case as the group's first entry** (`NA gray`, `Untagged gray`) or mark another entry `default` — the renderer never invents an untagged category. A marker with nothing left to fall back to paints the palette neutral (`gray`), and orange only where no tag group is declared at all. POI properties: `label`, `size`, `style`, applied tag alias, `as`, `clock`. No `icon` in v1.
- Coord-positioned or relabeled POIs take `as <alias>` for route/edge references; named POIs are referenced by name.

### Local-time cards (`clock`)

Flag a POI with `clock` and it grows a **live local-time card** above the marker — for a team/office map that shows what time it is at each site.

```
map Team offices
hours 9-17                          // per-pin availability window (open/closed dot)
workweek mon-fri
poi San Francisco clock             // zone auto-derived from the place
poi London clock
poi Bengaluru clock
poi 1.29 103.85 as SG clock: Asia/Singapore   // bare-coord pin names its zone
```

- **The place picks the zone — don't type it.** A named city derives its IANA zone from the gazetteer (correct by construction, e.g. Austin → Central). Only a **bare-coordinate** pin needs the valued form `clock: <zone>` — an IANA id (`Asia/Tokyo`) or a fixed offset (`clock: UTC+9`, no DST). The valued form also _overrides_ a city, but a mismatch warns (you almost never want it).
- `hours 9-17` + `workweek mon-fri` (map-level) give a status dot per pin — green open / amber opening soon / hollow closed·weekend — evaluated in **each pin's own zone**.
- Use `label:` for a multi-word office name (`poi Los Angeles clock, label: El Segundo`); the `as` alias is a single word and doesn't render.
- The card ticks every second on live surfaces and bakes a snapshot for PNG/SVG. It shows the weekday only when the pin's day differs from the viewer's.

### Routes & connectors

`route <origin>` — an ordered, auto-numbered voyage; the origin gets a distinct marker, and the header takes **no shape option**. Each indented line is a `<arrow> destination` leg that continues from the previous stop, using the same indented arrow idiom as a sitemap — a leg is an edge (in-arrow label, `width:` thickness, and the **arrow glyph alone sets shape**: `-…->` straight, `~…~>` arc, mixable per leg). The **arrow is required and must be directional** — a bare destination errors, and so does an undirected `--`/`~~` glyph (a voyage always flows forward; use `->`/`~>`). A **tag on a leg colours the LINE** (categorical leg-type colouring — flights vs cruises vs trains), and a leg naming no value for a group other legs use takes that group's default value; `label:`/`as` still name the destination stop. Repeat the origin as a leg's destination to close a loop (no second marker):

```
route Miami
  ~weigh anchor~> Havana width: 40   // arc leg (its own ~> glyph)
  ~> Kingston
  ~> Miami              // destination == origin → closed loop
```

There is no header `style:` — bow a whole voyage by using `~>` on every leg.

Native edges handle any other connection (no `link`/`leg` keyword). A token draws an arrowhead iff it ends in `>`, an arc iff it starts with `~`; drop the `>` for a plain line when an arrow would mislead. The label always sits between the delimiters:

|                     | no label | labeled        |
| ------------------- | -------- | -------------- |
| directed straight   | `A -> B` | `A -ships-> B` |
| directed arc        | `A ~> B` | `A ~trade~> B` |
| undirected straight | `A -- B` | `A -ferry- B`  |
| undirected arc      | `A ~~ B` | `A ~cable~ B`  |

```
A -> B                  // one-off, directed
A -ferry- B width: 12   // undirected line; width = line thickness
A ~cable~ B             // undirected arc with a label
A -> B -> C             // inline chain
JFK ~daily~> LAX        // hub/star: ONE edge per line, repeat the origin
JFK ~daily~> LHR        // (NOT indented — indented legs are only valid
JFK ~2x daily~> SFO     //  inside a `route` block, which is an ordered voyage)
```

Each native edge is ONE full line — `<origin> <connector> <destination>`. A top-level indented `-> dest` with no parent errors as "Malformed edge"; to fan out, either repeat the origin on each line as above OR indent the spokes under a `poi` (a hub — `poi JFK` then indented `~> LAX`, `~> LHR`). An indented child under a `poi` that names a place **must carry an arrow** — a bare name there errors as a malformed hub edge. Endpoints auto-create their POIs, so a connected map needs no separate `poi` lines.

There is no geographic path-finding and no `surface:` — legs are plain straight or arced geometry (use a `~>` glyph to bow one) and may cross land.

**Tagging the line.** A tag value on any connector or route leg colours the **line itself** (the universal tag model applied to edges) — the "trip-leg type" idiom. Edge-only tag groups show in the legend as a line-colour key; hovering a legend entry dims the lines that don't match. To categorise a **stop** instead, tag its own `poi` line. An edge-only tag group never tints regions or suppresses the colorize dress.

```
map Smuggler's Run

tag Leg as l
  Sail blue
  March green

poi 23.13 -82.38 as hav label: Havana
poi 18.02 -76.79 as cove label: Pirate's Cove

hav ~> cove l: Sail     // the LINE turns blue
cove -> hav l: March    // the LINE turns green
```

### Notes (`note`)

Indent a `note` under a `poi`, a region line or an edge to explain it. The note line is the heading; lines indented under it are the markdown body. Never repeat the element's name — the card shows it.

```
poi 26.57 56.25 t: Under-fire, size: 129, label: Strait of Hormuz
  note ~1/5 of world oil
    Iran strikes **~7 ships/week**.
Egypt
  note Suez revenue down by half
Singapore -> Rotterdam
  note The long way round
```

- The card shows the element's name in bold, the heading in the element's colour, and the body below. A trailing colour word on the note line colours the card.
- Each card sits in clear space near its element with a short leader, and never covers a marker, an edge or another card. Notes are placed before labels, and a noted element draws no label of its own.
- A note with no clear spot **steps down** to a numbered disc, and its text goes to a key under the map. The body is never shortened. One note per element; `no-notes` hides them all.

### Labels, legend & chrome

- Title is the declaration line. The chart frame (§1.12) is the chrome: `subtitle` in the title banner, `footnote` under the map (a source or credit is a line of the footnote). There is no `caption`.
- Legend auto-composes below the title: the heat ramp + `region-heat` and each tag group are **selectable colouring groups** (collapse/activate to flip the fill); POI size (`poi-size`) and edge thickness (`flow-width`) are self-evident from scale and carry no legend key in v1. `no-legend` suppresses all of it.
- **Region and POI labels are on by default.** Region labels auto-fit **full → abbrev → hide** (a US-state 2-letter abbreviation is tried when the full name doesn't fit; other regions degrade full → hide); POI labels are collision-managed. Labels render **on the map** (export-safe), escalating inline → leader line → numbered pin in dense clusters; markers never move. A wide map in a narrow column (< ~480px) prefers abbreviations and drops reference relief, as if zoomed out.
- **Cosmetic features are on by default**; the only switches are bare `no-*` opt-outs (no positive opt-in flag): `no-coastline`, `no-relief`, `no-context-labels`, `no-region-labels`, `no-poi-labels`, `no-notes`, `no-legend`, `no-colorize`. A plain look = the four basemap flags together (`no-colorize` is **not** one of the four — it toggles region _fill style_, not a basemap backdrop layer).
- **Colorize (distinct political fills) is the default for any map without region data.** Unless a region carries data (a `heat:` or a tag), every region drawn at the resolved extent is filled a **distinct light pastel** such that no two bordering regions share a hue — the conventional "colour the countries/states so neighbours separate" look, with zero config. It applies to named-region maps, POI/route-only maps, and even a bare `map` (the whole world colours as the backdrop). The fills are **non-semantic** (no legend entry) and **extent-independent** (a region's colour is the same at any width and in an inset). A direct trailing colour (`Texas red`) paints on top as a highlight and does not suppress colorize; adding any `heat:`/tag flips the map to the data dress (colorize auto-suppressed, no error). `no-colorize` forces the plain green-land + blue-water dress — useful when many POIs/routes should pop against a calm map.

### Name resolution

- Admin units use **ISO 3166** (geometry keyed by code, so "United States" / "USA" / "US" resolve alike); cities use **GeoNames** (alias/accent matching, population ranking, did-you-mean).
- **The bundled city list holds:** US cities of 50k+ and every state capital; cities elsewhere of 500k+; and **every national and first-level regional capital (state, province, region, canton seat) in any country, at any size** — so `Innsbruck`, `Salzburg`, `Bern`, `Vaduz` resolve. Nothing under 5,000 people is in it. A small capital never takes an airport code (`MAN` stays Manchester). Search before guessing: `dgmo map-search "<place>"`.
- **A place not in the list → coordinates**, decimal degrees, latitude first, south/west negative, 2–3 decimals: `poi 47.263 11.395 as ibk label: Innsbruck office`. An agent writing a map should supply the coordinates itself from its own knowledge rather than drop the place, and say it did so; the user should check the pin lands where expected.
- `locale <ISO>` scopes bare city resolution to a country (`locale US`) or subdivision (`locale US-GA`) — inferred from content if unset.
- A bare ambiguous, undeclared name → most-populous in scope (info note).
- **Disambiguate once:** trailing ISO code at first declaration — `San Jose CR` (country) or `Portland US-OR` (subdivision). Thereafter reference the bare name. Two same-named cities → `as <alias>` each.
- **Region fills disambiguate the country-vs-state collision** (`Georgia` = country `GE` or US state `US-GA`) by ISO code or name + scope — pick whichever reads best:
  - **Bare ISO code** (terse): `US-GA heat: 5` → the state, `GE heat: 5` → the country. Codes resolve directly and never warn.
  - **Name + scope** (readable): `Georgia US heat: 5` → the state, `Georgia GE heat: 5` → the country.
  - The redundant `Georgia US-GA` still works but isn't needed (a mismatched code like `Georgia US-CA` is rejected). A bare ambiguous `Georgia` follows the inferred US-scope signal and warns with both fixes named.
- **IATA airport codes** resolve to airport coordinates — `poi JFK`, `route JFK -> LAX` — with no new syntax (large international hubs + all US scheduled-commercial airports). Case-insensitive (`jfk`/`JFK`). Airports are the **lowest-precedence** identifier: a token that is both a city and a code resolves to the **city** (`Ufa` → the city, not UFA airport), with a hint naming the airport. Resolution is by **code only** (never by airport name); the POI label is the typed code. An unknown three-letter code errors with an `as <CODE>` coordinates hint.
- **A city name must match the gazetteer's canonical form** — `New York City`, not `New York`; `Washington, D.C.`, not `Washington`. An unrecognized name is dropped (with a did-you-mean note) and the map reframes around the places that _did_ resolve, so the result can look complete but be missing a point. Use the exact name or coordinates.
- **Discover the exact token** with the lookup surface rather than guessing — `dgmo map-search "<place>"` (CLI; `--json` for machine output) or the `lookup_map_location` MCP tool. It substring-searches cities **and** the bundled airports and returns the precise token to paste (e.g. `york` → `New York City`; `heathrow` → `LHR`). There is intentionally **no exhaustive printed list** — the gazetteer holds thousands of cities plus ~1,500 airports; search is the interface.
- Positional coordinates are the escape hatch for anything missing/ambiguous (including forcing an airport over a colliding city: `poi 54.56 55.87 as UFA`).

### Directives & reserved keys

The map's own directive set is **all colon-free**: eight naming intent the renderer can't infer — `region-heat`, `scale`, `poi-size`, `flow-width`, `locale`, `active-tag`, `format`, `unit` — plus the chart frame (§1.12), and seven `no-*` cosmetic opt-outs — `no-legend`, `no-coastline`, `no-relief`, `no-context-labels`, `no-region-labels`, `no-poi-labels`, `no-colorize`. There is **no** `projection`, `caption`, `surface`, `region`, or label-enum directive, and cosmetics have no positive opt-in form. Reserved metadata keys (need colons) are the per-element numeric channels plus `label`, `style`: `heat:` (region choropleth shade), `size:` (POI marker radius), `width:` (edge/leg thickness) — a channel key on the wrong element kind errors; `surface:` is no longer recognized. A bare US state postal code resolves to that state (`poi Portland OR` → Oregon; `CA` = California). Coordinates are positional (no `at:` key). Projection is inferred from extent + whether the map carries data (US → albers-usa; world data → Equal Earth; world reference → natural-earth; regional → mercator) and cannot be overridden.

---

## 25A. Live Links

<!-- TYPE:live-link -->

A live link is the address of a diagram you show on the web. It always draws your latest version. A live-link file is a pointer to it: the file holds no drawing of its own, and whoever opens it sees the publisher's current version. Renders as a reference card until a host resolves it.

**Where the link comes from.** In the Diagrammo app, open the diagram and press Share on the left rail (or ⌘E / Ctrl+E), then press "Show on the web" under Live link and "Copy" beside the link; or right-click the diagram in the file list and choose "Show on the web and copy link". The right-click route copies the link in the same press. A diagram that is shown on the web wears an amber globe; pressing the lit amber globe on the left rail copies the link again.

**Do not author one from scratch.** A pointer needs a diagram id only the publisher can hand out, so it arrives by being saved from a live link. It is not offered in any chart-type picker for that reason.

Two forms. The titled form names the diagram and carries a `url` directive:

```
live-link A Cabin Boy's First Voyage
url https://online.diagrammo.app/d/dgm_01M1JBN56CAVS728HPWDACVNMC
```

The shorthand form is one line, and is what a docs-site fence contains:

```
live-link dgm_01M1JBN56CAVS728HPWDACVNMC
```

In a docs-site or Obsidian fence the bare link on a line of its own does the same job:

```
https://online.diagrammo.app/d/dgm_01M1JBN56CAVS728HPWDACVNMC
```

The id may be the whole live link instead — `live-link ` followed by a paste resolves exactly as the id does:

```
live-link https://online.diagrammo.app/d/dgm_01M1JBN56CAVS728HPWDACVNMC
```

`url` and the shorthand slot each take a full Diagrammo link (`/d/<id>`, `/view/<id>`, or the public source endpoint) or a bare diagram id. A link carrying `?at=` is an error — a live link always shows the current version, and silently serving the latest to a document that asked to be frozen is the one outcome pinning existed to prevent.

The title slot is the only one in the language that can hold a target instead of a name; **whitespace decides**. A title containing a space with no `url` line is an error (a phrase cannot be an id); a single token with no `url` line **is** the id. A `url` line plus a single-token title is an error naming both — two visible targets are never resolved by precedence.

The one directive is `url`. There are no elements, no indentation and no colons.

---

## 25B. SWOT Analysis

<!-- TYPE:swot -->

<!-- TIPS start -->

**Styling tips:** Keep items to a few words, and let the section colours stand: a tag group earns its place only when the items sort into kinds, such as priority or owner. Declare the sections in any order; they always draw S W / O T.

<!-- TIPS end -->

### 25B.1 Declaration

```
swot [Title]
```

A SWOT analysis names four fixed panels: **strengths** and **weaknesses** are internal, **opportunities** and **threats** are external; strengths and opportunities help, weaknesses and threats harm. The panels always draw as a 2×2 in the order S W / O T, whatever order the source uses. At phone width the chart stays 2×2 and scales as a whole.

### 25B.2 Sections and items

```
swot Tortuga Rum Co.
tag Priority as p
  High red
  Low gray
active-tag Priority
x-labels Helpful, Harmful
y-labels Internal, External

strengths
  Oldest still on the island p: Low
  Crew of 40 sworn tasters
    Trained in three ports
weaknesses Soft spots yellow
  One barrel supplier p: High
opportunities
  Navy rum ration contract
threats
  Royal Navy blockade
```

- **Section line**, indent 0: `strengths|weaknesses|opportunities|threats [Label] [color]`. The keyword is case-insensitive. The label defaults to Strengths, Weaknesses, Opportunities, Threats; the colour defaults to green, yellow, blue, red. Sections are keywords, never `[brackets]`.
- **Item line**: indented under a section. Text is literal, so colons and commas stay (`Cost: 20% below rivals, margins thin`) unless the key is a declared tag alias (`p: High`). A colour word ending an item stays in the text (`Margins are in the red`). A leading `- ` is removed.
- **Detail line**: indented one level under an item; drawn smaller and muted. There is one detail level.
- A missing or empty section still draws its panel, with a muted "None listed".
- Long text wraps and the panel grows; nothing is truncated. A row takes its tallest panel's height, and the two columns stay equal.

### 25B.3 Options

| Option                                      | Effect                                                                                                                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tag`, `active-tag`                         | A tag recolours an item's dot, tints its row faintly in the tag colour, and adds the legend. An untagged item keeps its section's colour and no tint, and the header bands always keep the section colour |
| `x-labels A, B`                             | Column headers: a filled band over each column, in small caps. Default `Helpful, Harmful`                                                                                                                 |
| `y-labels A, B`                             | Row headers: a filled rail beside each row, rotated, in small caps. Default `Internal, External`                                                                                                          |
| `no-axes`                                   | Hide the axis labels. Wins over `x-labels` and `y-labels`                                                                                                                                                 |
| `no-tint-items`                             | Don't tint tagged rows; the dot alone carries the tag                                                                                                                                                     |
| `fill-tint` · `fill-solid` · `fill-outline` | The section header bands: a tint of the section colour (default), the solid colour, or no fill and a frame in the colour. Under `fill-outline` a tagged row's tint becomes a frame too                    |
| `no-legend`                                 | Hide the tag legend                                                                                                                                                                                       |
| `palette`                                   | Draw in a built-in palette                                                                                                                                                                                |

The TOWS strategy cross-matrix, scores or weights are not part of this chart.

### 25B.4 Diagnostics

| Code                       | Fires on                                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `E_UNRECOGNIZED_LINE`      | an unknown word at indent 0, including `[Strengths]` and `strength`; the message names the nearest keyword |
| `E_SWOT_DUPLICATE_SECTION` | the same section twice                                                                                     |
| `E_SWOT_ORPHAN_ITEM`       | an item before any section                                                                                 |
| `E_SWOT_TOO_DEEP`          | nesting below the detail level                                                                             |
| `W_SWOT_EMPTY_SECTION`     | a missing or empty section; its panel still draws                                                          |

## 25C. Calendar

<!-- TYPE:calendar -->

<!-- TIPS start -->

**Styling tips:** Write the log as it happens, one dated line per entry, and let a repeated date add up. Set `year` (or `from`) when the dates are `MM-DD`. With one group, write the bare value (`01-02 8`, `01-02 Great`); with several, name each one (`c: 3, m: Great`).

<!-- TIPS end -->

### 25C.1 Declaration

```
calendar [Title]
```

A calendar draws a span of days as tiles. A day can hold **marks** (a number or a tag value, which colour the tile) and **events** (named things on a day or a range). The layout sets how the days are arranged.

### 25C.2 Span and layout

| Line                            | Span                                             |
| ------------------------------- | ------------------------------------------------ |
| `year YYYY`                     | that calendar year; `MM-DD` dates are read in it |
| `from YYYY-MM-DD`               | one year from that day (a fiscal year)           |
| `from YYYY-MM-DD -> YYYY-MM-DD` | exactly that range                               |
| month headers only              | the months named                                 |
| none of these                   | the dates given                                  |

Any §2B date works on these lines: `from Jul 1 2026 -> Jun 30 2027`.

A span is at most 10 years (`CALENDAR_MAX_SPAN_YEARS`); a longer one is clamped and reports `E_CALENDAR_SPAN_TOO_LONG`.

| Line            | Draws                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `layout weeks`  | one column per week, seven weekday rows (the GitHub shape)                                                             |
| `layout months` | one strip per month, the day of the month along it; upright by default, `orientation-horizontal` makes the months rows |
| `layout month`  | a wall calendar, a seven-column grid per month                                                                         |

The default is `month` when any entry is an event, otherwise `weeks`.

### 25C.3 Entries

```
calendar Habits 2027
year 2027
heat Commits as c
  unit commit
tag Mood as m
  Great green
  Ok blue
  Rough red

01-05 c: 3, m: Great
01-07 c: 11
01-07 m: Rough
03-10 Dentist m: Rough
07-04 -> 07-18 Vacation

2027-09
  18 -> 20 Offsite
    Agenda in the **wiki**
```

- **Date:** any day-grain §2B date — `2026-07-04`, `Jul 4`, `7/4`, `07-04`, `July 4, 2026`, `now`. A date with no year needs the span to give one. A bare day number under a `YYYY-MM` header. `date-order dmy` reads `7/4` as Apr 7. A four-digit number right after a month-name date is its year (`Jul 4 2026`), so write a mark of 2000 as `c: 2000`.
- **Range:** `a -> b`. Under a header, `29 -> 10-02` runs into the next month.
- **After the date:** metadata only (`alias: value, …`) is a set of **marks**; text, then optional metadata, is an **event** with that name and those tags.
- **Bare shorthand:** with exactly one group (or none), a bare number or a bare declared tag value is a mark: `01-02 8`, `01-02 Great`. With two or more groups, every mark takes `alias:`. A number on an event line is an error.
- **Notes:** indented lines under an event. Indented `alias: value` lines stay metadata.
- **A date written twice:** number marks add up; a tag mark takes the later line, with a warning. Events on one day stack.

### 25C.4 Groups and the legend

- **Number group:** `heat Name [as a] [low] [high]`, with indented `unit` and `max`. Five shades: zero grey, then quartiles of the days with a value, or four equal bands up to `max`. A number group never colours events.
- **Implied number group:** bare numbers with no `heat` line form one number group, named by the header `unit` (and `max`).
- **Tag group:** `tag Name [as a]` with values (§1.3). It colours marks and events by value. A blank day is "Not logged"; `empty <label>` renames it. The first value is not a default here.
- **Legend:** between the title and the grid, one pill per group, the first declared open. `active-tag <Name>` opens another; `active-tag none` draws no colour. A number pill reads Less … More.
- **Events** colour their tiles with their value in the open group; a second event on a day adds a corner dot. Names and notes show on hover.
- **Summary** (the subtitle line) follows the open pill: `844 commits · busiest day Mar 5`, `212 days logged · most often Great`, or `14 events`. A `subtitle` line replaces it; `no-summary` hides it.

### 25C.5 Options

| Option                                    | Effect                                              |
| ----------------------------------------- | --------------------------------------------------- |
| `year`, `from … [-> …]`                   | The span                                            |
| `layout weeks \| months \| month`         | The arrangement                                     |
| `orientation-horizontal`                  | Months as rows in `layout months`                   |
| `months-per-row N`                        | Months per row in `layout month` (1–6)              |
| `week-start monday`                       | Monday first. Default `sunday`                      |
| `unit <noun>`                             | What a bare number counts, singular (`unit commit`) |
| `format <form>`, `locale <tag>`           | How the number prints (§16.1.4): `1.5K commits`     |
| `max N`                                   | Pin the top shade of the bare numbers at N          |
| `empty <label>`                           | The legend label for blank tag days                 |
| `active-tag <Name \| none>`               | The pill open first                                 |
| `fill-tint \| fill-solid \| fill-outline` | Event bar fill in `layout month`                    |
| `now-marker <value> [caption] [color]`    | Ring that day, with a tab where it fits (§2B.1)     |
| `no-summary`, `no-legend`, `no-notes`     | Hide that part                                      |
| `subtitle`, `footnote`, `palette`         | The chart frame (§1)                                |

A unit that is a word takes an English plural; one with no vowel (`km`, `kg`) stays as written. The number is formatted first, then the unit follows it.

### 25C.6 Diagnostics

| Code                            | Fires on                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| `E_CALENDAR_BAD_ENTRY`          | a line that is not a dated entry, or a note under a mark                              |
| `E_CALENDAR_BAD_DATE`           | a date that does not exist (`2026-02-30`)                                             |
| `E_CALENDAR_SHORT_DATE_NO_YEAR` | a date with no year (`07-04`, `Jul 4`) and no year in the span                        |
| `E_CALENDAR_BAD_VALUE`          | a number-group value that is not a number of zero or more                             |
| `E_CALENDAR_BAD_OPTION`         | `year`, `max`, `week-start`, `unit`, `empty`, `date-order` or `from` with a bad value |
| `E_CALENDAR_BAD_RANGE`          | a `from … -> …` that ends before it starts                                            |
| `E_CALENDAR_SPAN_TOO_LONG`      | a span longer than 10 years (clamped to 10)                                           |
| `E_CALENDAR_END_BEFORE_START`   | an `a -> b` range that ends before it starts                                          |
| `E_CALENDAR_BAD_LAYOUT`         | `layout` with another value                                                           |
| `E_CALENDAR_NO_ENTRIES`         | no entries and no span                                                                |
| `E_CALENDAR_UNKNOWN_TAG`        | a tag value its group does not declare                                                |
| `E_CALENDAR_AMBIGUOUS_NUMBER`   | a bare number when two or more number groups exist                                    |
| `E_CALENDAR_NUMBER_ON_EVENT`    | a number-group value on an event line                                                 |
| `E_CALENDAR_DAY_OUTSIDE_MONTH`  | a day number past its month header's end                                              |
| `W_CALENDAR_OUTSIDE_SPAN`       | a date outside the span; it is left out                                               |
| `W_CALENDAR_DUPLICATE_TAG_DAY`  | a date tagged twice in one group; the later line wins                                 |
| `W_CALENDAR_MONTHS_PER_ROW`     | `months-per-row` outside 1–6; the default is used                                     |
| `W_CALENDAR_NAME_LIKE_TAG`      | an event name one edit from a tag value, under the bare shorthand                     |

## 25D. Ownership Charts

<!-- TYPE:ownership -->

<!-- TIPS start -->

**Styling tips:** Write the group as an indented tree, one entity per line, and the stake first: `100% Acme Inc`. Put the jurisdiction in a tag group so it colours the boxes. Write an outside owner (a fund, a person) at the start of a line, after the group, with `NN% -> Name` under it.

<!-- TIPS end -->

### 25D.1 Declaration

```
ownership [Title]
```

An ownership chart draws a corporate entity structure top down: the parent, its subsidiaries and the owners outside the group, with the stake on every line and the jurisdiction on every box. Lines never cross where the layout can keep them apart.

### 25D.2 Entities and stakes

```
ownership Acme group structure
tag Jurisdiction as j
  UK     blue
  US     red
  NL     orange
  DE     green
  FR     purple
  Cayman teal

Acme Holdings plc  j: UK
  Listed on the LSE
  100% Acme Inc  j: US
    Delaware C-corp
    60% Acme Labs LLC  j: US, type: partnership
      Holds the patents
    10% -> Acme GmbH
  100% Acme BV  j: NL
    EU holding company
    90% Acme GmbH  j: DE
      Sales, DACH
    75% Acme SAS  j: FR
      R&D centre, Lyon

Partner Fund LP  j: Cayman, type: partnership
  Outside investor
  40% -> Acme Labs LLC

J. Moreau  j: FR, type: individual
  Co-founder, Acme SAS
  25% -> Acme SAS
```

- **Entity line**: a name, then optional same-line metadata (`j: UK, type: trust`). Each name is declared once.
- **The group**: the first top-level entity that declares a subsidiary is the top of the group. Every other top-level entity, and what it declares, is **outside the group** (a fund, an individual). It draws outline-only and dashed, and so do its lines.
- **An indented line under an entity** is read in this order:
  1. `NN% Name` declares a subsidiary owned at that stake. Decimals are allowed (`33.3%`).
  2. `NN% -> Name` adds an owner link to an entity declared elsewhere: a cross-holding inside the tree, or an outside owner's stake. The name may come later in the file.
  3. `key: value`, when the key is `type` or a tag group or alias, is metadata.
  4. Any other line is free description (§34.6 simple markdown). Do not use square brackets.
- **The stake** is one number then `%` (`60%`, `33.3%`, `.5%`, `+60%`; a space before `%` is allowed), above 0 and at most 100. A line of any other shape (`1,000% Name`) is a description line.
- **No colour slot**: a colour word ending an entity line stays in its name, and `color:` or a same-line `description:` warns `W_UNKNOWN_METADATA_KEY`. Colour comes from a tag group.
- **`type:`** picks the shape: `corporation` (the default, a rounded rectangle), `partnership` (a triangle), `individual` (an oval) or `trust` (a rectangle with a double outline).
- **Each box** shows the name in bold, then "jurisdiction · type" (the value of the first tag group; a triangle drops the type), then the first description line in italics.
- **Lines**: every line carries its stake in a pill on its last vertical piece, next to the owned entity, with an arrowhead into it. When an entity has several owners, their lines enter left to right in the order of the owners. Each owner has one trunk and one horizontal run; runs that overlap sit at different heights. No line passes through a box.
- **Hover and keyboard**: hover or focus an entity and its chain of owners up to the top stays lit while the rest dims. Its card shows name, jurisdiction, type and the full description, then **effective ownership**: each ultimate owner with its total stake summed across every path (`90% via Acme BV + 10% via Acme Inc = 100%`). An outside owner is marked "outside the group". When the direct stakes come to less than 100%, the card says "N% not shown". Hover a line to see owner, owned entity and stake. Tab moves through the entities in tree order; Enter opens the card.

### 25D.3 Options

| Option                                    | Effect                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `tag`, `active-tag`                       | Colour the boxes by a tag group; jurisdiction is the usual first group. Adds the legend |
| `fill-tint`, `fill-solid`, `fill-outline` | How the boxes are filled (§1.9). Outside entities are always outline-only and dashed    |
| `no-legend`                               | Hide the legend                                                                         |
| `subtitle`, `footnote`                    | The chart frame (§1)                                                                    |
| `palette`                                 | Draw in a built-in palette                                                              |

The title row has the title on the left and, on the right, the legend and under it a key of the shapes the chart uses (shown when an entity is not a corporation).

### 25D.4 Diagnostics

| Code                          | Fires on                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| `E_OWNERSHIP_OVER_100`        | the owners of one entity hold more than 100% between them                                    |
| `E_UNDECLARED_TARGET`         | a `NN% -> Name` naming no entity; the message suggests the nearest name (§1.7)               |
| `W_OWNERSHIP_CYCLE`           | ownership that goes round in a circle; it draws, and effective ownership stops at the circle |
| `W_OWNERSHIP_FORCED_CROSSING` | two lines the structure forces to cross; the message names both links                        |
| `E_OWNERSHIP_BAD_STAKE`       | a stake that is not above 0% and at most 100%                                                |
| `E_OWNERSHIP_MISSING_NAME`    | a stake with no entity name                                                                  |
| `E_DUPLICATE_NAME`            | a name declared twice (§26.2)                                                                |
| `E_OWNERSHIP_DUPLICATE_LINK`  | the same owner and owned entity written twice                                                |
| `E_OWNERSHIP_SELF_LINK`       | an entity pointing a stake at itself                                                         |
| `E_OWNERSHIP_BAD_TYPE`        | a `type:` that is not corporation, partnership, individual or trust                          |
| `E_OWNERSHIP_ORPHAN_LINE`     | a stake or metadata line with no entity above it                                             |
| `E_OWNERSHIP_NO_ENTITIES`     | a chart with no entities                                                                     |

## 25E. Waterfall

<!-- TYPE:waterfall -->

<!-- TIPS start -->

**Styling tips:** Open with a total that has a number, write each change as it happened, and close with a bare `total` so the chart adds it up. Use `direction down` on a cost bridge, where a rise is bad news.

<!-- TIPS end -->

### 25E.1 Declaration

```
waterfall [Title]
```

A waterfall walks from a start to an end. Each step floats from the running total before it to the one after it; a total draws a full bar from zero. Dashed connectors carry the running total from each bar's end to the next bar's start.

### 25E.2 Rows

```
waterfall Revenue bridge, FY24 → FY25 ($k)

FY24 1200 total
New logos +340
Expansion 210
Churn -180
Contraction -65
H1 subtotal total
Price +95
FX -40
FY25 total
```

| Row             | Does                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------- |
| `Label N`       | a step. A bare number is a change; `+` is optional and `-` subtracts                     |
| `Label N total` | a total bar from zero at N. It SETS the running total: the start, or a restated baseline |
| `Label total`   | a total bar at the running total so far: a subtotal or the end (1505 and 1560 above)     |

- **First row**: if it is not a `total`, the walk starts from 0.
- **Digit grouping** (§16 Rule A): `1,000` and `1_000` read as 1000, signed too (`-1,000`, `+1_000`).
- **Reconcile**: a `Label N total` after the first row whose N differs from the running total draws N and warns, naming both numbers (`FY25 is 1500 but the steps add up to 1560`).
- **Colour**: rises green, falls red, totals grey. A colour word before the number wins for that bar (§1.5): `One-off purple +50`.
- **Labels**: steps print their signed change in their colour (`+340`, `−180`, with a true minus sign); totals print their level in bold.
- **Crossing zero**: a bar whose walk passes zero draws through the zero line.

### 25E.3 Options

| Option                                      | Effect                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------- |
| `lower-better`                              | A cost bridge: a rise is red and a fall green                                       |
| `no-connectors`                             | Drop the dashed connectors                                                          |
| `no-value`                                  | Hide the value labels                                                               |
| `fill-tint` · `fill-solid` · `fill-outline` | The bars: a 25% tint (default), the solid colour, or no fill and a coloured outline |
| `orientation-horizontal`                    | Steps down the left, values across, as on `bar`                                     |
| `format`, `unit`, `locale`                  | The number format of the values and the axis (§16)                                  |
| `subtitle`, `footnote`                      | The chart frame (§1)                                                                |
| `palette`                                   | Draw in a built-in palette                                                          |

Not in this version: stacked steps (one step split into parts) and a percent axis.

### 25E.4 Diagnostics

| Code                       | Fires on                                              |
| -------------------------- | ----------------------------------------------------- |
| `E_UNRECOGNIZED_LINE`      | a row with no number that is not a `total`            |
| `E_WATERFALL_NO_ROWS`      | a chart with no rows                                  |
| `W_WATERFALL_SIGNED_TOTAL` | a `total` row whose number carries a sign             |
| `W_WATERFALL_RECONCILE`    | a `Label N total` that differs from the running total |

## 25F. Dot

<!-- TYPE:dot -->

<!-- TIPS start -->

**Styling tips:** Use a dot plot where a bar would waste ink on its length, and a dumbbell for a before and after across many rows. Add `sort gap` and `gap` when the change is the story.

<!-- TIPS end -->

### 25F.1 Declaration

```
dot [Title]
```

Each row is a category, its name on the left and its values as dots across one scale. One value per row draws a dot plot. Two draw a dumbbell, a connector joining the row's two dots. Three or more draw a strip of dots on one line, the connector spanning the lowest to the highest. Rows only: there is no vertical form.

### 25F.2 Rows and series

```
dot Engagement score by department
series 2020, 2025
sort gap
gap

Engineering 71 78
Sales 64 61
Support 58 72
```

A single value per row needs no `series` line:

```
dot Median salary by role ($k)
Staff engineer 212
Data scientist 168
Designer 141
```

- **Rows**: `Label v1 [v2 …]`, one value per `series` name, in `series` order. A row with another count warns and is not drawn. Under a `series` line the values are read from the end of the row, so a name that ends in a number keeps it (`Windows 11 45 50` under two series). With no `series` line a second number warns.
- **Digit grouping** (§16 Rule A): `1,000` and `1_000` read as 1000 in any value position.
- **`series`**: names the columns, on one line (`series 2020, 2025`) or as an indented block, as on `line` (§16.1). A colour word after a name sets that series' colour (`series 2020 gray, 2025 blue`).
- **Labels**: each series name sits above its dot in the first row, in the series colour. There is no legend.
- **Dots** are drawn in the series colours over the connector, each with a thin ring in the background colour.
- **Axis**: fitted to the data with round ends, so it need not start at zero. `x-axis 0..100` sets the range and `x-axis log` the scale (§16.1.2).

### 25F.3 Options

| Option                          | Effect                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `sort gap`                      | Rows by last − first, largest first (two or more series)                            |
| `sort <series>`                 | Rows by that series' value, largest first                                           |
| `sort name`                     | Rows A–Z by name. Default: as written                                               |
| `gap`                           | Print last − first at each row's right end, signed (`+7`, `−3`). Two or more series |
| `connector change`              | Each connector green for a rise and red for a fall. Default: grey                   |
| `connector change lower-better` | The same, flipped, for when a fall is good                                          |
| `x-axis [min..max] [log]`       | The value range and scale                                                           |
| `format`, `unit`, `locale`      | The number format of the axis and the gaps (§16.1.4)                                |
| `subtitle`, `footnote`          | The chart frame (§1)                                                                |
| `palette`                       | Draw in a built-in palette                                                          |

### 25F.4 Diagnostics

| Code                         | Fires on                                                                |
| ---------------------------- | ----------------------------------------------------------------------- |
| `E_UNRECOGNIZED_LINE`        | a row with no number after its name                                     |
| `E_DOT_NO_ROWS`              | a chart with no rows                                                    |
| `W_DOT_VALUE_COUNT`          | a row whose value count differs from `series` (one with no `series`)    |
| `W_DOT_GAP_ONE_SERIES`       | `gap` or `sort gap` on a chart with one series; the line is ignored     |
| `W_DOT_SORT_UNKNOWN_SERIES`  | `sort` naming no series; the rows stay as written                       |
| `W_DOT_CONNECTOR_ONE_SERIES` | `connector change` on a chart with one series; the line is ignored      |
| `W_DOT_BAD_CONNECTOR`        | `connector` with any value other than `change` or `change lower-better` |

## 25G. Comparison

<!-- TYPE:comparison -->

**Beta — expect rough edges and syntax changes.**

<!-- TIPS start -->

**Styling tips:** Use a comparison to weigh a few options on a handful of criteria. Pick one scale for most rows and give a row its own with `scale:` only when it measures something else. Keep cells to a mark, a number or two or three words, and put the reason in a note under the cell. Highlight the recommended option.

<!-- TIPS end -->

### 25G.1 Declaration

```
comparison [Title]
```

An options × criteria table. Options run across the top and criteria down the side; `direction-tb` swaps them. Each cell holds a **mark** from a scale (a Harvey ball, a check, stars, a status dot…), a **number**, or **free text**, and may carry a **note**.

### 25G.2 Criteria, options and cells

```
comparison Where the nightly analytics jobs run
criteria
  Handles 2 TB a night
  Our SQL dialect
  Ships in

BigQuery
  Handles: full
  Our SQL: half
  Ships: this week
Snowflake
  highlight
  Handles: full
    Scales the warehouse up overnight
  Our SQL: three-quarter
  Ships: two weeks
```

- **`criteria`**: a line, then one criterion per indented line: `Name [scale: <scale>] [lower-better|higher-better]`. `scale:` gives the row its own scale. A `[Group] [colour]` line groups the criteria indented under it; the group draws as a header row with a pill in its colour.
- **Options**: after the criteria block, each column-1 line is an option, its name read whole. A `highlight [colour]` line indented under one option fills its column, with no label; the colour is any palette colour word, yellow when none is given. Anything else after `highlight` warns. Only one option may be highlighted.
- **Cells**: indented under an option, `<criterion>: <value>`. The criterion is its exact name or the first letters of one, enough to name one alone (`Handles` for `Handles 2 TB a night`). An option with no line for a criterion leaves that cell blank.
- **Notes**: lines indented under a cell line are its note, drawn small and muted under the value. Source lines reflow; a note shows at most three lines and ends in `…` when cut.
- **Values** are read in this order: a `"quoted"` value is text; a value of the row's scale is a mark; a value of another scale warns and is drawn as text; a value starting with a digit (after an optional sign or currency symbol) is a number, drawn as written (`$3,800`, `12%`, `1,200/mo`); anything else is text (italic). In a `status` row, a word that is no palette colour warns (`W_COMPARISON_NOT_A_STATUS`) and is drawn as text.

### 25G.3 Scales

A **scale** maps values to marks. Every row uses the chart's default scale unless its criterion says `scale:`.

| Built-in | Marks   | Values, worst to best                    |
| -------- | ------- | ---------------------------------------- |
| `harvey` | circles | none, quarter, half, three-quarter, full |
| `halves` | circles | none, half, full                         |
| `check`  | checks  | no, partly, yes                          |
| `stars`  | stars   | 1/5, 2/5, 3/5, 4/5, 5/5                  |
| `status` | dots    | red, amber, green, or any palette colour |
| `score`  | numbers | 1, 2, 3, 4, 5                            |
| `trend`  | arrows  | down, flat, up                           |
| `pugh`   | signs   | worse, same, better                      |

The default scale is the `scale <name>` line, else the first declared scale, else `harvey`.

**Verdict presets colour, amount presets do not.** `check`, `stars`, `score`, `trend` and `pugh` state a good and a bad, so their marks draw red (worst) to green (best); the no-change middle of `trend` (`flat`) and `pugh` (`same`) is gray, and `partly` stays on the ramp (yellow). `harvey` and `halves` measure an amount and draw in the text colour. A `status` cell draws a dot in the colour it names: `red`, `amber` (yellow), `green`, or any other palette colour (`orange`, `purple`, …). A comparison draws no legend: not for the scales, not for the cell colours. `lower-better` on a criterion turns its row's colours end for end, and `no-auto-color` turns the automatic colours off (§25G.4).

Declare your own scale with a tag group that names a mark set:

```
comparison Picking a job scheduler
tag Fit as f marks checks
  Gap
  Partly
  Meets
tag Effort as e marks stars colored
  Painful
  Hard
  Fair
  Easy
  Effortless
criteria
  Retries with backoff
  Day-one setup  scale: Effort

Airflow
  Retries: Meets
  Day-one: Hard
```

- **`tag <Name> [as <alias>] marks <set> [colored]`**. The sets and their mark words, worst to best: `circles` (empty, quarter, half, three-quarter, full), `checks` (cross, tilde, check), `stars` (1–5 filled stars of five), `dots` (dot), `numbers` (1–5, the digit drawn), `arrows` (down, flat, up), `signs` (minus, same, plus).
- **Value lines**: `Value [colour] [mark-word]`. The values spread over the set's marks in order; a value with a mark word takes that mark instead. Four values on `circles` draw empty, quarter, three-quarter, full, with a warning that the spread is uneven.
- **Colour**: a value's own colour wins. With `colored`, or on the `dots` set, the values ramp red → yellow → green. Otherwise marks draw in the text colour. A value's colour is any palette colour (red, orange, yellow, green, blue, purple, teal, cyan, gray, black, white). So `tag Work marks dots` with `Blocked red`, `In progress orange`, `Done green` is a status scale of your own.
- A scale's first value is **not** a default: a cell with no line stays blank.
- **Extending a built-in scale**: a declared scale named like a built-in one, on its set, extends it. `tag Status marks` (a bare `marks` takes the built-in's set) with `Blocked purple` and `amber orange` keeps every status colour, adds `Blocked`, and draws `amber` orange. A listed value overrides its own mark or colour; a new value is added after the built-in ones and spreads like any declared value, so give it a mark word to place it (`sideways flat`). A verdict preset keeps its ramp. Named on another set (`tag Score marks circles`), it replaces the built-in.

### 25G.4 Numbers and cell colours

- **`lower-better` / `higher-better`** on a criterion tints each number in the row from green (best) to red (worst), when the row has two or more numbers in one unit. In the highlighted column the tint is a chip behind the number. Mixed units warn, and the row stays plain. `lower-better` also turns the row's mark colours end for end: on `Support tickets  lower-better`, `up` is red and `down` green. A colour written on a value never turns.
- **`no-auto-color`**, a bare line, draws every mark in the text colour: no verdict-preset colours and no `colored` ramp. A colour written on a value, and a `status` colour word, still draw. The `dots` set keeps its ramp, since colour is all that tells its values apart.
- **Cell colours**: a tag group **without** `marks` tints cells. Add its values after the cell's value: `Handles: Meets, r: Low`. The first such group is active; `active-tag <Group>` picks another and `active-tag none` turns the tint off. A mark with no colour of its own, a verdict preset's glyph included, draws in the tag's colour; a mark with a written or status colour, a mark on the author's own ramp (a `dots` or `colored` scale, where colour may tell its values apart), a number or text gets a dot in the tag's colour beside it.

### 25G.5 Options

| Option                          | Effect                                                |
| ------------------------------- | ----------------------------------------------------- |
| `scale <name>`                  | The default scale for every row                       |
| `direction-tb`                  | Options down the side, criteria across the top        |
| `direction-lr`                  | Options across the top (the default)                  |
| `active-tag <Group>` / `none`   | Which cell-colour group tints the cells               |
| `no-auto-color`                 | Marks in the text colour: no preset or `colored` ramp |
| `subtitle`, `footnote`, `align` | The chart frame (§1)                                  |
| `palette`                       | Draw in a built-in palette                            |

A comparison draws no legend. `no-legend` is accepted and does nothing (§1.8).

Not in this version: weights and totals, a baseline column, custom marks.

### 25G.6 Diagnostics

| Code                                  | Fires on                                                                |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `E_COMPARISON_NO_CRITERIA`            | a chart with no criteria                                                |
| `E_COMPARISON_NO_OPTIONS`             | a chart with no options                                                 |
| `E_COMPARISON_OPTION_BEFORE_CRITERIA` | an option line before the `criteria` block; it is not read              |
| `E_COMPARISON_UNKNOWN_CRITERION`      | a cell naming no criterion; the cell is not drawn                       |
| `E_COMPARISON_AMBIGUOUS_CRITERION`    | a cell whose name starts more than one criterion; the cell is not drawn |
| `W_COMPARISON_UNKNOWN_SCALE`          | `scale` naming no scale; the default is used                            |
| `W_COMPARISON_UNKNOWN_ROW_SCALE`      | `scale:` on a criterion naming no scale; the default is used            |
| `W_COMPARISON_UNKNOWN_MARK_SET`       | `marks` naming no set; circles are used                                 |
| `W_COMPARISON_MARK_NOT_IN_SET`        | a value's mark word from another set; it is ignored                     |
| `W_COMPARISON_MORE_VALUES_THAN_MARKS` | more values than the set has marks; some share a mark                   |
| `W_COMPARISON_UNEVEN_SPREAD`          | values that spread unevenly over the marks                              |
| `W_COMPARISON_OTHER_SCALE_VALUE`      | a value of another scale in a row; it is drawn as text                  |
| `W_COMPARISON_NOT_A_STATUS`           | a `status` cell that is no palette colour; it is drawn as text          |
| `W_COMPARISON_DUPLICATE_CELL`         | the same criterion twice under one option; the last wins                |
| `W_COMPARISON_SECOND_HIGHLIGHT`       | a second `highlight`; the first wins                                    |
| `W_COMPARISON_HIGHLIGHT_ARG`          | `highlight` followed by a word that is not a colour                     |
| `W_COMPARISON_MIXED_UNITS`            | a ranked row with numbers in different units; the row stays plain       |
| `W_COMPARISON_UNKNOWN_TAG`            | a cell colour naming no cell-colour group or value                      |

## 25H. PESTLE Analysis

<!-- TYPE:pestle -->

<!-- TIPS start -->

**Styling tips:** Write only the sections the analysis uses. Give every factor a direction (`+` or `-`) and both `impact:` and `likely:`, so the grid can sort it and the top three stand out. Keep `impact: high` for the few factors that would change the plan.

<!-- TIPS end -->

### 25H.1 Declaration

```
pestle [Title]
```

A PESTLE analysis lists outside factors under political, economic, social, technological, legal and environmental headings. Each factor is an opportunity or a threat, scored impact × likely (1–9). The grid draws one headed panel per section and sorts each panel by score.

### 25H.2 Sections and factors

```
pestle E-bike subscriptions, UK, 2027
view: grid

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
  - Low-traffic zones rolled back  impact: medium, likely: medium, when: 1-3y, trend: new
economic
  - Household budgets squeezed  impact: high, likely: medium, when: now, trend: up
technological
  + Swappable batteries get cheaper  impact: high, likely: medium, when: 1-3y
```

- **Section line**, indent 0: `political|economic|social|technological|legal|environmental|ethical|demographic [Label] [color]`. Write only the sections you use; they draw in that order whatever the source order. The set names the acronym beside the title: 4 → PEST (2×2), 5 → STEEP, 6 → PESTLE (3×2), 7 → STEEPLE, 8 → STEEPLED (4×2).
- **Factor line**: indented under a section. `+ ` marks an opportunity (▲), `- ` a threat (▼); no prefix is neutral. Metadata follows the text: `impact:` and `likely:` take `low|medium|high` or `1|2|3`; `when:` takes `now|1-3y|3-5y`; `trend:` takes `new|up|down|stable`.
- **Note line**: indented one level under a factor; drawn smaller and muted. There is one note level.
- **Score** is impact × likely, only when both are given. Each panel sorts by score, unscored factors last. The three highest scores overall get a numbered badge; each panel carries a for-against bar weighted by score (an unscored factor counts 1).

### 25H.3 Options

| Option                                      | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `view: grid`                                | The grid, the default                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `view: matrix`                              | A 3×3 grid of impact (up) against likelihood (across), with "Act now" in the high-high cell. Each scored factor is a numbered dot in its section colour, numbered by score (1 is the highest); a threat gets a dashed ring. A numbered key sits below; a factor without both `impact:` and `likely:` has no cell and is listed under the key                                                                                                                              |
| `view: radar`                               | One sector per section, clockwise from twelve o'clock, and three rings from `when:`: now at the centre, then 1–3 years, then 3–5 years. A factor with no `when:` sits in an outer, dashed "Unscheduled" band, drawn only when one needs it. Every factor is a numbered dot in its section colour, sized by impact (no `impact:` draws at the low size); a threat gets a dashed ring. The numbered key is the matrix view's                                                |
| `view: swot`                                | SWOT's 2×2. Opportunities holds every `+` factor scoring 6 or more (impact × likely), Threats every `-` factor that does, each sorted by score (ties in source order) and tagged by its section's letter in the section colour. Strengths and Weaknesses draw empty, "Internal: not in a PESTLE". A key under the panels names the letters and counts the factors left out below 6                                                                                        |
| `view: ranked`                              | A table for reports: every factor across all sections, one row each, sorted by score (ties in source order). Columns: rank, score, the section's letter in its colour, the factor with its notes, direction (▲ Opportunity, ▼ Threat or Neutral), when and trend in words, a dash where none is given. Tied scores share a rank and the next rank skips (9, 6, 6, 4 rank 1, 2, 2, 4); an unscored factor comes last with no rank. A key under the table names the letters |
| `no-title`                                  | Hide the title and the acronym                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `fill-tint` · `fill-solid` · `fill-outline` | The section header bands of the grid and swot views: a tint of the section colour (default), the solid colour, or no fill and a frame in the colour. The swot view's internal panel, the radar's band ramp and the letter tags do not change                                                                                                                                                                                                                              |
| `palette`                                   | Draw in a built-in palette                                                                                                                                                                                                                                                                                                                                                                                                                                                |

PESTLE takes no tag group.

### 25H.4 Diagnostics

| Code                         | Fires on                                                        |
| ---------------------------- | --------------------------------------------------------------- |
| `E_PESTLE_NO_SECTIONS`       | no section at all                                               |
| `E_UNRECOGNIZED_LINE`        | an unknown word at indent 0; the message names the nearest one  |
| `E_PESTLE_DUPLICATE_SECTION` | the same section twice                                          |
| `E_PESTLE_ORPHAN_FACTOR`     | a factor before any section                                     |
| `E_PESTLE_TOO_DEEP`          | nesting below the note level                                    |
| `W_PESTLE_BAD_VALUE`         | a value `impact:`, `likely:`, `when:` or `trend:` does not take |
| `W_PESTLE_UNKNOWN_VIEW`      | a `view:` that is not one of the five                           |
| `W_PESTLE_EMPTY_SECTION`     | a section with no factors                                       |
| `W_PESTLE_ALL_HIGH`          | more than half the factors are high impact                      |
| `W_PESTLE_LOW_SCORE`         | a factor scoring 2 or less: a candidate to drop                 |

## 26. Colon Usage Summary

### Constructs Where Colons Are REQUIRED

| Construct                | Diagram Type    | Example                             |
| ------------------------ | --------------- | ----------------------------------- |
| Same-line metadata       | all             | `key: value, key2: value2`          |
| Org metadata (indented)  | org             | `role: Manager`                     |
| C4 metadata (indented)   | c4              | `description: SPA built with React` |
| Class field types        | class           | `+ name: string`                    |
| Class method returns     | class           | `+ sail(): void`                    |
| Class relationship label | class           | `--\|> Vessel : extends`            |
| Function expressions     | function        | `f(x): x^2 + 1`                     |
| Hide tag values          | boxes-and-lines | `hide phase:Planning`               |
| Infra node properties    | infra           | `latency-ms: 50`                    |
| PESTLE view              | pestle          | `view: grid`                        |

### Colons NOT USED

| Construct              | Diagram Type     | Example                                    |
| ---------------------- | ---------------- | ------------------------------------------ |
| Chart type declaration | all              | `bar Title`                                |
| Tag declarations       | all              | `tag Name as x`                            |
| Boolean options        | all              | `no-activations`, `no-legend`              |
| Key-value options      | all              | `start-date 2026-03-15`, `active-tag Team` |
| Series declarations    | data charts      | `series A B C`                             |
| Data rows              | bar/line/pie/etc | `Label 100`                                |
| ER columns             | er               | `id int pk`                                |
| Sequence messages      | sequence         | `A -msg-> B`                               |
| Groups/containers      | all              | `[Group Name]`                             |
| Section dividers       | sequence         | `== Phase ==`                              |
| Comments               | all              | `// comment`                               |
| Wordcloud data         | wordcloud        | `swordsmanship 95`                         |
| Slope data rows        | slope            | `Blackbeard 40 4`                          |
| Slope period directive | slope            | `period 1715 1725`                         |
| Venn intersections     | venn             | `sw + nav Sea Raiders`                     |

### The Rule

A colon binds a value, and it appears in exactly **four syntactic positions** — disambiguated by position, not by spelling:

1. **Metadata assignment** — `key: value` in same-line or indented metadata, registry-gated (incl. infra node properties `latency-ms: 50`). The general case.
2. **Type / expression separation** — class field types (`+ name: string`), class method returns (`+ sail(): void`, colon optional), function expressions (`f(x): x^2 + 1`).
3. **Tag-value selector** in a directive — `hide phase:Planning` (boxes-and-lines): a filter predicate, not assignment.
4. **Role assignment** — `Cap: A` (raci), colon optional.

**The one true carve-out: ER columns** (`id int pk`) are an indented typed-property list like infra node properties, yet ER is space-separated while infra requires the colon (`latency-ms: 50`). ER follows SQL DDL muscle memory; it is the single exception to memorize.

**Colons never appear in:**

- Directives and options — space-separated (`start-date 2026-03-15`, `x-labels Low, High`, `region`)
- Tag declarations and chart type declarations
- Series declarations and data rows for simple/data charts (incl. sankey/arc links `Source -> Target value` and quadrant data; space-delimited canonical, commas tolerated)
- Structural syntax (groups, sections, arrows, comments)
- Wireframe flag lists; flowchart/state node labels (colons are literal label text — these charts have no metadata)

---

## 27. Authoring Rules (Generators Read This First)

A consolidated checklist for generators. Following these prevents the most common parse errors. **LLMs generating DGMO: read this first.**

### 27.1 Declare Before Reference

Every entity referenced by an edge or arrow target must be declared on a prior line, or inline at the reference site in chart types that allow it (e.g. PERT `-> name 1 2 4` is **not** supported — declare first, reference second).

```
// ❌ Sitemap: `Login` referenced before declaration
Home
  -login-> Login

// ✅ Declare first
Home
Login
Home -login-> Login
```

### 27.2 Declare a Name Once — Combine Metadata + Edges

Put same-line metadata on the declaration line and indent the edges below it. On a free-form graph type (flowchart, state, boxes-and-lines, class, er, infra, sequence) a second declaration is the same node, so the split form draws the same chart. On a curated type (sitemap, cycle, c4, gantt, timeline, pert, swimlane, ownership) it is the error `E_DUPLICATE_NAME`.

```
// ❌ E_DUPLICATE_NAME
sitemap
Home
  Pricing description: Plans
  pricing
    -buy-> Home

// ✅ Combined
sitemap
Home
  Pricing description: Plans
    -buy-> Home
```

### 27.3 Scope of Universal-Looking Features

Some constructs _look_ universal but are scoped to specific chart types. Don't transplant them across charts.

| Construct                                     | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bare `collapsed` trailing flag (§1.8)         | sequence (groups, sections, blocks, notes), infra, gantt, kanban, mindmap, pert, state, event-line (eras), block, sitemap, boxes-and-lines, timeline (groups), journey-map, raci, comparison (criteria groups), org (people and `[Team]`s), c4 (`[Group]`s; parsed, drawn as-is, since c4 folds by drill level). The only fold spelling: `collapsed: true` warns and folds nothing. Wireframe's `collapsed` is a widget state flag, not a fold |
| Bare `steps` trailing flag (§12)              | sitemap `[Group]` lines only — the group's pages are ordered and numbered                                                                                                                                                                                                                                                                                                                                                                      |
| Bare `global` trailing flag (§12)             | sitemap page and `[Group]` lines — every page links here; drawn in the "On every page" box, apart from the tree                                                                                                                                                                                                                                                                                                                                |
| Same-line / indented metadata on declarations | all chart types except flowchart, state, data charts (§1.4)                                                                                                                                                                                                                                                                                                                                                                                    |
| Trailing-keyword flag list                    | wireframe only (§19)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `progress: <N>` key                           | gantt only (§13)                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `score: <N>` + `emotion: <Word>` keys         | journey-map only (§22)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `description: <text>` shorthand for layers    | pyramid, ring (§23, §24)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `milestone` keyword                           | **removed** — use `<name> 0` (§13A)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `\|` operator as metadata delimiter           | **removed** (§1.4). Surviving uses: wireframe `{A \| B}` braces, in-arrow `A -file\|name-> B`, quoted `"Order \| Items"`                                                                                                                                                                                                                                                                                                                       |

### 27.4 Quoted Names + Aliases — Pick One

Quoted names cannot combine with `as <alias>` on the same line. If quoting only because of spaces, drop the quotes — bare names accept spaces. Reserve quoting for names with genuinely reserved characters (`|`, `:`).

### 27.5 Sequence Participants Without `is a TYPE`

Standalone sequence participants accept a bare or quoted name, with optional metadata: `"Cloud Armor"` declares on its own line. A bare multi-word name (`Cloud Armor`) declares only when a message or note uses it. For an alias, declare with `is a <type>` (e.g. `is a person`). See spec §2.2b.

### 27.6 Removed / Unsupported

Do NOT emit these — they're documented historically but no parser supports them:

- `milestone <name>` (PERT) — replaced by `<name> 0`
- Inline forward-declaration of PERT edge targets (`-> name 1 2 4`) — declare first, reference second
- `"Quoted Name" as alias` (any chart type) — drop quotes or drop alias
- Standalone sequence participant `Name as a` (with metadata) without `is a TYPE` — use the typed form
- The `|` operator as metadata delimiter — removed 0.18.0; a stray `|` now falls through as a literal (no dedicated error since 0.43.0). Use same-line or indented metadata per §1.4.

### 27.7 Diagnostic-Free Checklist

Before considering DGMO output complete, mentally verify:

1. Every edge target appears as a declaration on a prior line.
2. No name is declared twice on sitemap, cycle, c4, gantt, timeline, pert, swimlane or ownership.
3. Metadata uses §1.4 — same-line `key: value, ...` after the name region, or indented `key: value` for reserved keys. No `|` delimiter anywhere except wireframe dropdowns, in-arrow label characters, and quoted name characters.
4. Wireframe flags are written as space-separated lowercase trailing keywords from the closed enum (§19).
5. Journey-map steps use `score: N, emotion: Word`; gantt tasks use `progress: N`; pyramid/ring layers use `description: <text>` (quote when the value contains commas).
6. Collapse is the bare `collapsed` trailing flag on the group/container line (§1.8).
7. Quoted names don't carry `as <alias>` on the same line.
8. Sequence participants with an alias use `is a <type>`; a multi-word name on its own line is quoted (`"Cloud Armor"`).
9. No `milestone` keyword in PERT — use `<name> 0`.
10. Tag declarations appear before the first non-tag content line.

### 27.8 Title States the Finding

On a chart of numbers, write the title as the finding — the one thing the reader should take away — not as a label for what is plotted. Move the label's job to `subtitle` (what is measured: quantity, units, period) and name where the numbers came from in the footnote — `footnote **Source:** …` (§1.12). Use a label title only when the user names one or the data shows no single finding.

```
// ❌ Label title, no subtitle, no source line
bar Gold by Port

Nassau 840
Tortuga 410
Port Royal 380

// ✅ The finding as title; subtitle and footnote carry the rest
bar Nassau landed twice the gold of any other port
subtitle Gold doubloons landed, 1715
footnote **Source:** Harbourmasters' ledgers

Nassau 840
Tortuga 410
Port Royal 380
```
