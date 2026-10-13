---
name: upload
description: 成果物（HTML / PDF / 画像）を社内 GCS メンバーワークスペースへアップする自分用ラッパー。work-agent の upload-files（公開前監査 → アップ → URL 共有）をそのまま使い、前後に 2 つを足す ── (1) 図解メイン・文字少なめへの整形ゲート、(2) 自分のアップロード索引ページを毎回最新化。「アップして」「GCSにあげて」「メンバーにアップ」「成果物を共有して」「これ配信して」「publish」「upload」など成果物をアップ・共有する依頼では、upload-files を直接呼ばずに必ずこちらを使う。
argument-hint: "アップするファイルのパス（省略時は対象を確認）"
---

# Upload（upload-files ラッパー）

```
対象確定 → ① 図解ゲート → ② upload-files に委譲 → ③ 索引を最新化 → 報告
            (追加)          (既存そのまま)          (追加)
```

監査・アップ・URL 共有の手順は upload-files が正。**ここで再実装しない。** このスキルが持つのは ① と ③ だけ。

## ① 図解ゲート（HTML のみ）

成果物をこれから作る・直すときも、この原則で書く。

### 原則

- **1 節 = 1 図。** 図が主役で、文章は図の補助。
- **地の文は 1 節 3 行まで。** 言いたいことは見出し・図のラベル・`<figcaption>` に乗せる。
- **情報量は減らさず、文字数を減らす。** 文章を消して情報が落ちるなら、図のラベルや注記に移す。
- 段落を書きたくなったら、内容に合う図に変える:

| 内容 | 図 |
|---|---|
| 手順・流れ・分岐 | フローチャート（矢印つきボックス） |
| 比較・選択肢 | 比較表 / 2 軸マトリクス |
| 構造・関係・依存 | ボックス図 / ツリー |
| 数値・推移・内訳 | グラフ |
| 時系列・計画 | タイムライン / ガント |
| 原因・論点の分解 | ロジックツリー |

### 実装

- **inline SVG か HTML+CSS の図を第一選択。** 単体 HTML で崩れず、PDF 化にも強い。
- Mermaid を使うなら CDN の版を固定して `<pre class="mermaid">` で書く（`mermaid@latest` 等の浮動版は使わない）。
- 相対参照の画像は使わない（アップ後 404 になる。upload-files の監査でも WARN）。
- 色・フォントは upload-files 側のデザイン準拠（NEWT パターン A）に従う。図のラベルも同じトークン。

### 監査

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/audit_visual.py <file.html>...
```

- `WARN` → 指摘された節・段落を図に組み替えて再実行。`PASS` まで回す。
- 文章のまま残す必要があるもの（規約・契約文言・正確さが要る手順など）は、理由をユーザーに 1 行で伝えて続行してよい。
- PDF・画像は対象外。PDF の元 HTML が手元にあれば、そちらを監査してから再出力する。

## ② upload-files に委譲

- `Skill` で upload-files（work-agent プラグイン。スキル一覧に出ている名前で呼ぶ）を起動し、対象パスを args に渡す。
- 監査・修正・アップ・URL 共有は向こうの手順に**完全に**従う。
- 各ファイルについて受け取るもの: `fileUrl` / `folderName` / `path` / `scope`。
- upload-files が中止（BLOCK）したファイルは索引に載せない。
- upload-files 本文の MCP ツール名（`mcp__plugin_reiwatravel-mcp_newt-agent__*`）が無い環境では、`mcp__claude_ai_ReiwaTravel_MCP__*` の同名ツールを使う。

## ③ 索引を最新化

索引ページ: `https://dev-storage.newt-dev.net/reiwatravel-dev/members/shuntaro.shimizu/_index/index.html`

manifest JSON を埋め込んだ単体 HTML。**デザインは `template/index.html` が正、データは公開中ページの manifest が正。**
アップが 1 件でも成功したら毎回やる。複数ファイルは 1 回の更新にまとめる。`$WORK` はスクラッチパッド（無ければ `mktemp -d`）。

1. **現行ページを取る。** `gcs-download-member-file(fileUrl=索引ページ)` → `curl -sS -o $WORK/current.html "<downloadUrl>" -w '%{http_code}'`（外部ネットワークなので `dangerouslyDisableSandbox: true`）。
   - `200` → 次へ
   - `404` → 初回扱い。次の手順で `--current` を省く
   - それ以外 → **索引更新を中止して報告する。** 空の manifest で上書きしない
2. **entry を作る**（ファイルごと）。
   - `url` / `folder` / `path` / `scope`: upload 結果そのまま
   - `title`: HTML は `<title>`。無ければ内容から 20 字程度で付ける。UUID のファイル名をそのまま使わない
   - `summary`: 1 文・60 字以内。何が分かる成果物か
   - `tags`: 2〜4 個。あとで検索に使う語（プロジェクト名・テーマ）
   - title / summary / tags に顧客 PII・シークレットを書かない
3. **生成する。**

   ```bash
   python3 ${CLAUDE_SKILL_DIR}/scripts/update_index.py \
     --current $WORK/current.html --out $WORK/index.html \
     --entry '{"url":"...","folder":"...","path":"...","scope":"member","title":"...","summary":"...","tags":["..."]}'
   ```

   exit 2 は安全装置（manifest 破損・件数減少・テンプレート不備）。上書きせず原因を報告する。
4. **アップする。** `gcs-upload-member-file(folderName="_index", path="index.html", scope="member")` → 返った `headers` を全部付けて PUT → `200` を確認。
   索引は自前のテンプレートから生成したページなので upload-files は通さない。
5. 索引だけ失敗しても、本体のアップは成功のまま扱う。索引が失敗したことを明記する。

## 報告（3〜6 行）

- 各 `fileUrl`（ファイル名まで）
- 索引ページの URL と「N 件（追加 A / 更新 U）」
- 図解ゲートの結果（PASS / 図に組み替えた節 / 文章のまま残したもの）

## 落とし穴

- **現行ページを取れないまま生成すると全件消える。** `404` 以外の失敗では更新しない。
- **索引ページを手で直さない。** デザインを変えるときは `template/index.html` を直す。次のアップで反映される（すぐ反映したいときは entry なしで ③ を回す）。
- 署名 URL は 15 分で失効する。取得から PUT まで間が空いたら取り直す。
- `scope: "temporary"` と `_index` 自身は索引に載らない（スクリプトが落とす）。
