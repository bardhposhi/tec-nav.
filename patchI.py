# patchI.py - manoeuvre banner at the top, turn arrows
import pathlib
import shutil

ASSETS = pathlib.Path('app/src/main/assets')
index = ASSETS / 'index.html'
missing = 0

html = index.read_text(encoding='utf-8')
old = '<script src="community-reports.js"></script>'
if old in html:
    html = html.replace(old, old + '\n<script src="roundabouts.js"></script>\n<script src="nav-ui.js"></script>', 1)
    html = html.replace('<script src="nav-ui.js"></script>', '<script src="nav-ui.js"></script>\n<script src="smooth.js"></script>', 1)
    html = html.replace('<script src="smooth.js"></script>', '<script src="smooth.js"></script>\n<script src="home.js"></script>', 1)
    html = html.replace('<script src="home.js"></script>', '<script src="home.js"></script>\n<script src="nav-pro.js"></script>', 1)
    index.write_text(html.replace('>v7.3<', '>v7.9<', 1), encoding='utf-8')
else:
    missing += 1
    print('!! NON TROUVE dans index.html :', old)

for name in ('speed.js', 'roundabouts.js', 'nav-ui.js', 'smooth.js', 'home.js', 'nav-pro.js'):
    shutil.copyfile(name, ASSETS / name)
print('patchI termine, motifs manquants :', missing)
