---
name: hdrmux
description: herdr のワークスペース(space)を hdrmux のプロジェクト定義から個別に起動・停止するスキル。herdr-launch のコールドスタートで自動起動するのは `autostart: true` のプロジェクト(既定は workspace だけ)なので、それ以外は必要になったときにこのスキルで立ち上げる。「NeMS 起動して」「newt の space 開いて」「dataform のワークスペース立ち上げて」「hdrmux で sdd 起動」「〇〇の space 閉じて」「hdrmux のプロジェクト一覧」「〇〇を自動起動にして」などのトリガーで使う。
---

# hdrmux — herdr のワークスペースを個別に起動する

`hdrmux` は dotfiles の `bin/hdrmux`(`~/.local/bin/hdrmux`)。tmuxinator 形式の YAML
(`~/.config/hdrmux/<project>.yml`)を読んで、実行中の herdr に workspace / tab / pane を組み立てる。

## 前提

- herdr の中で動いていること。ペイン内なら `HERDR_ENV=1` と `HERDR_SOCKET_PATH` が自動で入る。
  外から呼ぶときは `export HERDR_SOCKET_PATH=~/.config/herdr/sessions/main/herdr.sock`。
- `herdr status` が `status: running` でなければ起動できない。そのときはユーザーに伝えて止める。

## 手順

1. **プロジェクトを決める**: `hdrmux list` で一覧を出し、ユーザーの言葉と照合する
   (大文字小文字は区別しない。`nems` → `NeMS`)。
   - 候補が 1 つに絞れないときだけ AskUserQuestion で聞く。
   - 一致が無ければ一覧を示して止める。勝手に新規プロジェクトを作らない。
2. **起動する**: `hdrmux start <project>`。
   - 同名(yml の `name:`)のワークスペースが既にあれば何もせず `already running: ...` を出して 0 で終わる。
     起動済みかを事前に調べる必要は無い。
   - 起動すると herdr の表示が新しいワークスペースに切り替わる(`--focus`)。
   - 組み立て内容だけ見たいときは `hdrmux debug <project>`(何も実行しない)。
3. **報告する**: stderr の最終行(`done: workspace '<name>'` か `already running: ...`)を 1 行で伝える。

## 停止

`hdrmux stop <project>` は同名ワークスペースを閉じ、中のペイン(動いている Claude も)を終了させる。

- ユーザーが閉じるよう明示したときだけ実行する。
- 対象が自分のいるワークスペース(`herdr workspace list` で label が一致し、
  `workspace_id` が `$HERDR_WORKSPACE_ID` と同じ)なら、このセッションも終わる。実行前にそう伝えて確認する。

## 自動起動の設定(autostart)

herdr-launch のコールドスタート(PC 再起動後の最初の Ghostty)で作るのは
`hdrmux list --autostart` に出るプロジェクトだけ。切り替えは yml のトップレベルに書く。

```yaml
name: NeMS
autostart: true   # 省略時は false
```

- yml は `~/.config/hdrmux/` にあり、実体は dotfiles の `.config/hdrmux/`。
  `*.yml` は gitignore されているのでコミット対象ではない。
- `hdrmux new` / `hdrmux edit` は `$EDITOR` を開く対話コマンドなので AI からは使わない。yml を直接編集する。
