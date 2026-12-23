# Junk Cleanup — 2026-12-23

## Status
Completed cleanup pass on SIS1.0, moving confirmed stray/cache artifacts into `Junk/`.

## Moved into `Junk/` This Session
- `workspace/...` -> `Junk/workspace/stray-ellipsis-file` (42.7 KB stray truncated code-generation text file)
- `scripts/training/__pycache__` -> `Junk/scripts/training/__pycache__` (Python bytecode cache containing `train_local_adapter.cpython-315.pyc`)

## Pre-Existing Folders Already in `Junk/`
- `Junk/.cache/`
- `Junk/Images/`
- `Junk/backups/`
- `Junk/client/`
- `Junk/demos/`
- `Junk/motion/`
- `Junk/release/`
- `Junk/scratch/`
- `Junk/scripts/`
- `Junk/test-results/`
- `Junk/tests/`
- `Junk/under testing/`

## Intentionally Kept (Not Junk)
- `native/supergence-core/target/` (`.rustc_info.json`, `CACHEDIR.TAG`, `release/supergence-core.exe`) — active compiled Rust core binary and Cargo metadata
- `dist/` — active built frontend/app output
- `Images/` — brand/logo assets (`Silisleek.png`, `Sleek.png`, `Supergence.png`, `google-logo-save.webp`, `neutrino.png`)
- `testing/` — verification scripts (`verify-fixes.mjs`, `verify-rust-core.mjs`, `verify-smart-cards.mjs`), `fixtures/`, and `screenshots/` (`smart-cards-1440.png`, `smart-cards-390.png`)
- `.impeccable/critique/` — recent UI critique markdown (`2026-12-15T02-37-53Z__client-scripts-workspace-live-control-js.md`)
- `data/logs/` and `data/backups/` — already empty directories
- `workspace/chats/` — already empty directory

## What Other Agents Need to Do Next
1. Review git working tree state (at inspection time: 160 modified, 1034 deleted—mostly `brand/ui-main/apps`, `brand/ui-main/packages`, and `tests/manual/tools`—and 56 untracked entries across `client/`, `server/ml/`, `server/services/`, `electron/live/`, `native/supergence-core/`, and `Junk/`).
2. Decide whether to permanently delete old installers/builds inside `Junk/release/` and old backup snapshots inside `Junk/backups/` to reclaim disk space.
3. Decide whether `testing/screenshots/smart-cards-*.png` should be archived to `Junk/` once smart-card UI work is committed.
4. Log future session work inside this `Last Work Done/` folder so subsequent agents know what is already built and what remains.
