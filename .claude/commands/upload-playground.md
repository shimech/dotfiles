---
allowed-tools: Bash, mcp__claude_ai_ReiwaTravel_MCP__gcs-upload-member-file
argument-hint: <file>...
description: ファイルを members/shuntaro.shimizu/ にアップロードし閲覧URLを返す（HTMLはReiwaTravel MCP、それ以外はbash版）
---

# /upload-playground

ローカルのファイルを `gs://reiwatravel-dev/members/shuntaro.shimizu/` にアップロードし、
カスタムドメイン経由の閲覧 URL
（`https://dev-storage.newt-dev.net/reiwatravel-dev/members/shuntaro.shimizu/...`）
をユーザーに返す。

ファイルの種類で経路を**使い分ける**:

- **HTML（`.html` / `.htm`）** → ReiwaTravel MCP の `gcs-upload-member-file` ツール
- **それ以外（画像・PDF・任意ファイル）** → bash 版 `bin/upload-playground`（`gcloud` で GCS に直接アップロード。`~/.local/bin/upload-playground` に symlink 済み）

どちらも保存先は `members/shuntaro.shimizu/` 配下。MCP 経由はさらに `folderName`
のサブフォルダにネストし、bash 版はプレフィックス直下に basename で置く。

## 入力

`$ARGUMENTS` には 1 個以上のローカルファイルパスがスペース区切りで入る。
ディレクトリは非対応。同名オブジェクトは上書きされる。

## 手順

1. `$ARGUMENTS` が空の場合は、対象ファイルを指定するようユーザーに促して終了する。
2. 各パスがローカルに存在する通常ファイルであることを確認する。
   存在しない・ディレクトリの場合はその旨を伝えて中断する。
3. 拡張子で 2 グループに振り分ける:
   - `.html` / `.htm` → **MCP 経路**
   - それ以外 → **bash 経路**

### MCP 経路（HTML）

`gcs-upload-member-file` は HTML ページ専用。保存先 `members/shuntaro.shimizu/` は
ReiwaTravel MCP の認証ユーザー（`shuntaro.shimizu@reiwatravel.co.jp`）から自動で決まる。

4a. 各 HTML の中身を読み、CSS が `<style>`・JS が `<script>` にインラインされているか、
    画像が絶対 URL かを確認する。ローカルアセットを相対参照している場合は閲覧時に
    表示されない旨を伝え、インライン化してから上げるか確認する。
5a. 各ファイルについて `gcs-upload-member-file` を呼ぶ:
    - `content`: 読み込んだ HTML 文字列
    - `path`: ファイルの basename（例: `index.html`）
    - `folderName`: 複数ファイルを 1 フォルダにまとめる場合は同じ名前を全件に渡す。
      既存ページを更新する場合は、その時のフォルダ名を渡すと上書きされる。

### bash 経路（HTML 以外）

6b. HTML 以外のファイルはまとめて 1 回だけ次のコマンドを実行する:

    ```
    upload-playground <file>...
    ```

7b. 標準出力に出た URL を控える。gcloud のエラーが標準エラーに出た場合は、原因と対処
    （多くは `gcloud auth login` か `gcloud config set project reiwatravel-playground`）
    を添えて報告する。

### 結果の提示

8. MCP 経路・bash 経路で得た URL を、**入力順**にまとめてユーザーに見せる。

## 注意

- 閲覧 URL は `dev-storage.newt-dev.net` 経由。アクセス権限の前提はバケット側の
  ポリシー次第なので、社外共有の前にユーザーに確認すること。
- MCP 経路は ReiwaTravel MCP が未接続/未認証だと呼び出せない。その場合は `/mcp` で
  `claude.ai ReiwaTravel MCP` に接続・認証するよう促すこと。
- bash 経路は `gcloud` 未認証時に失敗する。実行前に `gcloud auth login` を促すこと。
