#!/usr/bin/env bash
# gh の stderr に出る案内文（gh event listen の hint）が PR / Issue の本文やコメントに混ざるのを止める。
# PreToolUse(Bash)。対象: gh pr|issue create|edit|comment|review、gh api。
set -u
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
[ -z "$cmd" ] && exit 0
printf '%s' "$cmd" | grep -qE 'gh +((pr|issue) +(create|edit|comment|review)|api)( |$)' || exit 0

text="$cmd"
# --body-file / -F / --input で渡したファイルの中身も見る（body=@file 形式を含む）
while IFS= read -r tok; do
  f=${tok#*[ =]}
  f=${f#\"}; f=${f%\"}; f=${f#\'}; f=${f%\'}
  f=${f#*=@}; f=${f#@}
  [ -f "$f" ] && text="$text
$(cat "$f")"
done < <(printf '%s' "$cmd" | grep -oE "(--body-file|--input|-F|-f)[ =](\"[^\"]+\"|'[^']+'|[^ ]+)")

if printf '%s' "$text" | grep -qE 'gh event listen --resource|hint: if you need to wait for this pull request'; then
  jq -n '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"本文に gh の案内文（gh event listen の hint）が混ざっています。gh の出力を書き戻すときは 2>/dev/null で stderr を捨ててから、本文から案内文を取り除いてやり直してください。"}}'
fi
exit 0
