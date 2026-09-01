---
name: gcloud-reauth
description: gcloud / ADC の認証切れから復帰するスキル。「Reauthentication failed. cannot prompt during non-interactive execution.」「There was a problem refreshing your current auth tokens」「invalid_grant」「reauth related error (invalid_rapt)」「RefreshError」などのエラーが出たとき、または「gcloud の認証が切れた」「再認証して」「gcloud auth login して」「ADC が切れてる」などのトリガーで使用。gcloud / bq / gsutil / cloud-sql-proxy / BigQuery・GCS クライアントの実行が認証まわりで落ちたときは積極的に使用する。
---

# gcloud 認証切れからの復帰

セッション継続時間ポリシーにより認証は定期的に切れる。**復帰を速くすることだけに集中する。**

## 大原則

**Bash tool から `gcloud auth login` / `gcloud auth application-default login` を実行しない。**
Bash tool は非対話なので、ブラウザ同意を待って固まるか `cannot prompt during non-interactive execution` で失敗する。
再認証はユーザー自身のターミナルで走らせる。

## 手順

### 1. 認証状態を確認する

```bash
gcauth; echo "gcauth exit=$?"
```

`command not found`(exit 127)なら PATH に乗っていないので絶対パスで再試行する。

```bash
~/.local/bin/gcauth; echo "gcauth exit=$?"
```

`gcauth` は非対話環境を検出してログインを開始しないので、**この実行でブラウザが開くことはない**。確認だけして返る。
直近 60 分以内に確認済みなら gcloud を起動せず即 exit 0 するため、連続して呼んでも遅くならない。

### 2. 終了コードで分岐する

| exit | 意味 | やること |
| --- | --- | --- |
| 0 | 認証は生きている | **認証切れではない。** IAM 権限 / プロジェクト指定(`--project`, `CLOUDSDK_CORE_PROJECT`) / API 有効化 / リソース名の誤りを疑う方向へ切り替える |
| 2 | 認証切れ。非対話なのでログインできない | 3 へ |
| 127 | `gcauth` が無い | 4 へ |
| 1 | usage エラー / ログイン失敗 | 出力を読んで対処 |

### 3. exit 2 — ユーザーに再認証を依頼する

作業を止めて、こう伝える:

> gcloud の認証が切れています。プロンプトで `! GCAUTH_ALLOW_LOGIN=1 gcauth` を実行してください。ブラウザでの同意が終わったら続きをやります。

- `!` prefix はユーザー自身のセッションでコマンドを走らせる仕組みで、出力がそのまま会話に入る。
- **`GCAUTH_ALLOW_LOGIN=1` を省略しない。** `!` 経由でも Claude Code の環境変数(`CLAUDECODE`)と非 TTY の stdin を引き継ぐため、素の `! gcauth` は同じ exit 2 で止まってしまう。この変数がそのガードの明示的な上書きで、ログイン自体はブラウザ側で完結するので stdin は要らない。
- ブラウザが開かない・`!` でうまくいかない場合は、Claude Code の外の普通のターミナルで `gcauth` を実行してもらう(こちらは変数不要)。
- **自分で `gcloud auth login` を叩かない。** ユーザーの完了報告か `! GCAUTH_ALLOW_LOGIN=1 gcauth` の出力を待つ。
- 再認証が終わったら、**中断した作業をそのまま再開する**(最初からやり直さない)。

### 4. exit 127 — gcauth が無い

> `! gcloud auth login --update-adc` を実行してください。

`--update-adc` はユーザー認証情報と ADC をブラウザ 1 回でまとめて更新する。
(`--update-adc` 非対応の gcloud なら `! gcloud auth login` → `! gcloud auth application-default login` の 2 段)

## ADC だけ切れているケース

cloud-sql-proxy や python / go のクライアントライブラリは gcloud CLI を通らず ADC を直接読む。
そのため `gcloud` コマンドは通るのに `RefreshError` が出ることがある。`gcauth` は ADC も確認するので手順は同じ。

## 誤診しやすいポイント

- 認証切れは 401 / 403 だけでなく、`RefreshError` `invalid_grant` `invalid_rapt` のようにライブラリ側の例外として出る。IAM 権限不足と紛らわしいので、調査を広げる前にまず `gcauth` で切り分ける。
- gcloud に依存する作業(ログ調査・DB 調査・デプロイなど)の途中で突然落ちたら、まず認証切れを疑う。
