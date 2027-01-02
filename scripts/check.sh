#!/bin/sh
# Lint, format, dead code, dependencies and tests for both halves, and the web
# build; run by the pre-commit hook and CI.
set -e
uv run --all-extras ruff check .
uv run --all-extras ruff format --check .
uv run --all-extras vulture
uv run --all-extras deptry src
uv run --all-extras pytest -q
# The reusable python-check workflow installs pnpm but no node modules.
if [ -n "${CI:-}" ]; then
  pnpm install --frozen-lockfile
fi
pnpm check
pnpm exec prettier --check web/src/ e2e/ vite.config.ts vitest.config.ts playwright.config.ts
pnpm build
