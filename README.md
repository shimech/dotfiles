# dotfiles

macOS で使っている開発環境の設定ファイルです。シェル、エディタ、ターミナル、Claude Code の設定と自作コマンドをまとめています。

## セットアップ

```sh
git clone https://github.com/shimech/dotfiles.git
cd dotfiles
make setup
```

`make setup` は `scripts/setup.sh` を実行し、次の 2 つを行います。

1. `Brewfile` のパッケージを Homebrew で入れる
2. このリポジトリのファイルを、ホームディレクトリの所定の場所へシンボリックリンクで張る

リンクなので、リポジトリ側を編集すればそのまま反映されます。

## 中身

| パス | 内容 | リンク先 |
|---|---|---|
| `.zshrc` `.zprofile` `.zpreztorc` など | zsh（Prezto） | `~/` |
| `.tmux.conf` | tmux | `~/` |
| `.vimrc` `.vim/` | Vim | `~/` |
| `.config/nvim/` | Neovim | `~/.config/nvim` |
| `.config/ghostty/` | Ghostty | `~/.config/ghostty` |
| `.config/herdr/` | herdr | `~/.config/herdr` |
| `.config/hdrmux/` `.config/tmuxinator/` | ワークスペースのレイアウト定義 | `~/.config/` |
| `.config/git/` | git の設定とグローバル ignore | `~/.config/git` |
| `.config/codex/` | Codex の設定（管理するキーだけ `~/.codex/config.toml` にマージ） | — |
| `.claude/` | Claude Code の設定 | `~/.claude/` |
| `bin/` | 自作コマンド | `~/.local/bin` |
| `Library/LaunchAgents/` | 常駐ジョブ（caffeinate でスリープを防ぐ） | `~/Library/LaunchAgents` |
| `Brewfile` | Homebrew で入れるパッケージ | — |

## 自作コマンド（`bin/`）

| コマンド | 用途 |
|---|---|
| `wt` | git worktree を作る・入る・片付ける。リポジトリごとの `.worktreerc` でフックを足せる |
| `hdrmux` | tmuxinator 風の YAML から herdr のワークスペースを組み立てる |
| `herdr-launch` | Ghostty の起動時に、常駐する herdr セッションへつなぐ |
| `gh-prrev` | 自分がレビュアーになっている PR を一覧から選んで開く |
| `gcauth` | gcloud の認証が切れているときだけ再ログインする |
| `latest` | Homebrew などのパッケージをまとめて更新する |
| `k1y0mar0` | 「k1y0mar0」の文字をアスキーアートで表示する |

## Claude Code

`.claude/` の中身は `~/.claude/` からリンクされます。CLAUDE.md とスキルは Codex とも共有しています。

- `CLAUDE.md`: 全プロジェクト共通の指示。Codex には `~/.codex/AGENTS.md` として渡す
- `skills/`: スキル（`wt`、`hdrmux`、`implement`、`yomiyasu`）
- `mods/`: Claude Code の画面を拡張する mod（`powerline-status`）

設定を足すときは `~/.claude` に直接ファイルを置かず、このリポジトリに置いてからリンクします。新しい種類の置き場を作ったら、`scripts/setup.sh` にリンクの処理も足してください。
