### Changed

- **Breaking:** an alias starts with a lowercase letter (diagrammo/diagrammo#3434, spec §2A.2). A capitalised word after `as` is part of the name, so `Infrastructure as Code` keeps its whole name on org, cycle, flowchart and every other chart type, with no diagnostic. Write `Database as db`, not `Database as DB`. A kanban column `[Backlog] as Code` reports `E_ALIAS_INVALID_FORMAT`. Map's routing token (`poi … as UFA`) and clock labels keep any case.
