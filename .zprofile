#
# Executes commands at login pre-zshrc.
#
# Authors:
#   Sorin Ionescu <sorin.ionescu@gmail.com>
#

#
# Browser
#

if [[ "$OSTYPE" == darwin* ]]; then
  export BROWSER='open'
fi

#
# Editors
#

export EDITOR='vim'
export VISUAL='vim'
export PAGER='less'

#
# XDG Base Directory
#

# GUI apps (Dock/Spotlight launch) run under launchd, which does not inherit
# the login shell's environment, so XDG_CONFIG_HOME must also be pushed into
# the launchd environment for apps like Ghostty.app to pick it up.
export XDG_CONFIG_HOME="$HOME/.config"
if [[ "$OSTYPE" == darwin* ]]; then
  launchctl setenv XDG_CONFIG_HOME "$XDG_CONFIG_HOME"
fi

#
# Language
#

if [[ -z "$LANG" ]]; then
  export LANG='en_US.UTF-8'
fi

#
# Paths
#

# Ensure path arrays do not contain duplicates.
typeset -gU cdpath fpath mailpath path

# Set the list of directories that cd searches.
# cdpath=(
#   $cdpath
# )

# Set the list of directories that Zsh searches for programs.
path=(
  /usr/local/{bin,sbin}
  $path
)

#
# Less
#

# Set the default Less options.
# Mouse-wheel scrolling has been disabled by -X (disable screen clearing).
# Remove -X and -F (exit if the content fits on one screen) to enable it.
export LESS='-F -g -i -M -R -S -w -X -z-4'

# Set the Less input preprocessor.
# Try both `lesspipe` and `lesspipe.sh` as either might exist on a system.
if (( $#commands[(i)lesspipe(|.sh)] )); then
  export LESSOPEN="| /usr/bin/env $commands[(i)lesspipe(|.sh)] %s 2>&-"
fi


##
# Your previous /Users/shuntaro/.zprofile file was backed up as /Users/shuntaro/.zprofile.macports-saved_2020-08-24_at_14:11:08
##

# MacPorts Installer addition on 2020-08-24_at_14:11:08: adding an appropriate PATH variable for use with MacPorts.
export PATH="/opt/local/bin:/opt/local/sbin:/opt/homebrew/bin:/opt/homebrew/sbin:$PATH"
# Finished adapting your PATH environment variable for use with MacPorts.
