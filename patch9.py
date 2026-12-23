# patch9.py - compact panel (map >= half of the screen) + speed limits and alerts (speed.js)
import pathlib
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

COMPACT = '''<style>
#mapwrap{min-height:50vh}
#panel{padding:6px 12px calc(6px + env(safe-area-inset-bottom));max-height:46vh;overflow-y:auto}
.ico{width:34px;height:34px;font-size:20px;border-radius:9px}
.row{gap:10px;margin-bottom:4px}
.row>div:last-child{min-width:0;flex:1}
.big{font-size:17px;line-height:1.12}
.small{font-size:12px}
#manTxt,#stopTxt,#rtVeh,#rtEta,#ttRow,#devNote,#status,#say,#manSub,#stopSub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rtRow{font-size:12px !important;margin:0 0 4px !important}
#rtRow.open div{white-space:normal}
#ttRow{font-size:13px !important;margin:0 0 4px !important}
#devNote{font-size:12px !important;margin:0 0 4px !important}
#status{font-size:12px;margin:0 0 5px}
.btns{gap:6px}
.btns button{padding:8px 2px;font-size:12px}
#say{font-size:11px;margin-top:3px;min-height:0}
#top{padding:calc(4px + env(safe-area-inset-top)) 8px 4px}
#top .ttl{-webkit-line-clamp:1;font-size:14px}
#top .back{font-size:20px;padding:2px 8px}
</style></head>'''

edit(A + 'index.html', [
    ('>v6.4<', '>v6.5<'),
    ('</head>', COMPACT),
    ('<script src="ux5.js"></script>', '<script src="ux5.js"></script>\n<script src="speed.js"></script>'),
])

edit(A + 'app.js', [
    ('if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy);',
     'window.__gpsSpeed = p.coords.speed; if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy);'),
])

edit(A + 'ux2.js', [
    ("""'<div style="color:#9aa3b2;margin-top:22px">Données en direct (internet mobile)</div>' +""",
     """'<div style="color:#9aa3b2;margin-top:22px">Alerte vocale de vitesse</div>' +
    '<button id="spdOn" style="' + bs + '">Activée</button><button id="spdOff" style="' + bs + '">Désactivée</button>' +
    '<div style="color:#9aa3b2;margin-top:22px">Données en direct (internet mobile)</div>' +"""),
])

print('patch9 termine, motifs manquants :', missing)
