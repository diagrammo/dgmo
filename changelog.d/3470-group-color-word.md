### Changed

- A colour word after `[Group]` colours the group on every chart type (spec
  §1.8, decision #106, diagrammo/diagrammo#3470). gantt, pert, sequence,
  boxes-and-lines, block, sitemap and journey-map dropped it; org read the line
  as a person; infra and c4 refused it. Order is `[Group] blue t: X collapsed`.
  A tag value wins while its tag group is active. A wrong colour
  (`[Group] crimson`) warns `W_INVALID_COLOR` and the line stays a group.

### Removed

- sitemap's in-bracket group colour. `[Admin red]` is now a container named
  "Admin red"; write `[Admin] red`.
