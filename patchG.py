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

app_js = ASSETS / 'app.js'
text = app_js.read_text(encoding='utf-8')
text = text.replace(
    "p => { window.__gpsSpeed = p.coords.speed; if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },",
    "p => { if (p.coords.accuracy && p.coords.accuracy > 100) return; "
    "window.__gpsSpeed = p.coords.speed != null && p.coords.speed >= 0 && p.coords.speed < 75 ? p.coords.speed : null; "
    "if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },"
)
text = text.replace(
    "p => { if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },",
    "p => { if (p.coords.accuracy && p.coords.accuracy > 100) return; "
    "window.__gpsSpeed = p.coords.speed != null && p.coords.speed >= 0 && p.coords.speed < 75 ? p.coords.speed : null; "
    "if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },"
)
text = text.replace(
    "speechSynthesis.cancel(); speechSynthesis.speak(u);",
    "speechSynthesis.speak(u);"
)
text = text.replace(
    "userMarker.setLatLng([lat, lon]);\n    if (follow) map.setView([lat, lon], Math.max(map.getZoom(), 16), { animate: false });",
    "const projected = posAt(route, st.along);\n    userMarker.setLatLng(projected);\n"
    "if (follow) { const center = map.getCenter(); "
    "const moved = hav(center.lat, center.lng, projected[0], projected[1]); "
    "if (moved > 35) map.panTo(projected, { animate: false }); }"
)
text = text.replace(
    "userMarker.setLatLng([lat, lon]);\n    if (follow) map.setView([lat, lon], window.__navZoom || Math.max(map.getZoom(), 16), { animate: false });",
    "const projected = posAt(route, st.along);\n    userMarker.setLatLng(projected);\n"
    "if (follow) { const center = map.getCenter(); "
    "const moved = hav(center.lat, center.lng, projected[0], projected[1]); "
    "if (moved > 35) map.panTo(projected, { animate: false }); }"
)
app_js.write_text(text, encoding='utf-8')

core_js = ASSETS / 'core.js'
text = core_js.read_text(encoding='utf-8')
text = text.replace('walkIdx(route, i, -1, 20)', 'walkIdx(route, i, -1, 12)')
text = text.replace('walkIdx(route, i, 1, 20)', 'walkIdx(route, i, 1, 12)')
text = text.replace('cum[cand[e + 1].i] - cum[cand[e].i] <= 40', 'cum[cand[e + 1].i] - cum[cand[e].i] <= 28')
text = text.replace('Math.abs(d) >= 30', 'Math.abs(d) >= 22')
text = text.replace('Math.abs(d) >= 35', 'Math.abs(d) >= 25')
text = text.replace(
    "tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, \"tecnav\")",
    "tts.speak(text, TextToSpeech.QUEUE_ADD, null, \"tecnav\")"
)
core_js.write_text(text, encoding='utf-8')

main_activity = pathlib.Path('app/src/main/java/com/bardh/tecnav/MainActivity.java')
if main_activity.is_file():
    source = main_activity.read_text(encoding='utf-8')
    source = source.replace(
        'tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "tecnav");',
        'tts.speak(text, TextToSpeech.QUEUE_ADD, null, "tecnav");'
    )
    main_activity.write_text(source, encoding='utf-8')

shutil.copyfile('reports-config.js', ASSETS / 'reports-config.js')
shutil.copyfile('community-reports.js', ASSETS / 'community-reports.js')
