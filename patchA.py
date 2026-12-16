# patchA.py - app icon (TEC Nav, yellow/red), growing version numbers, roomier panel
import pathlib, struct, zlib, math
missing = 0

def edit(path, pairs):
    global missing
    p = pathlib.Path(path)
    s = p.read_text(encoding='utf-8')
    for old, new in pairs:
        if old in s:
            s = s.replace(old, new)
        else:
            missing += 1
            print('!! NON TROUVE dans', path, ':', old[:70])
    p.write_text(s, encoding='utf-8')

A = 'app/src/main/assets/'

# ---------- version numbers grow with every build, so a new APK installs over the old one ----------
edit('app/build.gradle', [
    ('versionCode 1', 'versionCode Integer.parseInt(System.getenv("GITHUB_RUN_NUMBER") ?: "1")'),
    ('versionName "1.0"', 'versionName "1.0." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")'),
])

# ---------- page tweaks ----------
edit(A + 'index.html', [
    ('>v6.5<', '>v6.6<'),
    ('</head>', '<style>#rtEta{display:none} #rtRow.open #rtEta{display:block} #say{display:none} .btns button{padding:7px 2px}</style></head>'),
])
# ---------- icon: pure Python PNG writer, no extra libraries ----------
YELLOW, RED, WHITE = (255, 200, 0, 255), (211, 47, 47, 255), (255, 255, 255, 255)

def rect(x0, y0, x1, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
def rrect(x0, y0, x1, y1, r):
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(0, 91, 10):
            a = math.radians(a0 + i); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts
def ring(cx, cy, ro, ri, a0, a1):
    pts = []
    for i in range(0, 41):
        a = math.radians(a0 + (a1 - a0) * i / 40); pts.append((cx + ro * math.cos(a), cy + ro * math.sin(a)))
    for i in range(40, -1, -1):
        a = math.radians(a0 + (a1 - a0) * i / 40); pts.append((cx + ri * math.cos(a), cy + ri * math.sin(a)))
    return pts

def letter(ch, x, y, w, h):
    f = lambda pts: [(x + px * w / 100.0, y + py * h / 100.0) for px, py in pts]
    if ch == 'T': return [f(rect(0, 0, 100, 22)), f(rect(39, 0, 61, 100))]
    if ch == 'E': return [f(rect(0, 0, 22, 100)), f(rect(0, 0, 100, 20)), f(rect(0, 40, 80, 60)), f(rect(0, 80, 100, 100))]
    if ch == 'C': return [f(ring(52, 50, 50, 28, 40, 320))]
    if ch == 'N': return [f(rect(0, 0, 22, 100)), f(rect(78, 0, 100, 100)), f([(0, 0), (22, 0), (100, 100), (78, 100)])]
    if ch == 'A': return [f([(0, 100), (22, 100), (62, 0), (38, 0)]), f([(100, 100), (78, 100), (38, 0), (62, 0)]), f(rect(28, 62, 72, 78))]
    if ch == 'V': return [f([(0, 0), (24, 0), (62, 100), (38, 100)]), f([(100, 0), (76, 0), (38, 100), (62, 100)])]
    return []

def design(background):
    shapes = []                                   # (color, polygon) in a 432 x 432 frame
    if background: shapes.append((YELLOW, rrect(0, 0, 432, 432, 80)))
    x = 96
    for ch in 'TEC':
        for poly in letter(ch, x, 112, 68, 96): shapes.append((RED, poly))
        x += 86
    shapes.append((RED, rrect(96, 226, 336, 306, 22)))
    x = 142
    for ch in 'NAV':
        for poly in letter(ch, x, 244, 40, 44): shapes.append((WHITE, poly))
        x += 54
    return shapes

def render(shapes, size, zoom, ss=3):
    W = size * ss
    buf = bytearray(W * W * 4)
    k = (size / 432.0) * zoom * ss
    off = W / 2.0
    for color, poly in shapes:
        pts = [((px - 216) * k + off, (py - 216) * k + off) for px, py in poly]
        ys = [p[1] for p in pts]
        n = len(pts)
        for y in range(max(0, int(min(ys))), min(W, int(max(ys)) + 1)):
            yc = y + 0.5
            xs = []
            for i in range(n):
                (xa, ya), (xb, yb) = pts[i], pts[(i + 1) % n]
                if (ya <= yc < yb) or (yb <= yc < ya):
                    xs.append(xa + (yc - ya) * (xb - xa) / (yb - ya))
            xs.sort()
            for j in range(0, len(xs) - 1, 2):
                a, b = max(0, int(xs[j] + 0.5)), min(W, int(xs[j + 1] + 0.5))
                if b > a: buf[(y * W + a) * 4:(y * W + b) * 4] = bytes(color) * (b - a)
    out = bytearray(size * size * 4)
    n2 = ss * ss
    for y in range(size):
        for x in range(size):
            sr = sg = sb = sa = 0
            for dy in range(ss):
                base = ((y * ss + dy) * W + x * ss) * 4
                for dx in range(ss):
                    i = base + dx * 4; a = buf[i + 3]
                    sr += buf[i] * a; sg += buf[i + 1] * a; sb += buf[i + 2] * a; sa += a
            o = (y * size + x) * 4
            if sa:
                out[o] = sr // sa; out[o + 1] = sg // sa; out[o + 2] = sb // sa; out[o + 3] = sa // n2
    return bytes(out)

def png(size, rgba):
    raw = b''.join(b'\x00' + rgba[y * size * 4:(y + 1) * size * 4] for y in range(size))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')

try:
    res = pathlib.Path('app/src/main/res')
    for d in ('mipmap-xxxhdpi', 'mipmap-anydpi-v26', 'values'):
        (res / d).mkdir(parents=True, exist_ok=True)
    (res / 'mipmap-xxxhdpi' / 'ic_foreground.png').write_bytes(png(432, render(design(False), 432, 1.0)))
    (res / 'mipmap-xxxhdpi' / 'ic_launcher.png').write_bytes(png(192, render(design(True), 192, 1.35)))
    (res / 'values' / 'colors.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_bg">#FFC800</color>\n</resources>\n', encoding='utf-8')
    (res / 'mipmap-anydpi-v26' / 'ic_launcher.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_bg" />\n    <foreground android:drawable="@mipmap/ic_foreground" />\n</adaptive-icon>\n', encoding='utf-8')
    edit('app/src/main/AndroidManifest.xml', [('android:icon="@android:drawable/ic_dialog_map"', 'android:icon="@mipmap/ic_launcher"')])
    print('icone creee')
except Exception as e:
    print('!! icone non creee :', e)

print('patchA termine, motifs manquants :', missing)
