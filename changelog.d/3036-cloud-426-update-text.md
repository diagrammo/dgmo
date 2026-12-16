### Changed

- `dgmo put`, `get` and `ls`: when the Cloud refuses a `dgmo` that is too old (426), the command prints the Cloud's own message, which names both versions and the update command. With no message from the Cloud, it names its own version and `npm install -g @diagrammo/dgmo-cli` (diagrammo/diagrammo#3036).
