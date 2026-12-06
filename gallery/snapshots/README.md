# Gallery Snapshot Baselines

SVG renders of every gallery fixture, used as the visual regression
baseline for CI. Every parser/renderer change is gated against these
snapshots — any byte diff fails the `gallery-snapshot` CI job.

Renders are pinned to **palette `nord` / theme `light`** so a diff
signals a real change in parser or renderer behavior, not a config
drift.

## Re-baseline after intentional changes

When a parser/renderer change is supposed to alter the output:

```bash
pnpm build                                # CLI must be fresh
pnpm gallery:snapshot:update              # re-render all baselines
git diff --stat gallery/snapshots/        # review the scope
```

Commit the regenerated `.svg` files alongside the code change. The
PR reviewer should be able to tell from the diff whether the visual
change is intended.

## Skipped fixtures

No fixture is skipped: the `SKIP` map in `scripts/gallery-snapshot.mjs`
is empty and its comment says why. A new skip must cite its reason;
bare skips rot.

## Local workflow

```bash
pnpm gallery:snapshot                     # verify (CI mode)
pnpm gallery:snapshot:update              # re-baseline
node scripts/gallery-snapshot.mjs --filter=flowchart   # subset
```

Concurrency defaults to CPU count; cap with `--concurrency N` on
shared machines.
