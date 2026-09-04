#!/usr/bin/env bash
# statusline.sh
# statusLine コマンド: 標準入力にセッションの JSON が渡り、標準出力の 1 行が表示される。
#
# 表示するもの(左から。データが無いセグメントは丸ごと省略する):
#   1. 実効モデル                       model.display_name
#   2. ディレクトリ@ブランチ            workspace.{current_dir,project_dir} / worktree.branch
#   3. 文脈の残量                       context_window.*            50/20% 境で色替え
#   4. レート制限の残量とリセット時刻   rate_limits.five_hour.*     50/20% 境で色替え
#      (週次は残量 50% 以下のときだけ併記する。常に出すと横に長すぎる)
#   5. PR 番号とレビュー状態            pr.{number,review_state,kind}
#   6. 実行中のサブエージェント         agent-inflight.sh の状態ディレクトリ
#
# リセット時刻はカウントダウンではなく時計表示にしてある。statusline の再描画は
# ユーザー入力や token 使用量の変化に紐づくので、残り時間表示だと止まって古くなる。
#
# レート制限は used_percentage しか渡ってこないため 100 - used に反転して残量で出す。
# 文脈の残量と並ぶ数字なので、片方が使用率だと読み違える。
#
# bash 3.2 想定のため mapfile は使わず 1 行ずつ read する(タブ区切り + IFS では
# 空フィールドが畳まれて列がずれるので、必ず改行区切りにする)。
set -uo pipefail

AGENT_STATE_ROOT="${HOME}/.claude/cache/agents-inflight"

json=$(cat)

