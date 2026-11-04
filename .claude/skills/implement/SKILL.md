---
name: implement
description: 実装を新しい worktree セッションに引き渡す。main（primary checkout）のセッションで `/implement <やりたいこと>` と呼ぶと、`wt` で worktree を切り、そこで起動した新しい Claude セッションに実装依頼をメッセージで送って終わる。以降の実装と人間とのやりとりは新しいセッションが持ち、呼び出し元のセッションはもう何もしない。ユーザーが `/implement` を明示したときだけ使う。
argument-hint: "[--branch <name>] [--from <base>] <やりたいこと>"
disable-model-invocation: true
---

# /implement — worktree セッションへの実装引き渡し

このセッション（main で開いている側）は**段取りだけ**をする。コードは書かないし、実装のための調査もしない。
worktree を切り、新しいセッションに自己完結した依頼を送ったら終わり。

## 前提

- worktree は `wt`（dotfiles の `bin/wt`）で作る。新しい Claude セッションを起動するのは、各リポジトリの
  `.worktreerc` にある `wt_attach`（例: herdr の workspace で `claude` を起動）。`/implement` 自身はセッションを起動しない。
- 新しいセッションはこの会話の文脈を**一切持たない**。

## 手順

### 1. 引数を読む

`$ARGUMENTS` から次を取り出す。

- `--branch <name>`: ブランチ名。無ければ依頼内容から `<type>/<kebab-case の短い英語要約>` を作る
  （type は feat / fix / refactor / chore / docs / test）。
- `--from <base>`: ベース ref。無ければ現在の HEAD。
- 残り: やりたいこと。空で、会話からも何を実装するか読み取れなければ、それだけをユーザーに聞く。

`git branch --show-current` が既定ブランチでなければ、「ベースは <現在のブランチ> の HEAD になる」と一言添えて続ける。
同名のブランチが既にある（`git show-ref --verify --quiet refs/heads/<branch>`）なら、別名にするか既存ブランチで続けるかをユーザーに確認する。

### 2. 依頼文を作る

新しいセッションがこれだけを読んで着手できるよう、**自己完結**させる。

- この会話で決まったこと（方針、設計判断、退けた案、制約）を要約して入れる。会話に無いことは足さない。
- ファイルやドキュメントは**パスや URL を文字列で**書く（`@パス` は受信側で添付されない）。
- 1 行目だけで用件が分かるようにする（受信側では 1 行目がプレビューになる）。

```
実装依頼: <何をするかを 1 行で>

worktree: <path> / branch: <branch> / base: <base>
依頼元のセッションは以降何もしません。実装・検証・コミットや PR の判断・人間とのやりとりまで、このセッションで完結させてください。依頼元への報告は不要です。

## やること
## 背景・決まっていること
## 参考
## 完了の目安
```

中身の無い節は消す。

### 3. worktree を作る

Bash で `wt <branch> [--from <base>]` を実行する（`wt_create` で依存の install などが走るので、timeout は 600000）。

- 失敗したら、ログの要点をユーザーに示して止まる。
- worktree のパスは `git worktree list --porcelain` の出力で、`branch refs/heads/<branch>` 行の直前にある `worktree` 行から取る。

### 4. 新しいセッションの起動を待つ

```sh
bash ~/.claude/skills/implement/wait-session.sh <worktree-path> 90
```

`<worktree-path>` を cwd に持つ Claude セッションが `~/.claude/sessions` に登録されるまで待ち、`<名前の接頭辞>\t<sessionId>` を出力する。

timeout（exit 1）したら、そのリポジトリの `wt_attach` が Claude を起動していない（または herdr の外で実行した）。
依頼文を scratchpad に保存し、「<path> で `claude` を起動したら知らせてください。依頼を送ります」とユーザーに伝えて turn を終える。
知らせが来たら手順 4 からやり直す。

### 5. 依頼を送る

`ListAgents` の Peer sessions から、名前が手順 4 の接頭辞（worktree ディレクトリ名の先頭 40 文字）で始まる行を探す。
複数あれば、いちばん最近 started したものを `name [ref]` の形で指定する。

`SendMessage` で依頼文を送る。`notify_when_idle` は付けない（待たない）。

相手の permission mode がこのセッションと違うと、メッセージは相手側で人間の承認待ちになる。
delivery notice でそう返ってきたら、「新しいセッションでメッセージを承認してください」とユーザーに伝える。

### 6. 終わる

ユーザーに 2〜3 行で、branch、worktree のパス、送り先のセッション名を伝え、turn を終える。

以降、このタスクについては何もしない（進捗を聞かない、`ListAgents` を見に行かない）。
新しいセッションから何か届いても依頼の中身には関わらず、「そちらのセッションで人間と進めてください」とだけ返す。
