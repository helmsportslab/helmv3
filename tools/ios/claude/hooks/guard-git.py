#!/usr/bin/env python3
"""Which pushes and merges may an agent run? Exit 0: allowed. Exit 1: not, reason on stdout.

Allowed: `git [-C dir] push [-u] origin <agent/...|chore/...>`, and `gh pr merge <number>` when
that pull request's branch is agent/* in this repository. `npm run pr:land` checks agent/* itself,
so only its --any-branch override is refused. Anything this cannot read for certain is refused.
"""
import json
import re
import shlex
import subprocess
import sys

BRANCH = re.compile(r"(refs/heads/)?(agent|chore)/(?!.*\.\.)[A-Za-z0-9._/-]+")
PUSH_FLAGS = {"-u", "--set-upstream", "-q", "--quiet", "-v", "--verbose", "-n", "--dry-run", "--progress", "--porcelain"}
MERGE_FLAGS = {"-s", "--squash", "-m", "--merge", "-r", "--rebase", "--auto", "-d", "--delete-branch"}
MENTION = re.compile(r"\bgit\b[^\n]*\bpush\b|\bgh\b[^\n]*\bpr\s+merge\b|--any-branch")
# git options before the subcommand that take their value as the next word.
GIT_VALUE_OPTS = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix"}
SEPARATORS = ";&|()<>\n`"


class Refused(Exception):
    pass


def segments(command):
    """Split a shell line into simple commands, dropping redirections."""
    lex = shlex.shlex(command.replace("\\\n", " "), posix=True, punctuation_chars=SEPARATORS)
    lex.whitespace = " \t\r"
    lex.whitespace_split = True
    lex.commenters = ""
    words, skip = [], False
    for word in lex:
        if skip:
            skip = False
        elif word and set(word) <= set(SEPARATORS):
            if "<" in word or ">" in word:
                if words and words[-1].isdigit():
                    words.pop()
                skip = True
            else:
                yield words
                words = []
        else:
            words.append(word)
    yield words


def check_git(args):
    plain = True
    while args and args[0].startswith("-"):
        option = args[0]
        if option not in ("-C", "--no-pager", "-P"):
            plain = False
        args = args[2:] if option in GIT_VALUE_OPTS else args[1:]
    if not args or args[0] != "push":
        return
    if not plain:
        raise Refused("a push with git options other than -C")
    flags = [a for a in args[1:] if a.startswith("-")]
    positional = [a for a in args[1:] if not a.startswith("-")]
    for flag in flags:
        if flag not in PUSH_FLAGS:
            raise Refused(f"push flag {flag} (force, delete and bulk pushes stay blocked)")
    if len(positional) < 2 or positional[0] != "origin":
        raise Refused("a push must name origin and an agent/* or chore/* branch")
    for refspec in positional[1:]:
        parts = refspec.split(":")
        if refspec.startswith("+") or len(parts) > 2 or not parts[0] or not BRANCH.fullmatch(parts[-1]):
            raise Refused(f"push of {refspec} (only agent/* and chore/* branches, never forced or deleted)")


def check_merge(args):
    numbers = [a for a in args if not a.startswith("-")]
    if any(a.startswith("-") and a not in MERGE_FLAGS for a in args) or len(numbers) != 1 or not numbers[0].isdigit():
        raise Refused("merge as `gh pr merge <number> --squash` (--admin and --repo stay blocked)")
    try:
        out = subprocess.run(
            ["gh", "pr", "view", numbers[0], "--json", "headRefName,isCrossRepository"],
            capture_output=True, text=True, timeout=20, check=True,
        ).stdout
        pr = json.loads(out)
    except (subprocess.SubprocessError, OSError, ValueError) as err:
        raise Refused(f"could not read the branch of PR {numbers[0]}") from err
    if pr.get("isCrossRepository") is not False or not str(pr.get("headRefName", "")).startswith("agent/"):
        raise Refused(f"PR {numbers[0]} is not an agent/* branch of this repository")


def check(command):
    for words in segments(command):
        for word in words:
            if any(c.isspace() for c in word) and MENTION.search(word):
                raise Refused("a push or merge inside a quoted string or nested shell; run it as its own command")
        lands = any(w == "pr:land" or w.endswith("pr-land.mjs") for w in words)
        if lands and "--any-branch" in words:
            raise Refused("pr:land --any-branch")
        for i, word in enumerate(words):
            name = word.rsplit("/", 1)[-1]
            rest = words[i + 1:]
            if name == "git":
                if "xargs" in words[:i] and "push" in rest:
                    raise Refused("a push through xargs")
                check_git(rest)
            elif name == "gh" and "merge" in rest:
                if rest[:2] == ["pr", "merge"]:
                    check_merge(rest[2:])
                elif "pr" in rest:
                    raise Refused("put options after `gh pr merge`")


if __name__ == "__main__":
    try:
        check(sys.argv[1])
    except Refused as reason:
        print(reason)
        sys.exit(1)
    except ValueError:
        print("could not parse a command that pushes or merges; run it as its own command")
        sys.exit(1)
