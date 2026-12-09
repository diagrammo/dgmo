#!/usr/bin/env python3
"""Hold a Dependabot npm group PR until every newly resolved version is 3 days old.

    python3 .github/scripts/lockfile-age.py BASE_LOCK HEAD_LOCK

Run by .github/workflows/dependabot-automerge.yml on the weekly
`npm-minor-patch` group PR (diagrammo/diagrammo#2651). Exit 0: every
package@version in HEAD's pnpm-lock.yaml that is not in BASE's was published at
least HOLD_DAYS ago. Exit 1: one is younger, or its age could not be read.

🔴 WHY THIS EXISTS. Dependabot's `cooldown` holds only the packages it bumps
directly; the lockfile it regenerates resolves their dependencies to the newest
versions. pnpm's `minimumReleaseAge` does not catch them either: a
`--frozen-lockfile` install never checks age (verified with pnpm 10.28.1,
2026-12-03, on a typescript nightly published the day before).

🔴 FAILS TOWARD HOLDING. A registry error, a missing time entry or an
unparseable version counts as too young: the PR stays open for a human.

Our own packages (@diagrammo/*, and the six unscoped wrappers in WRAPPERS) are
skipped: pnpm-workspace.yaml's `minimumReleaseAgeExclude` exempts exactly those
from the hold too, and Dependabot ignores them. A bare `*-dgmo` suffix is NOT
exempt: anyone can publish one.

This file is identical in every repo that carries it; change them all.
`--self-test` checks ours(). `LOCKFILE_AGE_TIMES` names a JSON file of {"name@version": ISO time} that
replaces the registry, for tests.
"""
import datetime, json, os, re, sys, urllib.parse, urllib.request

HOLD_DAYS = 3
WRAPPERS = frozenset({
    "remark-dgmo", "astro-dgmo", "docusaurus-plugin-dgmo",
    "fumadocs-dgmo", "nextra-dgmo", "vitepress-dgmo",
})
KEY = re.compile(r"^  '?(@?[^@'\s]+)@([^'(:\s]+)'?:\s*$")


def resolved(path):
    """The name@version keys of a pnpm v9 lockfile's `packages:` section."""
    out, inside = set(), False
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("packages:"):
                inside = True
                continue
            if inside and line.strip() and not line[0].isspace():
                break
            m = KEY.match(line) if inside else None
            if m:
                out.add(m.groups())
    return out


def ours(name):
    return name.startswith("@diagrammo/") or name in WRAPPERS


def published(name, version, cache={}):
    stub = os.environ.get("LOCKFILE_AGE_TIMES")
    if stub:
        with open(stub, encoding="utf-8") as f:
            return json.load(f).get(f"{name}@{version}")
    if name not in cache:
        url = "https://registry.npmjs.org/" + urllib.parse.quote(name, safe="@")
        with urllib.request.urlopen(url, timeout=60) as r:
            cache[name] = json.load(r).get("time", {})
    return cache[name].get(version)


def main(base, head, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    new = sorted(resolved(head) - resolved(base))
    young = []
    for name, version in new:
        if ours(name):
            continue
        try:
            t = published(name, version)
            when = datetime.datetime.fromisoformat(t.replace("Z", "+00:00"))
            age = (now - when).total_seconds() / 86400
        except Exception as e:  # noqa: BLE001 — every failure holds the PR
            young.append(f"{name}@{version} (age unknown: {e})")
            continue
        if age < HOLD_DAYS:
            young.append(f"{name}@{version} ({age:.1f} days old)")
    print(f"{len(new)} new resolved versions, {len(young)} under {HOLD_DAYS} days")
    for y in young:
        print(f"  {y}")
    return 1 if young else 0


def self_test():
    assert all(ours(n) for n in WRAPPERS) and len(WRAPPERS) == 6
    assert ours("@diagrammo/x")
    assert not ours("evil-dgmo") and not ours("dgmo") and not ours("x-dgmo")
    print("self-test ok: 6 wrappers and @diagrammo/x are ours; evil-dgmo is not")
    return 0


if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        sys.exit(self_test())
    sys.exit(main(sys.argv[1], sys.argv[2]))
