---
name: routing-review
description: サブエージェントへの委譲ログ(と必要なら会話 transcript)を読み、「そのタスクに適切な agent / model を使ったか」を安いモデルで事後判定して要約するスキル。誤委譲(タスクに対して過剰/過少なモデル)と、委譲すべきだったのにメインが自分でやった重い作業を洗い出す。「ルーティング見直して」「委譲は適切だった?」「モデル配分チェック」「routing-review」「どのagent使うべきだったか」などのトリガーで使う。
---

# routing-review — 委譲ルーティングの事後レビュー

サブエージェントの委譲が「タスクに合ったレベルのモデル」で行われたかを、記録から事後にまとめて検査する。**記録は無料で貯まり、判定はこのスキル実行時だけ**(安い Haiku で行う)という前提の運用。

## 前提となるデータ源

1. **委譲ログ** `~/.claude/logs/delegations.jsonl` — `delegation-log.sh`(PreToolUse[Agent] フック)が各委譲を1行 JSON で追記したもの。フィールド: `ts, session, cwd, tool, agent, model_override, background, desc, prompt_head`。
2. **会話 transcript**(任意・深い解析用) — `~/.claude/projects/<プロジェクトパスをサニタイズした名前>/<session-id>.jsonl`。メインが**委譲せず自分でやった重い作業**を見るのに使う(ログには委譲しか残らないため)。

## 判定の基準(ルーティング表)

実効モデルは `agent` から解決する。ユーザー定義 agent は `~/.claude/agents/<agent>.md` の frontmatter `model:` を Read で確認。主な既定:

| agent | 実効 model | 適切なタスク |
|---|---|---|
| `explorer` | sonnet | ローカルのコード調査(修正しない) |
| `implementer` | sonnet | 仕様確定の実装・機械的編集(多ファイルでも機械的なら) |
| `heavy-implementer` | opus | 設計判断/原因調査を伴う難実装・デバッグ |
| `researcher` | sonnet | Slack/Notion/Drive/Gmail/GitHub/Web の読み取り→要約 |
| `test-runner` | haiku | テスト/lint/build の実行と合否要約(修正はしない) |
| `Plan`(built-in) | メイン継承 | 計画立案のみ(実装しない) |
| `Explore` / `general-purpose`(built-in) | **禁止** | メイン継承(Opus)になるため `routing-gate.sh` が deny する |
| メイン | opus(既定) | 設計・判断・レビュー・統合、自明な小編集 |

`routing-gate.sh`(PreToolUse[Agent])が「frontmatter に `model:` を持たない agent への
model 未指定の委譲」を deny するため、**過剰(継承による Opus 実行)は原則ここで止まっている**。
レビュー時は、ゲートをすり抜けた誤委譲 ── 明示的に `model: "opus"` を渡したが不要だったもの、
役割違い、そして非委譲 ── に重点を置く。

**誤委譲の型:**
- **過剰(overkill)**: 機械的で確定したタスクを heavy-implementer(opus)や `model: "opus"` を明示した agent に投げている → explorer / implementer(sonnet)/ test-runner(haiku)で足りた。
- **過少(underpowered)**: 設計判断や原因調査が要るタスクを implementer(sonnet)/test-runner(haiku)に投げ、往復や失敗が発生している → heavy-implementer(opus)が適切。
- **役割違い**: 外部読み取りを実装系に、コード修正を test-runner(不可能)に、等。
- **非委譲(最重要)**: メインが自分で複数ファイルの実装や原因調査を長々やっている → 本来 implementer/heavy-implementer に委譲すべき(＝一番高い Opus で手を動かしている)。

## 手順

1. **範囲を決める**: 引数があればそれに従う(例: 「今日」「このセッション」「直近50件」)。無ければ**直近のログ全件**を対象にし、件数と期間を最初に述べる。
2. **ログを読む**: `delegations.jsonl` を tail/jq で読み、対象エントリを取り出す。空・不在なら「まだ委譲が記録されていない」と伝えて終了(フック導入直後はここ)。
3. **実効モデルを解決**: 各 `agent` の frontmatter を Read して model を確定(built-in はメイン継承)。`model_override` があればそちらが優先。
4. **委譲の妥当性を判定(安く)**: エントリをまとめて **Haiku のサブエージェント**に渡す(`Agent` ツール, `model: haiku`)。上のルーティング表と誤委譲の型を判定基準として渡し、各エントリを `{verdict: optimal|overkill|underpowered|role-mismatch, ideal_agent, reason}` で返させる。生ログ全文は貼らせず要点だけ返させる。判定器自身の spawn もログに載る点は無視してよい(desc に "routing-review judge" と付けて後で除外可能)。
5. **非委譲の検査(任意・深い)**: ユーザーが「メインがやりすぎた作業も見て」と求めた場合、または既定で軽く行う場合は、対象セッションの transcript(`~/.claude/projects/.../*.jsonl`)を Haiku サブエージェントに渡し、「Agent 委譲を挟まずにメインが複数ファイルの Edit/Write や原因調査を続けた区間」を抽出させ、`{span, what, should_have_used}` で返させる。大きい transcript は範囲(直近のみ)を絞る。
6. **サマリを出す**:
   - **集計**: 委譲件数、agent 別内訳、optimal / overkill / underpowered / role-mismatch の件数。
   - **要修正リスト**: 誤委譲を重い順に(型・実際の agent/model → 推奨 agent/model → 理由)。
   - **非委譲フラグ**(検査した場合): メインがやっていた重い作業と、本来の委譲先。
   - **一言の傾向と提案**: 例「機械的な多ファイル編集を Opus メインで処理する傾向。implementer への委譲を増やすと安くなる」。

## 原則

- **判定は Haiku に寄せる**。メイン(Opus)は基準の提示と最終要約だけ担う(このスキル自体がコスト最適化の実演)。
- **ブロックも自動修正もしない**。あくまで可視化と提案。適用するかは人間が決める。
- 断定できないものは「判断保留」に分け、無理に赤黒つけない。
