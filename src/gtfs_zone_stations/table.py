"""One file of a GTFS zip, streamed as csv rows."""

import csv
import io
from collections.abc import Callable, Iterator

from gtfs_zone_feed_fetch.reader import Archive

from gtfs_zone_stations.bundle import Row

BLOCK = 512 * 1024

type Cells = list[str]


class UnreadableTable(ValueError):
    """A file that is not UTF-8 CSV, or a stops.txt without stop_id."""


class Table:
    """One file of the zip, streamed. A missing file has no rows."""

    def __init__(self, archive: Archive, name: str) -> None:
        self.name = name
        self.lines: Iterator[Cells] = iter(())
        # Values in the rows we keep that no column name leads to.
        self.unnamed = 0
        if archive.has(name):
            raw = io.BufferedReader(archive.archive.open(archive.members[name]), BLOCK)
            self.lines = csv.reader(
                io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
            )
        header = [column.strip() for column in next(self, [])]
        self.columns: dict[str, int] = {}
        for i, column in enumerate(header):
            if column:
                self.columns.setdefault(column, i)
        self.width = len(header)
        self.positions = set(self.columns.values())

    def __iter__(self) -> Iterator[Cells]:
        return self

    def __next__(self) -> Cells:
        try:
            while not (cells := next(self.lines)):
                pass
        except (UnicodeDecodeError, csv.Error) as exc:
            raise UnreadableTable(f"{self.name}.txt: {type(exc).__name__}") from exc
        return cells

    def getter(self, column: str) -> Callable[[Cells], str]:
        i = self.columns.get(column)
        if i is None:
            return lambda _: ""
        return lambda cells: cells[i] if i < len(cells) else ""

    def row(self, cells: Cells) -> Row:
        if len(cells) > self.width or len(self.positions) < self.width:
            self.unnamed += sum(
                1 for i, cell in enumerate(cells) if cell and i not in self.positions
            )
        return {
            name: cells[i] if i < len(cells) else "" for name, i in self.columns.items()
        }

    def sorted_rows(self, lines: list[Cells], *columns: str) -> list[Row]:
        """The rows by those columns, so that a publisher who shuffles a file does
        not change a bundle."""
        return sorted(
            (self.row(cells) for cells in lines),
            key=lambda row: ([row.get(c, "") for c in columns], sorted(row.items())),
        )
