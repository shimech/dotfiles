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
  ln -sf $f $HOME/.claude/hooks/
done
mkdir -p $HOME/.claude/skills
for d in $WORKDIR/.claude/skills/*/; do
  name=$(basename $d)
  ln -sfn $d $HOME/.claude/skills/$name
done
# mods (function-hook plugins) load via CLAUDE_CODE_PLUGIN_DIRS in settings.json
mkdir -p $HOME/.claude/mods
for d in $WORKDIR/.claude/mods/*/; do
  name=$(basename $d)
  ln -sfn $d $HOME/.claude/mods/$name
done
mkdir -p $HOME/.claude/commands
for f in $WORKDIR/.claude/commands/*; do
  ln -sf $f $HOME/.claude/commands/
done
mkdir -p $HOME/.claude/agents
for f in $WORKDIR/.claude/agents/*; do
  ln -sf $f $HOME/.claude/agents/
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
