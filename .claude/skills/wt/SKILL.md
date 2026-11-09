---
name: wt
description: Use when the user wants to create, attach to, or clean up a git worktree with `wt`, set up or edit a repo's `.worktreerc` (wt_create / wt_attach / wt_cleanup hooks), or sync gitignored files (like `.env`) into a worktree. Triggers on phrases like "make a worktree", "set up wt for this repo", "sync .env to the worktree", "what should happen when I attach", "create .worktreerc".
---

# wt — per-branch worktree + per-repo hooks

`wt` is a shell command installed from this dotfiles repo at `bin/wt`
(symlinked to `~/.local/bin/wt`). It wraps `git worktree add/remove` with:

1. Path convention — `<WT_WORKTREE_DIR>/<sanitized-branch>`, where `WT_WORKTREE_DIR`
   defaults to `<repo-root>/.worktrees` (e.g. `feat/foo` → `.worktrees/feat-foo`)
2. Sync of gitignored files (e.g. `.env`) from the current checkout into a new worktree
3. Per-repo hooks for each lifecycle event: create / attach / cleanup

`wt` itself is generic: it only manages worktrees and syncs files. Everything
else — installing deps, opening terminal windows/workspaces, starting services,
dropping branch-scoped DBs — is repo policy and lives in a single file per repo:
`<repo-root>/.worktreerc` (a shell script sourced by `wt`). Globally gitignored
via `.config/git/ignore`.

## Invocation

```sh
wt <branch>                 # new branch from HEAD → create + attach
wt <branch> --from main     # new branch based on main
wt <branch>                 # (worktree already exists) → attach only
wt attach                   # fzf over existing worktrees → attach
wt attach <branch>          # direct-select an existing worktree by branch
wt remote [--fetch]         # fzf over remote branches → tracking branch → create + attach
wt cleanup                  # fzf over worktrees → remove → cleanup hook
wt cleanup <branch>         # remove the worktree for <branch>
wt-switch                   # fzf over existing branches, then wt
```

## Lifecycle

| Command | git | sync | hooks |
|---|---|---|---|
| `wt <branch>` / `wt remote` (new) | `worktree add` | `WT_SYNC_PATHS` | `wt_create` → `wt_attach` |
| `wt <branch>` (exists) / `wt attach` | — | — | `wt_attach` |
| `wt cleanup` | `worktree remove` + `prune`, then delete the branch if merged (after the hook) | — | `wt_cleanup` |

If a hook isn't defined, that step is skipped. With no `.worktreerc` at all,
`wt` just creates/removes the worktree and prints its path.

## Per-repo config: `.worktreerc`

```bash
# Where new worktrees go. Relative to the repo root unless absolute; `~` and
# $REPO_NAME work. Default: .worktrees. The environment can also set it
# (an assignment here wins unless written as "${WT_WORKTREE_DIR:-...}").
# WT_WORKTREE_DIR="$HOME/worktrees/$REPO_NAME"

# Paths relative to the repo root to rsync into a NEW worktree.
# Usually gitignored files that dev needs (env, local settings).
WT_SYNC_PATHS=(
  ".env"
  ".env.local"
  ".claude/settings.local.json"
)

# Once, after a new worktree is created and synced. cwd = the worktree.
# The expensive, one-time part: install deps, provision branch-scoped DBs.
wt_create() {
  mise install
  pnpm install
}

# Every time the worktree is entered: right after wt_create, on `wt attach`,
# and on `wt <branch>` for an existing worktree. cwd = the worktree.
# Cheap and repeatable: open terminal windows/workspaces, start services.
wt_attach() {
  # e.g. open a window/workspace in whatever terminal multiplexer the repo uses
  :
}

# After `wt cleanup` removes the worktree. cwd = the repo root
# ($WT_PATH points to the now-removed directory — don't `cd` there).
# Drop what wt_create provisioned and close what wt_attach opened.
# A non-zero exit is logged and ignored.
wt_cleanup() {
  docker exec -i mydb mysql -u root -e "DROP DATABASE IF EXISTS testing_${WT_BRANCH//\//_};"
  # No `git branch -d` here — wt deletes the merged branch itself after this hook.
}
```

