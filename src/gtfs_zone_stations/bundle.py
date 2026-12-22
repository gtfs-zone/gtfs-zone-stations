"""Plain facts about a station's rows. The rows themselves are never changed."""

from collections import Counter

type Row = dict[str, str]


def count_rows(
    stops: list[Row], levels: list[Row], pathways: list[Row]
) -> dict[str, int]:
    """The `counts` of a bundle."""
    kinds = Counter(stop.get("location_type", "").strip() or "0" for stop in stops)
    return {
        "platforms": kinds["0"],
        "entrances": kinds["2"],
        "genericNodes": kinds["3"],
        "boardingAreas": kinds["4"],
        "levels": len(levels),
        "pathways": len(pathways),
    }


def is_empty(counts: dict[str, int]) -> bool:
    """Whether a station is left out of the dataset (ADR 0005)."""
    return counts["pathways"] == 0 and counts["entrances"] == 0
