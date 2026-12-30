"""The published JSON files: their schemas and their bytes."""

import json
from functools import cache
from importlib.resources import files
from pathlib import Path
from typing import Any, Literal

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

type FileKind = Literal[
    "bundle",
    "index",
    "coverage",
    "osm-shapes",
    "osm-shapes-list",
    "osm-cell",
    "osm-cells-list",
]


def validate(kind: FileKind, value: Any) -> None:  # noqa: ANN401
    """Raise jsonschema.ValidationError unless value is a valid file of that kind."""
    _validator(kind).validate(value)


def to_json(value: Any) -> bytes:  # noqa: ANN401
    """Equal values give equal bytes, whatever order their keys were added in."""
    text = json.dumps(
        value,
        ensure_ascii=False,
        allow_nan=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    return f"{text}\n".encode()


def write_changed(path: Path, body: bytes) -> bool:
    """Write the file unless it already holds these bytes; whether it was written."""
    if path.exists() and path.read_bytes() == body:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    return True


@cache
def _validator(kind: FileKind) -> Draft202012Validator:
    bundle, schema = _schema("bundle"), _schema(kind)
    registry = Registry().with_resource(bundle["$id"], Resource.from_contents(bundle))
    return Draft202012Validator(schema, registry=registry)


def _schema(kind: FileKind) -> dict[str, Any]:
    path = files(__package__) / "schema" / f"{kind}.schema.json"
    return json.loads(path.read_text("utf-8"))
