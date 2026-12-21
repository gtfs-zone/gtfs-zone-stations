"""The `stations` command."""

import argparse
from importlib.metadata import version


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="stations", description=__doc__)
    parser.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {version('gtfs-zone-stations')}",
    )
    parser.parse_args(argv)
    parser.print_help()
