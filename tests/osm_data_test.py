"""python3 tests/osm_data_test.py - roads.json from a tiny OpenStreetMap file."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import osm_data  # noqa: E402

XML = '''<?xml version="1.0"?><osm version="0.6">
<node id="1" lat="50.0000" lon="4.0000"/><node id="2" lat="50.0020" lon="4.0000"/>
<node id="3" lat="50.0010" lon="3.9990"/><node id="4" lat="50.0010" lon="4.0010"/>
<node id="5" lat="50.0005" lon="4.0001"><tag k="highway" v="speed_camera"/><tag k="maxspeed" v="50"/></node>
<node id="6" lat="50.0022" lon="4.0002"/><node id="7" lat="50.0024" lon="4.0000"/><node id="8" lat="50.0040" lon="4.0000"/>
<way id="1"><nd ref="1"/><nd ref="2"/><tag k="highway" v="primary"/><tag k="maxspeed" v="70"/>
  <tag k="maxspeed:backward" v="50"/></way>
<way id="2"><nd ref="3"/><nd ref="4"/><tag k="highway" v="residential"/><tag k="maxspeed" v="30"/></way>
<way id="3"><nd ref="2"/><nd ref="6"/><nd ref="7"/><nd ref="2"/><tag k="highway" v="primary"/><tag k="junction" v="roundabout"/></way>
<way id="4"><nd ref="7"/><nd ref="8"/><tag k="highway" v="primary"/><tag k="source:maxspeed" v="BE-WAL:rural"/></way>
</osm>'''

with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp, 'a.osm')
    with open(path, 'w') as f:
        f.write(XML)
    data = osm_data.build(osm_data.Corridor([[(50.0, 4.00003), (50.004, 4.00003)]]), [path])

speeds = sorted((f, b) for f, b, _ in data['roads'])
assert (70, 50) in speeds and (90, 90) in speeds, speeds
assert (30, 30) not in speeds, 'the crossing street does not follow the line'
assert data['cams'] == [[5000050, 400010, 50]], data['cams']
assert len(data['rings']) == 3, data['rings']   # the ring and the two roads touching it
print('OK osm_data')
