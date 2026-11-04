#!/usr/bin/env bash
#
# wait-session.sh <worktree-path> [timeout-seconds]
#
# Wait until a live local Claude Code session whose cwd is <worktree-path>
# shows up in ~/.claude/sessions, then print "<name-prefix>\t<sessionId>".
# <name-prefix> is what the session's ListAgents name starts with: the cwd's
# basename, first 40 characters. Exits 1 on timeout.

set -euo pipefail

path="${1:?usage: wait-session.sh <worktree-path> [timeout-seconds]}"
timeout="${2:-90}"
[[ -d "$path" ]] || { echo "wait-session: no such directory: $path" >&2; exit 2; }

logical="$(cd "$path" && pwd)"
physical="$(cd "$path" && pwd -P)"
name="$(basename "$logical")"
sessions="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/sessions"

for ((i = 0; i < timeout; i++)); do
  for f in "$sessions"/*.json; do
    [[ -e "$f" ]] || continue
    IFS=$'\t' read -r cwd pid sid < <(jq -r '[.cwd, .pid, .sessionId] | @tsv' "$f" 2>/dev/null) || continue
    [[ "$cwd" == "$logical" || "$cwd" == "$physical" ]] || continue
    kill -0 "$pid" 2>/dev/null || continue
    printf '%s\t%s\n' "${name:0:40}" "$sid"
    exit 0
  done
  sleep 1
done

echo "wait-session: no Claude session with cwd $logical after ${timeout}s" >&2
exit 1
