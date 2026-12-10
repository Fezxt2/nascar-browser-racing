# Safe Development Workflow

This repository uses a protected-by-process workflow so experiments do not go straight into the live game.

## Branches

- `main`: production branch used by GitHub Pages. Do not edit directly.
- `backup/pre-safe-workflow-2026-12-10`: snapshot branch created before this workflow was introduced. Keep it unchanged as a recovery point.
- `dev/safe-workflow`: setup branch for workflow documentation and future testing.

## Rules for every future change

1. Fetch the latest `main` and the target file before editing.
2. Create a fresh feature branch from the latest `main`, named `feature/short-description`.
3. Make the smallest change possible. Do not replace unrelated game systems.
4. Review the diff and run basic checks before opening a pull request.
5. Open a pull request into `main`; do not push experimental work directly to `main`.
6. Manually test the GitHub Pages build in a browser before merging. Check menu, map selection, difficulty, starting a race, driving, collisions, lap counter, and restart.
7. Merge only after the owner approves. If anything fails, close the pull request and leave `main` untouched.
8. After a successful merge, verify the live Pages site. Keep the backup branch until a newer known-good release has been tested.

## Recovery

- To inspect the known-good snapshot, open the backup branch in GitHub.
- To restore a file, copy the version from the backup branch through a reviewed pull request. Do not force-push or delete history.
- A revert commit is preferred over rewriting history when undoing a bad change on `main`.

## Important

The backup branch is a Git snapshot, not an independent downloadable copy. For an additional offline backup, download the repository ZIP from GitHub and store it somewhere outside this repository.

GitHub branch protection/rulesets are not configured by this document. If repository permissions allow, enable a ruleset for `main` that requires pull requests and passing checks before merging.
