# syntax=docker/dockerfile:1
# The Dagster code location: harvests every feed and publishes the stations.
FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim AS builder

WORKDIR /app

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

# git fetches the gtfs-zone-feed-fetch git dependency.
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --extra pipeline --no-install-project

COPY schema/ ./schema/
COPY src/ ./src/
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --extra pipeline

# ---

# Debian rather than alpine: Dagster's dependencies ship manylinux wheels only.
FROM python:3.13-slim-bookworm

WORKDIR /app

# osmium links to expat, which its wheel leaves out.
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 && rm -rf /var/lib/apt/lists/*

RUN groupadd -r harvest && useradd -r -g harvest harvest

COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app/src /app/src
# src/gtfs_zone_stations/schema is a link to it.
COPY --from=builder /app/schema /app/schema

ENV PATH="/app/.venv/bin:$PATH" \
    DAGSTER_HOME=/app/dagster_home

# DAGSTER_HOME must exist and be writable by the runtime user.
RUN mkdir -p /app/dagster_home && chown harvest:harvest /app/dagster_home

USER harvest

CMD ["dagster", "api", "grpc", "-h", "0.0.0.0", "-p", "4000", "-m", "gtfs_zone_stations.pipeline.definitions"]
