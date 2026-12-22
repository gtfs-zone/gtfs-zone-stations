"""The floors an OSM `level` or `repeat_on` value names.

https://wiki.openstreetmap.org/wiki/Key:level defines numbers, `;` between
them and `-` for a range of whole floors. Anything else is not read.
"""

import re

_NUMBER = re.compile(r"-?[0-9]{1,4}(?:\.[0-9]{1,3})?", re.ASCII)
_RANGE = re.compile(r"(-?[0-9]{1,4})-(-?[0-9]{1,4})", re.ASCII)
# More floors than any building has: a longer range is a typing error, or an
# attempt to fill the memory.
_LONGEST_RANGE = 300


def parse_levels(value: str) -> list[int | float]:
    """The floors in ascending order, none when any part of the value is unclear."""
    levels: set[int | float] = set()
    for part in (part.strip(" ") for part in value.split(";")):
        if _NUMBER.fullmatch(part):
            number = float(part)
            # Also turns -0 into 0.
            levels.add(int(number) if number.is_integer() else number)
        elif match := _RANGE.fullmatch(part):
            first, last = int(match[1]), int(match[2])
            if not first < last <= first + _LONGEST_RANGE:
                return []
            levels.update(range(first, last + 1))
        else:
            return []
    return sorted(levels)
