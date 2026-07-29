# 委譲ルーティング

メイン(Opus)の持ち場は**設計・判断・レビュー・統合**。調査・機械作業・ログ読解を自分でやらない。

## 委譲の閾値

| 条件 | 委譲先 | 実効 model |
|---|---|---|
| Read/Grep/Glob が3回以上必要なローカル調査 | `explorer` | sonnet |
| 2ファイル以上の機械的編集・横断リネーム・定型移行 | `implementer` | sonnet |
| 設計トレードオフ判断、または原因未特定のバグ調査を伴う実装 | `heavy-implementer` | opus |
| test / lint / typecheck / build の実行と失敗要点の抽出 | `test-runner` | haiku |
| Slack / Notion / Drive / Gmail / GitHub / Web の読み取り | `researcher` | sonnet |
| 計画立案のみ(実装しない) | `Plan` | 継承 |

**built-in の `Explore` と `general-purpose` は使わない。** どちらもメインのモデルを継承するため、
調査や汎用作業が Opus で走る。ローカル調査は `explorer` を使う。

## メインが自分でやってはいけないもの

- **検証コマンドの実行と失敗ログの読解** → `test-runner`。大量のログをメインの文脈に流し込まない。
- **外部ソースの生テキスト取得** → `researcher`。スレッド全文・ページ全文をメインに入れない。
- **複数ファイルにまたがる原因調査** → `explorer` で場所を特定し、修正は `implementer` / `heavy-implementer` に渡す。

逆に、自明な1行修正・単一ファイルの確認・`git status` 程度はメインが直接やる。
委譲の往復コストに見合わない小さい作業は委譲しない。

## モデルの明示

`Agent` を呼ぶとき、frontmatter に `model:` を持たない agent(built-in や `gsdd-*`)は
`model` を必ず明示する。未指定はメイン継承(= Opus)になるため、`routing-gate.sh` が deny する。

独立した作業を複数投げるときは、1メッセージに複数の tool use を入れて並列実行する。
