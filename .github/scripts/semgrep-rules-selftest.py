"""Prove every rule in config/review-rules/semgrep/helmv3.yml fires, stays quiet when it should, and can be suppressed.

Until 2026-12-21 nothing ran the pack against code it must catch: the fixtures in `__test__/` said "MUST fire" and no
job read them. Each case below is written to a temporary repository at a path its rule covers, because the rules are
scoped by `paths.include`. Run: python3 .github/scripts/semgrep-rules-selftest.py (needs `semgrep` and `git`).
"""

import json
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
PACK = ROOT / "config/review-rules/semgrep/helmv3.yml"
FIXTURES = ROOT / "config/review-rules/semgrep/__test__"

SERVICE_KEY = "export const key = process.env.SUPABASE_SERVICE_ROLE_KEY;\n"
CLIENT = "'use client'\nimport { useState } from 'react'\nimport { createClient } from '@/lib/supabase/%s'\n"
ACTION = (
    "'use server';\nexport async function save(id: string) {\n  const supabase = await createClient();\n"
    "  await supabase.auth.getUser();\n  await supabase.from('golf_rounds').update({ id });\n%s}\n"
)
UNCHECKED = (
    "'use server';\nexport async function read() {\n  const supabase = await createClient();\n"
    "%s  return supabase.from('golf_rounds');\n}\n"
)
FUNCTION = "create function public.f() returns void language sql\nsecurity definer\n%sas $$ select 1 $$;\n"
TABLE = "create table if not exists %s (\n  id uuid primary key\n);\n"
RLS = "alter table public.golf_probe enable row level security;\n"

# Built from two parts: Semgrep 1.178.0 reads the rule's `scripts/**/*.py` as covering this file too, and flags it.
PROJECT = "abcdefghijklmnop"
HARDCODED_URL = f'URL = "https://{PROJECT}.supabase.co"\n'

# rule id -> [(path in the temporary repository, source, must it fire)]
CASES = {
    "helmv3-service-role-outside-admin": [
        ("src/lib/probe.ts", SERVICE_KEY, True),
        ("src/lib/supabase/admin.ts", SERVICE_KEY, False),
    ],
    "helmv3-no-log-supabase-token": [
        ("src/lib/log-token.ts", "console.log(session.access_token);\n", True),
        ("src/lib/log-id.ts", "console.log(session.user.id);\n", False),
    ],
    "helmv3-server-action-missing-auth-check": [
        ("src/app/a/actions/open.ts", FIXTURES / "positive-server-action-missing-auth.ts", True),
        ("src/app/a/actions/checked.ts", UNCHECKED % "  await supabase.auth.getUser();\n", False),
        (
            "src/app/a/actions/suppressed.ts",
            UNCHECKED % "  // nosemgrep: helmv3-server-action-missing-auth-check -- public form\n",
            False,
        ),
    ],
    "helmv3-destructive-write-pattern": [
        ("src/app/b/actions/replace.ts", FIXTURES / "positive-destructive-write.ts", True),
        ("src/lib/upsert.ts", "export const save = (db, rows) => db.from('golf_rounds').upsert(rows);\n", False),
    ],
    "helmv3-no-pii-in-spans": [
        ("src/lib/span-email.ts", 'span.setAttribute("email", user.email);\n', True),
        ("src/lib/span-id.ts", 'span.setAttribute("user.id", user.id);\n', False),
    ],
    "helmv3-server-supabase-in-client": [
        ("src/components/Bad.tsx", CLIENT % "server", True),
        ("src/components/Good.tsx", CLIENT % "client", False),
    ],
    "helmv3-action-missing-revalidate": [
        ("src/app/c/actions/stale.ts", ACTION % "", True),
        ("src/app/c/actions/fresh.ts", ACTION % "  revalidatePath('/golf');\n", False),
    ],
    "helmv3-security-definer-without-search-path": [
        ("supabase/migrations/1_open.sql", FUNCTION % "", True),
        ("supabase/migrations/1_pinned.sql", FUNCTION % "set search_path = ''\n", False),
    ],
    "helmv3-create-table-without-rls": [
        ("supabase/migrations/2_golf.sql", TABLE % "public.golf_probe", True),
        ("supabase/migrations/2_baseball.sql", TABLE % "baseball_probe", True),
        ("supabase/migrations/2_lifting.sql", TABLE % "helm_lifting_probe", True),
        ("supabase/migrations/2_unprefixed.sql", TABLE % '"demo_probe"', True),
        ("supabase/migrations/2_locked.sql", TABLE % "public.golf_probe" + RLS, False),
        ("supabase/migrations/2_private.sql", TABLE % "private.golf_probe", False),
    ],
    "helmv3-capacitor-plugin-needs-usage-desc": [
        ("src/lib/native/photo.ts", "export const shot = () => Camera.getPhoto({ quality: 90 });\n", True),
        ("src/lib/native/haptic.ts", "export const tap = () => Haptics.impact();\n", False),
    ],
    "helmv3-hardcoded-supabase-credentials-py": [
        ("tools/hardcoded.py", HARDCODED_URL, True),
        ("tools/from_env.py", 'import os\n\nURL = os.environ["SUPABASE_URL"]\n', False),
    ],
}


def run(*command, cwd, ok=(0,)):
    result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, check=False)
    if result.returncode not in ok:
        sys.exit(f"{command[0]} exited {result.returncode}\n{result.stdout}{result.stderr}")
    return result.stdout


def findings():
    """The (rule, path) pairs semgrep reports for the cases."""
    with tempfile.TemporaryDirectory() as folder:
        for cases in CASES.values():
            for path, source, _ in cases:
                target = pathlib.Path(folder, path)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(source if isinstance(source, str) else source.read_text(encoding="utf-8"), "utf-8")
        run("git", "init", "-q", ".", cwd=folder)
        scan = ("semgrep", "scan", "--metrics", "off", "--quiet", "--json", "--no-git-ignore", "--config", str(PACK), ".")
        report = json.loads(run(*scan, cwd=folder))
    return {(hit["check_id"].split(".")[-1], hit["path"].removeprefix("./")) for hit in report["results"]}


def main():
    rules = set(re.findall(r"^  - id: (\S+)", PACK.read_text(encoding="utf-8"), re.MULTILINE))
    problems = [f"{rule}: no case here proves it fires" for rule in sorted(rules - CASES.keys())]
    problems += [f"{rule}: has cases here but is not in the pack" for rule in sorted(CASES.keys() - rules)]

    hits = findings()
    for rule, cases in CASES.items():
        for path, _, fires in cases:
            if ((rule, path) in hits) != fires:
                problems.append(f"{rule}: {path} should {'fire' if fires else 'stay quiet'} and did not")

    # A suppression that names a rule the pack does not have suppresses nothing: the next pull request to touch that
    # file is blocked by a finding someone already reviewed.
    named = run("git", "grep", "-nE", "nosemgrep: *[a-z]", "--", "src", "scripts", "supabase", "tools", cwd=ROOT, ok=(0, 1))
    for line in named.splitlines():
        where, comment = line.split("nosemgrep:", 1)
        for name in re.match(r"\s*([\w.-]+(?:\s*,\s*[\w.-]+)*)", comment).group(1).split(","):
            if name.strip() not in rules:
                problems.append(f"{':'.join(where.split(':')[:2])}: suppresses unknown rule {name.strip()}")

    if problems:
        sys.exit("semgrep rule self-test failed:\n  " + "\n  ".join(problems))
    print(f"semgrep rule self-test: {len(rules)} rules, {sum(map(len, CASES.values()))} cases, suppressions name real rules")


if __name__ == "__main__":
    main()
