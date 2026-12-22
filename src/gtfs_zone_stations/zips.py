"""Where a feed's zip is read from: feed-catalog's schedule bucket, or a file."""

from __future__ import annotations

import hashlib
import io
import os
from contextlib import closing
from dataclasses import dataclass
from typing import TYPE_CHECKING, BinaryIO

import obstore
from gtfs_zone_feed_fetch.store import INDEX_KEY, lookup, parse_index, stored_zip
from gtfs_zone_feed_fetch.store import zip_sha256 as sha256_of_key
from obstore.store import S3Store

if TYPE_CHECKING:
    from collections.abc import Iterable
    from pathlib import Path

    from obstore.store import ObjectStore

    from gtfs_zone_stations.catalog import CatalogFeed

BLOCK = 512 * 1024


@dataclass(frozen=True)
class LocalZip:
    path: Path
    sha256: str

    def open(self) -> BinaryIO:
        return self.path.open("rb")


@dataclass(frozen=True)
class StoredZip:
    """A zip in the bucket. Only the parts that are read are downloaded: a zip can
    be 1 GB, and its stops.txt 10 MB."""

    store: ObjectStore
    key: str

    @property
    def sha256(self) -> str:
        return sha256_of_key(self.key)

    def open(self) -> BinaryIO:
        size = obstore.head(self.store, self.key)["size"]
        return io.BufferedReader(_Ranges(self.store, self.key, size), BLOCK)


type Zip = LocalZip | StoredZip


class _Ranges(io.RawIOBase):
    def __init__(self, store: ObjectStore, key: str, size: int) -> None:
        self.store, self.key, self.size = store, key, size
        self.position = 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        self.position = offset + (0, self.position, self.size)[whence]
        return self.position

    def readinto(self, buffer: memoryview) -> int:
        end = min(self.size, self.position + len(buffer))
        if end <= self.position:
            return 0
        data = obstore.get_range(self.store, self.key, start=self.position, end=end)
        buffer[: len(data)] = memoryview(data)
        self.position += len(data)
        return len(data)


def local_zip(path: Path) -> LocalZip:
    with closing(path.open("rb")) as file:
        return LocalZip(path, hashlib.file_digest(file, "sha256").hexdigest())


def stored_zips(
    store: ObjectStore, feeds: Iterable[CatalogFeed]
) -> dict[str, StoredZip]:
    """By feed id, the zip of the feed's first URL that has one."""
    index = parse_index(bytes(obstore.get(store, INDEX_KEY).bytes()))
    zips = {}
    for feed in feeds:
        keys = (stored_zip(lookup(index, url)) for url in feed.urls)
        if key := next(filter(None, keys), None):
            zips[feed.id] = StoredZip(store, key)
    return zips


def store_from_env() -> ObjectStore:
    """The schedule bucket, read with the ZIPS_S3_* keys as in crimes."""
    endpoint = os.environ["ZIPS_S3_ENDPOINT"]
    return S3Store(
        os.environ.get("ZIPS_S3_BUCKET", "gtfs-zips"),
        endpoint=endpoint,
        region=os.environ.get("ZIPS_S3_REGION", "garage"),
        access_key_id=os.environ["ZIPS_S3_ACCESS_KEY"],
        secret_access_key=os.environ["ZIPS_S3_SECRET_KEY"],
        # Garage serves every bucket from one host, so the bucket goes in the path.
        virtual_hosted_style_request=False,
        client_options={
            "allow_http": endpoint.startswith("http://"),
            "timeout": "120s",
        },
    )
