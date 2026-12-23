---
name: tier2
description: Create a Tier 2 worktree environment with isolated database for feature development. Works in Laravel projects (seeded database and Herd site) and in any other web project (git worktree with a dummy database). Use when starting work that involves database migrations, data modifications, or any code changes that should be isolated from the main branch.
model: haiku
allowed-tools: Bash, Read, AskUserQuestion
---

# Tier 2 Worktree Setup

Create an isolated development environment with its own git worktree and database.

| Project | How to tell | What it gets |
|---|---|---|
| Laravel | `artisan` in the main checkout | A worktree, a seeded database and a Herd site: the steps below |
| Any other web project | No `artisan` | A worktree with a dummy database: [Not a Laravel project](#not-a-laravel-project) |

If the arguments are a question, not a branch or a feature, answer the question and create nothing.

## When This Skill Is Invoked

1. **Ask for the feature/branch name** if not provided as an argument
2. **Create the worktree** using the project's worktree script
3. **Confirm the environment is ready** with database and site URL
4. **Change working context** to the new worktree directory

## Steps to Execute

### Step 1: Determine Branch Name

If the user provided a branch name as an argument, use it. Otherwise, ask:
- What feature are you working on? (This will become the branch name, e.g., `feature/card-search`)

### Step 2: Create the Worktree

Without `artisan`, go to [Not a Laravel project](#not-a-laravel-project) instead of steps 2 to 4, then do step 5.

Run the worktree creation command. Prefer the global script at `~/.claude/scripts/worktree` so projects don't need a per-repo `bin/worktree`. If a project-local `bin/worktree` exists, that one may be used instead.

```bash
~/.claude/scripts/worktree create <branch-name>
```

If the user wants to branch from a specific base branch (not main), use:

```bash
~/.claude/scripts/worktree create <branch-name> --from <base-branch>
```

The global script auto-detects project root (nearest `artisan` + `.env`), project name (from directory), and DB driver/credentials (from `.env`). It supports both MySQL and PostgreSQL.

The script creates BOTH `.env` (pointing at the worktree's own database) and `.env.testing` (pointing at its `_test` twin). This isolation is critical — without `.env.testing`, `php artisan test` falls back to `.env` and `RefreshDatabase` will truncate the worktree's database, wiping all seeded data.

### Step 3: Verify and Report

After creation, run:

```bash
~/.claude/scripts/worktree info <branch-name>
```

Report to the user:
- Worktree path (they should `cd` into this)
- Site URL (for browser testing)
- Database name (for reference)
- Remind them to run `npm run dev` if doing frontend work

### Step 4: Update Working Directory

Inform the user of the new working directory path and that subsequent commands should be run from there.

### Step 5: Rename Terminal Tab

Automatically rename the terminal tab to reflect the new work context:

1. Extract the task name from the branch (e.g., `feature/card-search` → `card-search`, `fix/bug-123` → `bug-123`)
2. Get the project name from the worktree directory
3. Call the title script:

```bash
~/.claude/scripts/set-title.sh "#PROJECT #BRANCH #TASK"
```

This happens automatically - no user input needed. The tab will reflect what you're working on.

## Example Output

After successful creation, provide a summary like:

```
✅ Tier 2 Environment Ready

📁 Worktree: ../PokemonTCG-worktrees/feature/card-search
🌐 Site URL: https://pokemontcg-feature_card_search.test
🗄️ Database: pokemon_tcg_feature_card_search
🏷️ Tab renamed: #PokemonTCG #feature/card-search #card-search

Next steps:
1. cd ../PokemonTCG-worktrees/feature/card-search
2. Run `npm run dev` for frontend changes
3. Start coding!
```

## Not a Laravel project

Use the script next to this file. It needs only `python3` and git.

```bash
~/.claude/skills/tier2/scripts/web-worktree create <branch-name> [--from <base>] [--no-install]
~/.claude/skills/tier2/scripts/web-worktree info <branch-name>
~/.claude/skills/tier2/scripts/web-worktree remove <branch-name>
```

`create` does this:

1. Adds the worktree at `../<project>-worktrees/<branch-name>` from the latest default branch on `origin`. When the
   project keeps its worktrees in a `<project>-worktrees` folder of its own, it goes there.
2. Copies the untracked `.env*` files, in packages of a monorepo too, and points every database in them at a new,
   empty, local one: PostgreSQL, MySQL, SQLite or MongoDB. `.env.test` files get a second one ending in `_test`.
   A hosted database is replaced by a local one, and no data is copied.
3. Installs the dependencies with the project's own package manager.

Then:

- **Fill the dummy database.** When the output has a `Fill it:` line, read those scripts first. Run them in the
  worktree only when they take the database from the `.env` files, and check that the shell does not already set
  `DATABASE_URL` or a similar variable, because that would win over the file.
- **Pass on each ⚠ line.** The usual ones: the database server is not running, a committed `.env` file names a
  database, or the project uses a hosted service (Supabase, Firebase) that the worktree still shares.
- **No database in the `.env` files** means a worktree and nothing else. Do not add a database.
- There is no Herd site. The URL is the one `npm run dev` prints.

Report the worktree path, the database (or "none") and the command that starts it. `remove` drops only the databases
`create` made, keeps the branch, and refuses when the worktree has changes that are not committed.

## Important Notes

These are for Laravel projects.


- The database is seeded from `storage/app/database-dumps/copy-of-database.sql` (per project). This file should be gitignored — each project maintains its own local dump.
- Test account: `dfieldmark69@gmail.com` / `password`
- To remove later: `~/.claude/scripts/worktree remove <branch-name>`
- Worktrees auto-cleanup when branches are merged (if git hooks are installed)
