#!/usr/bin/env bash
# routing-gate.sh
# PreToolUse(Agent) フック: 「モデル継承のまま委譲する」のを機械的に拒否するゲート。
# 目的は、調査や機械作業が事故的に Opus で走るのを構造的に防ぐこと。
#
# 判定順:
#   1. built-in Explore / general-purpose → 常に deny(explorer や専用 agent に誘導)
#   2. INHERIT_OK に列挙した agent      → 許可(Opus 継承が妥当なもの)
#   3. frontmatter に model: を持つ agent → 許可(実効モデルが確定しているため)
#   4. それ以外で model 未指定           → deny(明示を要求)
#
# deny 時の permissionDecisionReason は Claude に渡るので、その場で再ルーティングされる。
# 記録は delegation-log.sh(同じ matcher の別フック)が担当。ここでは記録しない。
set -u

# メインのモデルを継承させてよい agent(計画立案など、Opus が妥当なもの)
INHERIT_OK="Plan"

INPUT=$(cat)

# jq が無ければ何も判定しない(フックで作業を止めない)
command -v jq >/dev/null 2>&1 || exit 0

TOOL=$(printf '%s' "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
[ "$TOOL" = "Agent" ] || exit 0

# subagent_type 省略時は general-purpose が使われる仕様なので、それとして扱う
AGENT=$(printf '%s' "$INPUT" | jq -r '.tool_input.subagent_type // "general-purpose"' 2>/dev/null)
[ -n "$AGENT" ] || AGENT="general-purpose"
MODEL=$(printf '%s' "$INPUT" | jq -r '.tool_input.model // empty' 2>/dev/null)
CWD=$(printf '%s' "$INPUT" | jq -r '.cwd // empty' 2>/dev/null)

deny() {
  jq -cn --arg r "$1" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: $r
    }
  }'
  exit 0
}

# 1. メイン継承型の built-in 汎用 agent は禁止
case "$AGENT" in
  Explore)
    deny "built-in Explore はメインのモデル(Opus)を継承するため禁止しています。ローカルのコード調査は explorer サブエージェント(sonnet 固定)に委譲してください。ごく浅い検索で足りるなら explorer に model: \"haiku\" を渡しても構いません。"
    ;;
  general-purpose)
    deny "general-purpose はメインのモデル(Opus)を継承するため禁止しています。用途に応じて専用 agent に委譲してください: ローカル調査は explorer(sonnet)、仕様確定の実装や機械的編集は implementer(sonnet)、設計判断や原因未特定のバグ調査を伴う実装は heavy-implementer(opus)、検証コマンドの実行は test-runner(haiku)、外部ソースの読み取りは researcher(sonnet)。"
    ;;
esac

# 2. 継承を許可する例外
for ok in $INHERIT_OK; do
  [ "$AGENT" = "$ok" ] && exit 0
done

# 3. frontmatter に model: があれば実効モデルが確定しているので許可
for dir in ${CWD:+"$CWD/.claude/agents"} "$HOME/.claude/agents"; do
  file="$dir/$AGENT.md"
  [ -f "$file" ] || continue
  if sed -n '2,/^---$/p' "$file" 2>/dev/null | grep -Eq '^model:[[:space:]]*[^[:space:]]'; then
    exit 0
  fi
done

# 4. 実効モデルが継承のままなら明示を要求
if [ -z "$MODEL" ]; then
  deny "サブエージェント '$AGENT' は frontmatter に model: を持たないため、指定しないとメインのモデル(Opus)を継承します。model を明示して呼び直してください(例: model: \"sonnet\")。タスクに Opus が必要だと判断した場合は model: \"opus\" を明示してください。"
fi

exit 0
