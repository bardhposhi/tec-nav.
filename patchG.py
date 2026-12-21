import pathlib
import shutil

ASSETS = pathlib.Path('app/src/main/assets')
index = ASSETS / 'index.html'

if not index.is_file():
    raise SystemExit('APK assets are missing; run the base build steps first.')

html = index.read_text(encoding='utf-8')
old = '<script src="ux11.js"></script>'
new = old + '\n<script src="reports-config.js"></script>\n<script src="community-reports.js"></script>'
if new not in html:
    if old not in html:
        raise SystemExit('Could not locate ux11.js script tag in generated index.html.')
    html = html.replace(old, new, 1)
    html = html.replace('>v7.1<', '>v7.2<', 1)
    index.write_text(html, encoding='utf-8')

shutil.copyfile('reports-config.js', ASSETS / 'reports-config.js')
shutil.copyfile('community-reports.js', ASSETS / 'community-reports.js')
