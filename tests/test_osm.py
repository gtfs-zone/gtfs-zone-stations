"""An OSM multipolygon is read as one shape with its holes and all its parts, and its
untagged members are no shapes (docs/adr/0008)."""

from pathlib import Path

from gtfs_zone_stations.osm import read_near

OSM = Path(__file__).parent.parent / "fixtures" / "osm" / "central.osm"
STATION = (7.44, 46.949, 7.44, 46.949)


def test_multipolygon():
    shapes = {shape.id: shape for shape in read_near(OSM, [STATION], 500)}
    platform = shapes["relation/201"].geometry
    assert len(platform.interiors) == 1
    assert platform.exterior.is_ccw
    # Its members have no tags of their own; relation 202 is not closed.
    assert not {"way/103", "way/104", "relation/202"} & shapes.keys()


def test_two_outer_rings(tmp_path):
    nodes, ways = [], []
    for way in (1, 2):
        for i, (x, y) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
            lon, lat = 7.44 + way * 0.0005 + x * 0.0001, 46.949 + y * 0.0001
            nodes.append(f'<node id="{way * 10 + i}" lat="{lat:.7f}" lon="{lon:.7f}"/>')
        refs = "".join(f'<nd ref="{way * 10 + i % 4}"/>' for i in range(5))
        ways.append(f'<way id="{way}">{refs}</way>')
    relation = (
        '<relation id="7"><member type="way" ref="1" role="outer"/>'
        '<member type="way" ref="2" role="outer"/><tag k="type" v="multipolygon"/>'
        '<tag k="railway" v="platform"/></relation>'
    )
    osm = tmp_path / "two.osm"
    osm.write_text(f'<osm version="0.6">{"".join(nodes + ways)}{relation}</osm>')
    (shape,) = read_near(osm, [STATION], 500)
    assert shape.id == "relation/7"
    assert len(shape.geometry.geoms) == 2
