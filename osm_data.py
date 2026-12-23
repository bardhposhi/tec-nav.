# osm_data.py - build roads.json (speed limits, speed cameras, roundabouts along the bus lines)
# from OpenStreetMap extracts, so the app needs no map server while driving.
# Usage: python3 osm_data.py roads.json belgium.osm.pbf [more.osm.pbf ...]
import glob
import json
import math
import re
import sys
import xml.etree.ElementTree as ET

import osmium

NEAR = 35.0          # metres between a line and a road
ALIGN = 40.0         # degrees: the road must run in the direction of the line
CELL = 0.0005        # degrees (about 55 m x 35 m)
SKIP = re.compile(r'^(footway|cycleway|path|pedestrian|steps|track|bridleway|corridor|platform|'
                  r'construction|proposed|abandoned|razed|raceway|elevator)$')
IMPLICIT = {'be:urban': 50, 'be-wal:urban': 50, 'be-vlg:urban': 50, 'be-bru:urban': 30,
            'be:rural': 70, 'be-wal:rural': 90, 'be-vlg:rural': 70, 'be-bru:rural': 70,
            'be:motorway': 120, 'be:trunk': 120, 'be:living_street': 20, 'be:zone30': 30, 'be-bru:zone30': 30}


def parse_max(v):
    if v is None:
        return 0
    s = v.strip().lower()
    m = re.match(r'^(\d+)(\s*km/h)?$', s) or re.match(r'^[a-z-]+:(?:zone:?)?(\d+)$', s)
    if m:
        n = int(m.group(1))
        return n if 0 < n <= 130 else 0
    return IMPLICIT.get(s, 0)


def limits(tags):
    """(limit in the direction of the way, limit against it); 0 = not mapped."""
    base = 0
    for key in ('maxspeed', 'zone:maxspeed', 'maxspeed:type', 'source:maxspeed'):
        base = parse_max(tags.get(key))
        if base:
            break
    if not base:
        base = {'living_street': 20, 'motorway': 120}.get(tags.get('highway'), 0)
    return (parse_max(tags.get('maxspeed:forward')) or base,
            parse_max(tags.get('maxspeed:backward')) or base)


def metres(a, b):
    k = math.cos(math.radians(a[0])) * 111320
    return math.hypot((b[1] - a[1]) * k, (b[0] - a[0]) * 110540)


def heading(a, b):
    k = math.cos(math.radians(a[0])) * 111320
    return math.degrees(math.atan2((b[1] - a[1]) * k, (b[0] - a[0]) * 110540)) % 180


def cell(p):
    return (int(math.floor(p[0] / CELL)), int(math.floor(p[1] / CELL)))


def walk(a, b, step):
    n = max(1, int(math.ceil(metres(a, b) / step)))
    for i in range(n + 1):
        yield (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)


def shapes(lines='lines.json', gpx='gpx/*.gpx'):
    with open(lines, encoding='utf-8') as f:
        for r in json.load(f)['routes']:
            for p in r['patterns']:
                yield p['shape']
    for path in glob.glob(gpx):
        pts = [(float(e.get('lat')), float(e.get('lon'))) for e in ET.parse(path).iter()
               if e.tag.split('}')[-1] in ('trkpt', 'rtept')]
        yield pts


class Corridor:
    def __init__(self, lines):
        self.cells = {}
        seen = set()
        for shape in lines:
            for a, b in zip(shape, shape[1:]):
                if a == b:
                    continue
                h = heading(a, b)
                for p in walk(a, b, 15):
                    k = (round(p[0] * 10000), round(p[1] * 7000), int(h // 20))
                    if k not in seen:
                        seen.add(k)
                        self.cells.setdefault(cell(p), []).append((p[0], p[1], h))

    def near(self, p, h=None, dist=NEAR):
        cx, cy = cell(p)
        for x in (cx - 1, cx, cx + 1):
            for y in (cy - 1, cy, cy + 1):
                for q in self.cells.get((x, y), ()):
                    if h is not None and min(abs(h - q[2]), 180 - abs(h - q[2])) > ALIGN:
                        continue
                    if metres(p, q) <= dist:
                        return True
        return False

    def segment(self, a, b):
        h = heading(a, b)
        return any(self.near(p, h) for p in walk(a, b, 25))


def ways(path, entities=osmium.osm.WAY):
    fp = osmium.FileProcessor(path, osmium.osm.NODE | entities).with_locations()
    return fp.with_filter(osmium.filter.KeyFilter('highway'))


def e5(pts):
    """Delta encoded [lat, lon, dlat, dlon, ...] in 1e-5 degrees."""
    out, last = [], (0, 0)
    for p in pts:
        q = (round(p[0] * 1e5), round(p[1] * 1e5))
        out += [q[0] - last[0], q[1] - last[1]]
        last = q
    return out


def build(corridor, files):
    roads, cams, rings = [], {}, {}
    for path in files:
        ring_nodes = set()
        for o in ways(path):
            tags = dict(o.tags)
            if o.is_node():
                p = (o.location.lat, o.location.lon)
                if tags.get('highway') == 'speed_camera' and corridor.near(p):
                    cams[o.id] = [round(p[0] * 1e5), round(p[1] * 1e5), parse_max(tags.get('maxspeed'))]
                continue
            if not o.is_way() or SKIP.match(tags.get('highway', '')):
                continue
            pts = [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
            if tags.get('junction') in ('roundabout', 'circular') and any(corridor.near(p) for p in pts):
                ring_nodes.update(n.ref for n in o.nodes)
            fwd, bwd = limits(tags)
            run = []
            for a, b in zip(pts, pts[1:]):
                if corridor.segment(a, b):
                    run = run or [a]
                    run.append(b)
                elif run:
                    roads.append([fwd, bwd, e5(run)])
                    run = []
            if run:
                roads.append([fwd, bwd, e5(run)])
        # second pass: the roundabouts and every road leaving them
        for o in ways(path):
            if not o.is_way() or SKIP.match(o.tags.get('highway', '')):
                continue
            if not any(n.ref in ring_nodes for n in o.nodes) or not all(n.location.valid() for n in o.nodes):
                continue
            tags = {k: v for k, v in dict(o.tags).items()
                    if k in ('highway', 'junction', 'oneway', 'access', 'bus', 'psv')}
            rings[o.id] = [[n.ref for n in o.nodes], e5([(n.location.lat, n.location.lon) for n in o.nodes]), tags]
    return {'v': 1, 'roads': roads, 'cams': list(cams.values()), 'rings': list(rings.values())}


def main(out, files):
    data = build(Corridor(shapes()), files)
    total = known = 0.0
    for fwd, bwd, d in data['roads']:
        lat = lon = 0
        prev = None
        for i in range(0, len(d), 2):
            lat, lon = lat + d[i], lon + d[i + 1]
            p = (lat / 1e5, lon / 1e5)
            if prev:
                m = metres(prev, p)
                total += m
                known += m if fwd or bwd else 0
            prev = p
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, separators=(',', ':'))
    print('roads.json: %d km of road, %d%% with a speed limit, %d cameras, %d roundabout ways' % (
        total / 1000, 100 * known / total if total else 0, len(data['cams']), len(data['rings'])))
    if not known:
        sys.exit('No speed limit found: refusing to build an APK without them.')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
