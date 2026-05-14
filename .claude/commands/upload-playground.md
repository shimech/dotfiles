---
allowed-tools: Bash
argument-hint: <file>...
description: gs://reiwatravel-dev/members/kiyo/ にファイルをアップロードし、閲覧URLを返す
---

# /upload-playground

ローカルのファイルを `gs://reiwatravel-dev/members/kiyo/`
（GCP プロジェクト: `reiwatravel-playground`）にアップロードし、
カスタムドメイン経由の閲覧 URL
（`https://dev-storage.newt-dev.net/reiwatravel-dev/members/kiyo/<file>`）
をユーザーに返す。

実体は `bin/upload-playground`（`~/.local/bin/upload-playground` に symlink 済み）。

## 入力

`$ARGUMENTS` には 1 個以上のファイルパスがスペース区切りで入る。
ディレクトリは非対応。同名オブジェクトは上書きされる。

## 手順

1. `$ARGUMENTS` が空の場合は、対象ファイルを指定するようユーザーに促して終了する。
2. 各パスがローカルに存在する通常ファイルであることを確認する。
   いずれかが存在しない、またはディレクトリだった場合は、その旨を伝えて中断する。
3. 同名オブジェクトを上書きする可能性があるため、`gcloud storage ls
   gs://reiwatravel-dev/members/kiyo/<basename>` で衝突を事前にチェックし、
   既存オブジェクトがあればユーザーに上書きの可否を確認する。
4. 問題がなければ、次のコマンドを 1 回だけ実行する（複数ファイルはまとめて渡す）:

   ```
   upload-playground <file>...
   ```

5. 標準出力に出た URL を、入力順にユーザーに見せる。
   gcloud のエラーが標準エラーに出た場合は、原因と対処（多くは
   `gcloud auth login` か `gcloud config set project reiwatravel-playground`）
   を添えて報告する。

## 注意

- 閲覧 URL は `dev-storage.newt-dev.net` 経由。アクセス権限の前提は
  バケット側のポリシー次第なので、社外共有の前にユーザーに確認すること。
- `gcloud` 未認証時は実行前に `gcloud auth login` を促すこと。
