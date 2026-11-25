#!/bin/sh

WORKDIR=$(pwd)

# Install Homebrew packages
echo "🍺 Installing Homebrew packages..."

brew bundle --file=$WORKDIR/Brewfile


# Symlink
echo "🔗 Symlinking dotfiles..."

## zsh
ln -sf $WORKDIR/.zshrc $HOME/.zshrc
ln -sf $WORKDIR/.zprofile $HOME/.zprofile
ln -sf $WORKDIR/.zshenv $HOME/.zshenv
ln -sf $WORKDIR/.zlogin $HOME/.zlogin
ln -sf $WORKDIR/.zlogout $HOME/.zlogout
ln -sf $WORKDIR/.zpreztorc $HOME/.zpreztorc

## tmux
ln -sf $WORKDIR/.tmux.conf $HOME/.tmux.conf

## Vim
ln -sf $WORKDIR/.vimrc $HOME/.vimrc
find $WORKDIR/.vim -type f | while read src; do
  dst=$HOME/.vim${src#$WORKDIR/.vim}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## Neovim
mkdir -p $HOME/.config/nvim
find $WORKDIR/.config/nvim -type f | while read src; do
  dst=$HOME/.config/nvim${src#$WORKDIR/.config/nvim}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## ghostty
mkdir -p $HOME/.config/ghostty
find $WORKDIR/.config/ghostty -type f | while read src; do
  dst=$HOME/.config/ghostty${src#$WORKDIR/.config/ghostty}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## tmuxinator
mkdir -p $HOME/.config/tmuxinator
find $WORKDIR/.config/tmuxinator -type f | while read src; do
  dst=$HOME/.config/tmuxinator${src#$WORKDIR/.config/tmuxinator}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## herdr
mkdir -p $HOME/.config/herdr
find $WORKDIR/.config/herdr -type f | while read src; do
  dst=$HOME/.config/herdr${src#$WORKDIR/.config/herdr}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## hdrmux (herdr 版 tmuxinator プロジェクト)
mkdir -p $HOME/.config/hdrmux
find $WORKDIR/.config/hdrmux -type f | while read src; do
  dst=$HOME/.config/hdrmux${src#$WORKDIR/.config/hdrmux}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## git
mkdir -p $HOME/.config/git
find $WORKDIR/.config/git -type f | while read src; do
  dst=$HOME/.config/git${src#$WORKDIR/.config/git}
  mkdir -p $(dirname $dst)
  ln -sf $src $dst
done

## Claude Code
ln -sf $WORKDIR/.claude/settings.json $HOME/.claude/settings.json
ln -sf $WORKDIR/.claude/CLAUDE.md $HOME/.claude/CLAUDE.md
mkdir -p $HOME/.claude/hooks
for f in $WORKDIR/.claude/hooks/*; do
  [ -e "$f" ] || continue
  ln -sf $f $HOME/.claude/hooks/
done
mkdir -p $HOME/.claude/skills
for d in $WORKDIR/.claude/skills/*/; do
  [ -d "$d" ] || continue
  name=$(basename $d)
  ln -sfn $d $HOME/.claude/skills/$name
done
# mods (function-hook plugins) load via CLAUDE_CODE_PLUGIN_DIRS in settings.json
mkdir -p $HOME/.claude/mods
for d in $WORKDIR/.claude/mods/*/; do
  [ -d "$d" ] || continue
  name=$(basename $d)
  ln -sfn $d $HOME/.claude/mods/$name
done
mkdir -p $HOME/.claude/commands
for f in $WORKDIR/.claude/commands/*; do
  [ -e "$f" ] || continue
  ln -sf $f $HOME/.claude/commands/
done
mkdir -p $HOME/.claude/agents
for f in $WORKDIR/.claude/agents/*; do
  [ -e "$f" ] || continue
  ln -sf $f $HOME/.claude/agents/
done

## Codex (Claude Code の CLAUDE.md と skills を共有する)
mkdir -p $HOME/.codex
ln -sf $WORKDIR/.claude/CLAUDE.md $HOME/.codex/AGENTS.md
# ~/.codex/config.toml は Codex 自身も書き込むので、dotfiles で管理するキーだけマージする
python3 -I $WORKDIR/scripts/merge-codex-config.py $WORKDIR/.config/codex/config.toml $HOME/.codex/config.toml
# ~/.claude/skills には dotfiles 以外のリポジトリが張ったスキルもあるので、そこから張る
mkdir -p $HOME/.agents/skills
for d in $HOME/.claude/skills/*/; do
  name=$(basename $d)
  dst=$HOME/.agents/skills/$name
  # 他のツールが置いた実ディレクトリは上書きしない(ln が中にリンクを作ってしまう)
  if [ -e $dst ] && [ ! -L $dst ]; then
    continue
  fi
  ln -sfn $HOME/.claude/skills/$name $dst
done
# ~/.claude/skills から消えたスキルを指す壊れたリンクを掃除する
for l in $HOME/.agents/skills/*; do
  if [ -L "$l" ] && [ ! -e "$l" ]; then
    case $(readlink "$l") in
      $HOME/.claude/skills/*) rm "$l" ;;
    esac
  fi
done

## bin
mkdir -p $HOME/.local/bin
for f in $WORKDIR/bin/*; do
  ln -sf $f $HOME/.local/bin/$(basename $f)
done

## LaunchAgents
mkdir -p $HOME/Library/LaunchAgents
for f in $WORKDIR/Library/LaunchAgents/*.plist; do
  ln -sf $f $HOME/Library/LaunchAgents/$(basename $f)
done


# Complete
figlet -f slant "Setup Completed!" | lolcat