{
  IFS= read -r model
  IFS= read -r cur
  IFS= read -r proj
  IFS= read -r branch
  IFS= read -r ctx_rem
  IFS= read -r ctx_size
  IFS= read -r ctx_used
  IFS= read -r rl5
  IFS= read -r rl5_at
  IFS= read -r rl7
  IFS= read -r pr_num
  IFS= read -r pr_state
  IFS= read -r pr_kind
  IFS= read -r session
} < <(
  printf '%s' "$json" | jq -r '
    [ (.model.display_name // "?")
    , (.workspace.current_dir // .cwd // "")
    , (.workspace.project_dir // "")
    , (.worktree.branch // "")
    , (.context_window.remaining_percentage // -1)
    , (.context_window.context_window_size // 0)
    , ((.context_window.current_usage // {})
       | (.input_tokens // 0) + (.cache_creation_input_tokens // 0) + (.cache_read_input_tokens // 0))
    , (.rate_limits.five_hour.used_percentage // -1 | if . < 0 then . else 100 - . end | round)
    , (.rate_limits.five_hour.resets_at // 0)
    , (.rate_limits.seven_day.used_percentage // -1 | if . < 0 then . else 100 - . end | round)
    , (.pr.number // "")
    , (.pr.review_state // "")
    , (.pr.kind // "")
    , (.session_id // "")
    ] | .[]'
)

: "${model:=?}" "${cur:=}" "${proj:=}" "${branch:=}"
: "${ctx_rem:=-1}" "${ctx_size:=0}" "${ctx_used:=0}"
: "${rl5:=-1}" "${rl5_at:=0}" "${rl7:=-1}"
: "${pr_num:=}" "${pr_state:=}" "${pr_kind:=}" "${session:=}"

RESET=$'\033[0m'; DIM=$'\033[2m'
CYAN=$'\033[36m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RED=$'\033[31m'
MAGENTA=$'\033[35m'

segs=()

# --- 1. モデル ---------------------------------------------------------------
segs+=("${CYAN}${model}${RESET}")

# --- 2. ディレクトリ@ブランチ ------------------------------------------------
if [[ -n $proj && $cur == "$proj" ]]; then
  dir=${proj##*/}
elif [[ -n $proj && $cur == "$proj"/* ]]; then
  dir="${proj##*/}/${cur#"$proj"/}"
else
  dir=${cur/#$HOME/\~}
fi

# worktree.branch は Claude Code 管理の worktree にいるときだけ入る。通常の
# リポジトリでは git に聞く(symbolic-ref は .git/HEAD を読むだけなので安い)。
if [[ -z $branch && -n $cur ]]; then
  branch=$(git -C "$cur" symbolic-ref --quiet --short HEAD 2>/dev/null) \
    || branch=$(git -C "$cur" rev-parse --short HEAD 2>/dev/null) \
    || branch=""
fi
[[ -n $branch ]] && dir="${dir}${DIM}@${RESET}${branch}"
segs+=("$dir")

# --- 3. 文脈の残量 -----------------------------------------------------------
if ((ctx_rem < 0)); then
  # 初回リクエスト前は使用量が未確定
  segs+=("${DIM}ctx --${RESET}")
else
  if ((ctx_rem >= 50)); then color=$GREEN
  elif ((ctx_rem >= 20)); then color=$YELLOW
  else color=$RED
  fi
  ctx="${color}ctx ${ctx_rem}%${RESET}"
  if ((ctx_size > 0)); then
    left=$((ctx_size - ctx_used))
    ((left < 0)) && left=0
    ctx="${ctx} ${DIM}$((left / 1000))k${RESET}"
  fi
  segs+=("$ctx")
fi

# --- 4. レート制限 -----------------------------------------------------------
if ((rl5 >= 0)); then
  if ((rl5 >= 50)); then color=$GREEN
  elif ((rl5 >= 20)); then color=$YELLOW
  else color=$RED
  fi
  rl="${color}5h ${rl5}%${RESET}"
  if ((rl7 >= 0 && rl7 <= 50)); then
    ((rl7 >= 20)) && c7=$YELLOW || c7=$RED
    rl="${rl}${DIM}/${RESET}${c7}7d ${rl7}%${RESET}"
  fi
  if ((rl5_at > 0)); then
    at=$(date -r "$rl5_at" +%H:%M 2>/dev/null) || at=$(date -d "@${rl5_at}" +%H:%M 2>/dev/null) || at=""
    [[ -n $at ]] && rl="${rl} ${DIM}↻${at}${RESET}"
  fi
  segs+=("$rl")
fi

# --- 5. PR ------------------------------------------------------------------
if [[ -n $pr_num ]]; then
  # GitLab の merge request は ! 、それ以外(GitHub PR)は #
  [[ $pr_kind == mr ]] && mark="!" || mark="#"
  case $pr_state in
    approved)          glyph="${GREEN}✓${RESET}" ;;
    changes_requested) glyph="${RED}✗${RESET}" ;;
    pending)           glyph="${YELLOW}·${RESET}" ;;
    draft)             glyph="${DIM}◌${RESET}" ;;
    *)                 glyph="" ;;
  esac
  pr="${mark}${pr_num}"
  [[ -n $glyph ]] && pr="${pr} ${glyph}"
  segs+=("$pr")
fi

# --- 6. 実行中のサブエージェント ---------------------------------------------
if [[ -n $session && -d "${AGENT_STATE_ROOT}/${session}" ]]; then
  n=0; first=""
  for f in "${AGENT_STATE_ROOT}/${session}"/*; do
    [[ -f $f ]] || continue
    n=$((n + 1))
    [[ -n $first ]] || first=$(cat "$f" 2>/dev/null)
  done
  if ((n == 1)); then
    segs+=("${MAGENTA}⟳ ${first}${RESET}")
  elif ((n > 1)); then
    segs+=("${MAGENTA}⟳ ${first} +$((n - 1))${RESET}")
  fi
fi

# --- 出力 --------------------------------------------------------------------
out=""
for s in "${segs[@]}"; do
  [[ -n $out ]] && out="${out} ${DIM}|${RESET} "
  out="${out}${s}"
done
printf '%s' "$out"
