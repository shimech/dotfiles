#!/usr/bin/env bash
# delegation-log.sh
# PreToolUse(Agent) フック: サブエージェントへの委譲を1行ずつ JSONL に追記するだけの
# 純ロガー。判定・ブロックは一切しない(常に exit 0 = 非ブロッキング)。
# 記録先: ~/.claude/logs/delegations.jsonl
# 判定は /routing-review スキルが事後にまとめて行う。
#
# 注記: tool_input.model は「呼び出し時のモデル上書き」のみで、通常は空。
#       実効モデルは subagent_type から各 agent の frontmatter で解決する(レビュー側)。
set -u

LOG_DIR="${HOME}/.claude/logs"
LOG_FILE="${LOG_DIR}/delegations.jsonl"

INPUT=$(cat)

# jq が無ければ静かに諦める(フックで作業を止めない)
command -v jq >/dev/null 2>&1 || exit 0

# Agent ツール以外・subagent_type が無いものは記録しない
AGENT=$(printf '%s' "$INPUT" | jq -r '.tool_input.subagent_type // empty' 2>/dev/null)
[ -n "$AGENT" ] || exit 0

mkdir -p "$LOG_DIR" 2>/dev/null || exit 0

TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)

printf '%s' "$INPUT" | jq -c \
  --arg ts "$TS" \
  '{
     ts: $ts,
     session: (.session_id // null),
     cwd: (.cwd // null),
     tool: (.tool_name // null),
     agent: (.tool_input.subagent_type // null),
     model_override: (.tool_input.model // null),
     background: (.tool_input.run_in_background // null),
     desc: (.tool_input.description // null),
     prompt_head: ((.tool_input.prompt // "") | tostring | .[0:300])
   }' >> "$LOG_FILE" 2>/dev/null

exit 0
