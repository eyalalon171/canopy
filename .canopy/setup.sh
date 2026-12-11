#!/bin/sh
# Run by Canopy once in each new worktree it makes (Settings → the repo → Setup script).
set -e
pnpm install --frozen-lockfile
