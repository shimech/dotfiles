---
name: pr-monitor
description: PRのレビューコメントに一通り対応しつつ、CIがグリーンになるまで監視するスキル。ci-monitor と pr-feedback を統合する。レビューコメント対応はワンパス（その時点で溜まっている未対応コメントに対応）で、継続監視するのは CI のみ。「PR見ておいて」「PRをgreenにして」「pr monitor」「PR面倒見て」「CI通るまで＆コメント対応」などのトリガーで使用。PRのマージ準備をまとめて任せたい場面では積極的に使用する。
---

# PR Monitor

PR を「その時点のレビューコメント対応済み」かつ「CI グリーン」まで持っていくスキル。

レビューコメントをずっと polling し続けるのは負荷が高いので、コメント対応はワンパス。継続監視のループは CI 側で回す。

## ワークフロー

1. **pr-feedback をワンパス実行（初回）**
   Skillツールで `pr-feedback` を呼び出し、現時点の未対応コメントに対応する。
   - 対応するコードがある場合はコミットまで行う（push はまだしなくてよい。次のCI確認時にまとめて push でも可）
   - **コミット粒度は「1 review 1 commit」**。pr-feedback 既定の「1 コメント 1 コミット」をここでは集約する（同じ `review_id` の指摘は 1 コミットにまとめる）
   - **人間コメントには返信しない**（pr-feedback の絶対ルールを再徹底）。bot コメントへの返信は pr-feedback の既定どおり許容

2. **ci-monitor で CI グリーンまで監視**
   Skillツールで `ci-monitor` を呼び出し、最新 CI が success になるまで面倒を見る。
   - 失敗 → 修正 → push → 再監視 のループは ci-monitor に任せる
   - 1 のコメント対応によるコミットがあれば、ここで push されて新しい CI run が走る

3. **pr-feedback をワンパス実行（最終確認）**
   CI green 到達時点でもう一度 `pr-feedback` を呼び、CI 完走中に届いたコメントを拾う。
   - 新しい対応コミットが発生したら 2 に戻る（新しい CI run を監視）
   - 新しい未対応コメントがなければ 4 へ
   - 1 と同じく「**1 review 1 commit**」「**人間コメントには返信しない**」を遵守

この「CI 完走 → コメント最終確認 → 対応があれば CI 再監視」のループでクローズする。ただし CI 完走中ずっと pr-feedback を polling することはしない（負荷が高いので）。

4. **PR description の最新化**
   1〜3 の過程で積まれたコミットによって PR 本文と実体が乖離している場合に、description を最新化する。
   - `gh pr view --json title,body,baseRefName` で現在の description とベースブランチを取得
   - `git log <base>..HEAD --oneline` と `git diff <base>...HEAD` で初回 PR 作成以降に増えた差分を確認
   - 当初の Summary / 目的 / Test plan セクションは原則保持し、追加された変更（レビュー対応・CI 修正・仕様変更）を該当セクションに追記または更新する
   - 説明と実装が大きくズレている場合は本文を再構成してよい。ただし元の意図やレビュアー向けの注意書きは残す
   - `gh pr edit <pr> --body "<updated>"` で反映（body は HEREDOC で渡す）
   - 変更がほぼ無く description がそのままで正確なら、no-op で終わってよい（無意味な編集はしない）

## 完了条件

- 最新の CI が success
- かつ最終確認時点で未対応コメントなし
- かつ PR description が現状の変更内容と整合している（または元のままで十分正確）

あとからさらに新しいコメントが届いても、このスキルでは追従しない（追従したい場合はユーザーが再実行）。

## 各サブスキルとの役割分担

### pr-feedback に任せること（ワンパス／pr-monitor からのオーバーライドあり）
- レビューコメント（インライン／通常）の取得
- 未対応コメントの整理・対応案提示
- 修正のコミット
- bot コメントへの返信

> **pr-monitor からのオーバーライド**:
> - **コミット粒度**: 1 review 1 commit（pr-feedback 既定の「1 コメント 1 コミット」を上書きし、`review_id` 単位に集約）
> - **人間返信**: 一切しない（pr-feedback の絶対ルールをそのまま再徹底）
> - **bot 返信**: pr-feedback 既定どおり許容

### ci-monitor に任せること（継続）
- CI ステータスの取得と判定
- 失敗原因の分析・修正・push
- 実行中のポーリング
- success まで継続監視
- **1 サイクル（失敗検知 → 修正 → push）= 1 コミット**を徹底

### pr-monitor 自身が担うこと
- 上記 2 つを束ねるオーケストレーション
- 最終ステップでの PR description 最新化（`gh pr edit`）
  - サブスキルでは行わない。修正がすべて確定した後にまとめて反映する

## 引数の扱い

`$ARGUMENTS` は各サブスキルが解釈する。pr-monitor 自体では解釈せず、そのまま pr-feedback / ci-monitor に渡す（例: `--branch`, `--repo` 指定）。

## 注意事項

- pr-monitor 配下では修正コミットの粒度を以下に統一する（各サブスキル単独利用時の既定とは異なる場合がある）:
  - pr-feedback パス: **1 review 1 commit**（`review_id` 単位に集約）
  - ci-monitor パス: **1 CI サイクル 1 コミット**（失敗検知 → 修正 → push の単位）
- レビューコメントへの返信ポリシー: **人間には返信しない**（pr-feedback 絶対ルール）。bot へは pr-feedback 既定どおり返信可
- コミットメッセージには必ず `Co-Authored-By: Claude <noreply@anthropic.com>`
  署名を含める（pr-feedback / ci-monitor 側でも徹底。例外なし）
- 同じ CI が 3 回以上失敗、または同じコメントで判断に迷う場合は、ユーザーに状況を説明して指示を仰ぐ
- ワンパス対応中にユーザーが「コメント再チェック」を求めた場合は、再度 pr-feedback を呼び出す
