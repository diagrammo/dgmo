### Changed

- Org charts draw at most 13 reports under one parent or in one container and 50 people in all; past either limit the rest are left out and one error on the first line left out says how many, so a 250-report chart no longer draws a 42,000 px canvas (diagrammo/diagrammo#2504).
- Tech radars draw at most 5 blips in one ring of one quadrant and 80 in all; past either limit the rest are left out with one error, so the legend no longer shrinks the radar to a stub or runs off the export (diagrammo/diagrammo#2504).
