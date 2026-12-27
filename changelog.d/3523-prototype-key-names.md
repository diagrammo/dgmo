### Fixed

- A name, tag group, tag value or colour word that is also an `Object.prototype` key (`constructor`, `__proto__`, `toString`, `hasOwnProperty`, `valueOf`) no longer makes validate or render throw. `bar T` + `constructor` threw `charts.includes is not a function`, a bare `constructor` row on several charts threw `input.trim is not a function`, and a tag group named `constructor` or `__proto__` threw `toLowerCase is not a function` in about twenty renderers. Lookups keyed by an author's word now read only a table's own keys. (diagrammo/diagrammo#3523)
