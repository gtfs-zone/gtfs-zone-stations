"""The `stations` command reports the version of the installed package."""

from importlib.metadata import version

import pytest

from gtfs_zone_stations.cli import main


def test_version(capsys):
    with pytest.raises(SystemExit) as exit_info:
        main(["--version"])
    assert exit_info.value.code == 0
    expected = f"stations {version('gtfs-zone-stations')}\n"
    assert capsys.readouterr().out == expected
