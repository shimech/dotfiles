#!/usr/bin/env bash
# agent-inflight.sh
# 「いま走っているサブエージェント」を状態ディレクトリに反映するだけの純副作用スクリプト。
# 判定・ブロックは一切しない(常に exit 0)。statusline.sh がこれを読んで表示する。
#
#   SubagentStart              → $STATE_ROOT/<session_id>/<agent_id> に agent_type を書く
#   SubagentStop               → そのファイルを消す
#   PostToolUseFailure(Agent)  → 中断のときだけセッション分をまとめて消す
#
# transcript を毎回走査しないためのインデックスであり、statusline は再描画が頻繁なので
# O(1) で読めることが要件。委譲の記録は delegation-log.sh(PreToolUse)が別に持ち、
# こちらは in-flight のみを扱う。
#
# 中断を別扱いするのは、Ctrl+C で止めると SubagentStop が来ずファイルが残り、
# statusline が幽霊エージェントを出し続けるため。逆に Stop(メインループの応答終了)で
# 掃除してはいけない ── バックグラウンドのサブエージェントはメインの turn より長生きし、
# SubagentStop も自身の終了時に正しく発火するので、まだ走っているものを消してしまう。
set -u

STATE_ROOT="${HOME}/.claude/cache/agents-inflight"

INPUT=$(cat)

# jq が無ければ静かに諦める(フックで作業を止めない)
command -v jq >/dev/null 2>&1 || exit 0

{
  IFS= read -r event
  IFS= read -r session
  IFS= read -r agent_id
  IFS= read -r agent_type
  IFS= read -r is_interrupt
} < <(
  printf '%s' "$INPUT" | jq -r '
    [ (.hook_event_name // "")
    , (.session_id // "")
    , (.agent_id // "")
    , (.agent_type // "")
    , (.is_interrupt // false)
    ] | .[]' 2>/dev/null
)

: "${event:=}" "${session:=}" "${agent_id:=}" "${agent_type:=}" "${is_interrupt:=false}"

# パスに使う値なので英数記号だけに落とす(uuid 想定)
session=$(printf '%s' "$session" | tr -cd 'A-Za-z0-9._-')
agent_id=$(printf '%s' "$agent_id" | tr -cd 'A-Za-z0-9._-')
[ -n "$session" ] || exit 0

dir="${STATE_ROOT}/${session}"

# ディレクトリ直下のファイルだけを消す(-r は使わない)
clear_session() {
  [ -d "$dir" ] || return 0
  for f in "$dir"/*; do
    [ -f "$f" ] && rm -f "$f"
  done
  rmdir "$dir" 2>/dev/null
  return 0
}

case $event in
  SubagentStart)
    [ -n "$agent_id" ] || exit 0
    mkdir -p "$dir" 2>/dev/null || exit 0
    printf '%s' "${agent_type:-agent}" > "${dir}/${agent_id}" 2>/dev/null
    # プロセスごと落ちて Stop が来なかったセッションの残骸を掃除する
    find "$STATE_ROOT" -mindepth 1 -maxdepth 1 -type d -mtime +1 -exec rm -rf {} + 2>/dev/null
    ;;
  SubagentStop)
    [ -n "$agent_id" ] || exit 0
    rm -f "${dir}/${agent_id}" 2>/dev/null
    rmdir "$dir" 2>/dev/null
    ;;
  PostToolUseFailure)
    # 中断は in-flight のもの全てを落とすので、セッション分をまとめて消す。
    # 通常のツール失敗では消さない(他のエージェントは走り続けている)。
    [ "$is_interrupt" = "true" ] && clear_session
    ;;
esac

exit 0
