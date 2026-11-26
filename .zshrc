#
# Executes commands at the start of an interactive session.
#
# Authors:
#   Sorin Ionescu <sorin.ionescu@gmail.com>
#

# Source Prezto.
if [[ -s "${ZDOTDIR:-$HOME}/.zprezto/init.zsh" ]]; then
  source "${ZDOTDIR:-$HOME}/.zprezto/init.zsh"
fi

# Customize to your needs...

# cd省略
setopt auto_cd

alias ls='ls -aG'
# cd + ls（人が打つ対話シェルのときだけ。AI エージェントのシェルでは出力が混ざってミスを招くので出さない）
function chpwd() {
  [[ -o interactive && -t 1 && -z $CLAUDECODE && -z $CODEX_SANDBOX ]] || return 0
  ls
}
# mkdir + cd
function mkcd() {
  if [[ -d $1 ]]; then
    echo "It already exists! cd to the directory."
    cd $1
  else
    mkdir -p $1 && cd $1
  fi
}

alias colima-start="colima start --cpu $(sysctl -n hw.ncpu) --memory $(($(sysctl -n hw.memsize) / 1024**3 / 2)) --disk 100 --arch aarch64 --mount-type virtiofs --dns 8.8.8.8 --dns 1.1.1.1"

export PATH="$HOME/.local/bin:$PATH"

# vim
alias vi="nvim"
alias vim="nvim"

# fzf
alias fzf="fzf --reverse --height 40%"

function fzf-select-history() {
  BUFFER=$(history -n -r 1 | fzf --query "$LBUFFER")
  CURSOR=$#BUFFER
  zle reset-prompt
}
zle -N fzf-select-history
bindkey '^r' fzf-select-history

function ghq-cd() {
  local selected_repo
  selected_repo=$(ghq list | fzf)
  if [[ -n "$selected_repo" ]]; then
    cd "$(ghq root)/$selected_repo" || return 1
  fi
}

function git-switch() {
  local branch
  branch=$(git branch --format="%(refname:short)" --all | rg --invert-match "HEAD" | fzf)
  if [[ -n "$branch" ]]; then
    git switch $branch || return 1
  fi
}

function wt-switch() {
  local branch
  branch=$(git branch --format="%(refname:short)" --all | rg --invert-match "HEAD" | fzf)
  if [[ -n "$branch" ]]; then
    wt $branch || return 1
  fi
}

function tmux-start-project() {
  local project
  project=$(tmuxinator list --newline --no-active | rg --invert-match "tmuxinator projects:" | fzf)
  if [[ -n "$project" ]]; then
    tmuxinator start $project || return 1
  fi
}

# herdr 版(tmuxinator -> hdrmux 移行)。実行中の herdr の中から呼ぶ。
function herdr-start-project() {
  local project
  project=$(hdrmux list | fzf)
  if [[ -n "$project" ]]; then
    hdrmux start $project || return 1
  fi
}

# Claude Code のフルスクリーン表示は、マウスプロトコルが Cmd を運べないため
# TERM_PROGRAM=ghostty のときだけ素のクリックでリンクを開く。herdr 内では
# TERM_PROGRAM=herdr になって開かないので、外側が Ghostty のときだけ ghostty を名乗らせる。
function claude() {
  if [[ $TERM_PROGRAM == herdr && -n $GHOSTTY_RESOURCES_DIR ]]; then
    TERM_PROGRAM=ghostty command claude "$@"
  else
    command claude "$@"
  fi
}

# COM
alias ls-com="ls -l /dev/tty.*"

# ripgrep
alias rg="rg --hidden"

# composer
export PATH=/usr/local/bin:$PATH
export PATH=$HOME/.composer/vendor/bin:$PATH

# mise
eval "$(mise activate zsh)"

# JDK
export JAVA_HOME=/Library/Java/JavaVirtualMachines/amazon-corretto-21.jdk/Contents/Home

# fastfetch
fastfetch

# pnpm
export PNPM_HOME="$HOME/Library/pnpm"
case ":$PATH:" in
  *":$PNPM_HOME:"*) ;;
  *) export PATH="$PNPM_HOME:$PATH" ;;
esac
# pnpm end

# The next line updates PATH for the Google Cloud SDK.
if [ -f "$HOME/google-cloud-sdk/path.zsh.inc" ]; then . "$HOME/google-cloud-sdk/path.zsh.inc"; fi

# The next line enables shell command completion for gcloud.
if [ -f "$HOME/google-cloud-sdk/completion.zsh.inc" ]; then . "$HOME/google-cloud-sdk/completion.zsh.inc"; fi

# gcloud の遅延再認証: 実行前に gcauth で認証切れを確認・更新する。
# auth サブコマンドは素通しする（ユーザーが `gcloud auth login` を直接叩いたときに
# gcauth が重ねて走らないようにするため）。version/help も認証不要なので素通し。
# gcauth が未導入（setup 前など）でも gcloud が使えなくならないよう、
# PATH 上に gcauth がある場合のみ呼び出す。
gcloud() {
  case "${1:-}" in
    auth|version|help|--version|--help) command gcloud "$@"; return ;;
  esac
  if (( $+commands[gcauth] )); then
    gcauth || return $?
  fi
  command gcloud "$@"
}
