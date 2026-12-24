"""The published dataset in its bucket, and a folder that mirrors it."""

from __future__ import annotations

import hashlib
import json
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING, Any

import obstore

from gtfs_zone_stations.contract import to_json

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable
    from pathlib import Path

    from obstore.store import ObjectStore

log = logging.getLogger(__name__)

# The files change daily at most, so browsers and proxies may keep them briefly.
CACHE_CONTROL = "public, max-age=600"
THREADS = 16


def store_from_env() -> ObjectStore:
    from obstore.store import S3Store

    endpoint = os.environ["S3_ENDPOINT"]
    return S3Store(
        os.environ.get("S3_BUCKET", "stations-data.gtfs.zone"),
        endpoint=endpoint,
        region=os.environ.get("S3_REGION", "garage"),
        access_key_id=os.environ["S3_ACCESS_KEY"],
        secret_access_key=os.environ["S3_SECRET_KEY"],
        # Garage serves every bucket from one host, so the bucket goes in the path.
        virtual_hosted_style_request=False,
        client_options={
            "allow_http": endpoint.startswith("http://"),
            "timeout": "120s",
        },
    )


class Dataset:
    """The files one job publishes. `state/<name>.json` holds the hash of each, so
    that only what changed is sent, and the files to delete on the next run: a
    browser can still hold an index that names them."""

    def __init__(self, store: ObjectStore, name: str) -> None:
        self._store = store
        self._name = name
        state = self.get_json(f"state/{name}.json") or {"files": {}, "leaving": []}
        self.files: dict[str, str] = state["files"]
        self._leaving: list[str] = state["leaving"]

    def get_json(self, key: str) -> dict[str, Any] | None:
        try:
            return json.loads(bytes(obstore.get(self._store, key).bytes()))
        except FileNotFoundError:
            return None

    def put_state(self, name: str, state: dict[str, Any]) -> None:
        """Kept in the bucket, but no published file names it."""
        obstore.put(
            self._store, f"state/{name}.json", to_json(state), use_multipart=False
        )

    def restore(self, folder: Path) -> None:
        """Write the published files to the folder."""

        def fetch(key: str) -> None:
            path = folder / key
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(bytes(obstore.get(self._store, key).bytes()))

        _each(fetch, self.files)

    def publish(self, folder: Path, keys: Iterable[str], last: Iterable[str]) -> int:
        """Make the published files those of `keys` and `last`, read from the
        folder. `last` go up in order after all others, because they name them.
        Returns how many were sent."""
        last = list(last)
        hashes = {
            key: hashlib.sha256((folder / key).read_bytes()).hexdigest()
            for key in {*keys, *last}
        }
        changed = {key for key, hash_ in hashes.items() if self.files.get(key) != hash_}

        def send(key: str) -> None:
            obstore.put(
                self._store,
                key,
                (folder / key).read_bytes(),
                use_multipart=False,
                attributes={
                    "Content-Type": "application/json",
                    "Cache-Control": CACHE_CONTROL,
                },
            )

        _each(send, changed - set(last))
        for key in last:
            if key in changed:
                send(key)
        expired = [key for key in self._leaving if key not in hashes]
        _each(lambda key: obstore.delete(self._store, key), expired)
        self._leaving = sorted(self.files.keys() - hashes.keys())
        self.files = hashes
        self.put_state(self._name, {"files": self.files, "leaving": self._leaving})
        log.info(
            "sent %d of %d files, deleted %d", len(changed), len(hashes), len(expired)
        )
        return len(changed)


def _each(do: Callable[[str], object], keys: Iterable[str]) -> None:
    with ThreadPoolExecutor(THREADS) as pool:
        for _ in pool.map(do, keys):
            pass
