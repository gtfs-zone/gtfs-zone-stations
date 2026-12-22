#!/bin/sh
# Lint, format, dead code, dependencies and tests for both halves, and the web
# build; run by the pre-commit hook and CI.
set -e
uv run ruff check .
uv run ruff format --check .
uv run vulture
uv run deptry src
uv run pytest -q
# The reusable python-check workflow installs pnpm but no node modules.
if [ -n "${CI:-}" ]; then
  pnpm install --frozen-lockfile
fi
pnpm check
pnpm exec prettier --check web/src/ vite.config.ts vitest.config.ts
pnpm build