Variables available to every hook:

| Var | Meaning |
|---|---|
| `$WT_PATH` | absolute path of the worktree |
| `$WT_BRANCH` | branch name (unsanitized, e.g. `feat/foo`) |
| `$WT_REPO_ROOT` | primary working tree root |
| `$WT_SOURCE` | checkout `wt` was run from (sync source) |
| `$REPO_NAME` | basename of `$WT_REPO_ROOT` |
| `$SANITIZED` | branch with `/` → `-` (e.g. `feat-foo`) |

`wt_create` / `wt_attach` run under `set -e` — a failing command aborts `wt`.

## Common tasks

### "Set up wt for this repo"

1. Read `.gitignore` and the user's workflow docs to find which gitignored
   files are needed for dev (commonly `.env`, `.env.local`, `.envrc`,
   `.claude/settings.local.json`, IDE-local configs) → `WT_SYNC_PATHS`.
2. Detect the package manager / runtime manager from files in the repo →
   `wt_create`:
   - `mise.toml` / `.tool-versions` → `mise install`
   - `pnpm-lock.yaml` → `pnpm install`
   - `yarn.lock` → `yarn install`
   - `package-lock.json` → `npm install`
   - `go.mod` → `go mod download`
   - `Gemfile` → `bundle install`
   - `requirements.txt` / `pyproject.toml` → ask the user, Python setup varies
3. Ask the user what should happen every time they enter the worktree
   (open which windows/workspaces, start which services) → `wt_attach`.
4. Ask whether `wt cleanup` should drop branch-scoped resources (test DBs,
   caches), close what `wt_attach` opened, and/or delete the local branch
   → `wt_cleanup`.
5. Write `<repo>/.worktreerc` with the relevant hooks.
6. Remind the user the file is gitignored globally (so no commit needed).

### "Add more files to sync"

Edit `WT_SYNC_PATHS` in `<repo>/.worktreerc`. Paths are relative
to the repo root. Directories work too (rsync -a --relative preserves the
tree). If the path doesn't exist at sync time, it's skipped. Sync runs only
when a worktree is newly created, not on attach.

### "Worktree already exists error"

`wt <branch>` attaches to an existing worktree by design. If you hit a real
conflict (stale worktree, dangling lock), use `wt cleanup` or clean up manually:

```sh
wt cleanup                                         # fzf → remove a worktree
wt cleanup <branch>                                # remove by branch name
git worktree list                                  # see what's registered
git worktree remove <WT_WORKTREE_DIR>/<x>          # remove a worktree
git worktree prune                                 # drop stale references
```

After `wt_cleanup`, `wt cleanup` deletes the local branch only if it is
provably merged. It fetches with `--prune` first, then accepts any one of
these: the tip is in `<remote>/<default>`, the tip is in the repo root's
`HEAD`, or a merged GitHub PR's head contains the tip (`gh pr list --head
<branch> --state merged`, which covers squash/rebase merges and stacked PRs into
a non-default base). Otherwise the branch is kept and a `git branch -D` hint is
printed. Pass `--keep-branch` to skip deletion. Don't add `git branch -d` to
`wt_cleanup`: plain `-d` misses squash merges and fails when the upstream was
pruned and the local main is stale.

## Critical files in this dotfiles repo

- `bin/wt` — the command itself
- `scripts/setup.sh` — installs the `~/.local/bin/wt` symlink
- `.zshrc` — defines `wt-switch` (fzf → wt)
- `.config/git/ignore` — excludes `.worktrees`, `.claude/worktrees`, `*.local.*`, and `.worktreerc`
  (a custom `WT_WORKTREE_DIR` inside the repo is not ignored — add it yourself)

## Non-goals

- Terminal / multiplexer integration in `wt` itself (that's `wt_attach` in each repo)
- Automatic invocation from git hooks (user triggers `wt` explicitly)
- Editing `.gitignore` to hide the worktree dir (already handled globally)
- Syncing state *back* from worktree to primary (one-way only)
