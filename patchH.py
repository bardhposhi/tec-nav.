# patchH.py - community road reports ("Signaler")
import pathlib
import shutil

ASSETS = pathlib.Path('app/src/main/assets')
index = ASSETS / 'index.html'
missing = 0

html = index.read_text(encoding='utf-8')
old = '<script src="ux12.js"></script>'
if old in html:
    html = html.replace(old, old + '\n<script src="reports-config.js"></script>\n<script src="community-reports.js"></script>', 1)
    index.write_text(html.replace('>v7.2<', '>v7.3<', 1), encoding='utf-8')
else:
    missing += 1
    print('!! NON TROUVE dans index.html :', old)

for name in ('reports-config.js', 'community-reports.js'):
    shutil.copyfile(name, ASSETS / name)
print('patchH termine, motifs manquants :', missing)
