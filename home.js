// home.js - start page: brand, hero, big search, quick filters, favourites, lines near me
function linesNear(data, lat, lon, radius) {
  const ky = 111195, kx = ky * Math.cos(lat * Math.PI / 180);
  const dist = function (shape) {
    let best = Infinity;
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i], b = shape[i + 1] || a;
      const ax = (a[1] - lon) * kx, ay = (a[0] - lat) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky;
      const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return best;
  };
  const out = [];
  data.forEach(function (r) {
    const d = Math.min.apply(null, r.patterns.map(function (p) { return dist(p.shape || []); }));
    if (d <= radius) out.push({ line: r, dist: d });
  });
  return out.sort(function (a, b) { return a.dist - b.dist; });
}

(function () {
  if (typeof document === 'undefined') return;
  const FAV = 'tec_fav', header = document.querySelector('#s-list header'), q = $('q');
  let favs = [], near = null;                     // near: lines around the GPS position, when shown
  try { favs = JSON.parse(localStorage.getItem(FAV) || '[]'); } catch (e) {}

  const st = document.createElement('style');
  st.textContent =
    '#s-list{background:#0a1630}' +
    '#s-list header{padding:0}' +
    '#s-list header>h1,#s-list header>.gear,#s-list header>div:not([class^=hp]){display:none}' +
    '.hpTop{display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top)) 12px 8px;background:#06286e}' +
    '.hpName{flex:1;font-size:21px;font-weight:800;font-style:italic}.hpName b{color:#ffd21f}' +
    '.hpName small{font-size:11px;font-weight:400;font-style:normal;color:#b9c6e6;margin-left:5px}' +
    '.hpTop button{background:none;border:0;border-left:1px solid #ffffff55;color:#fff;font-size:12px;line-height:1.15;padding:2px 0 2px 12px;display:flex;align-items:center;gap:6px;text-align:left}' +
    '.hpHero{position:relative}.hpHero svg{display:block;width:100%;height:120px}' +
    '.hpHero span{position:absolute;right:10px;bottom:30px;text-align:right;font-weight:700;font-style:italic;font-size:14px;text-shadow:0 1px 4px #000}' +
    '.hpSearch{position:relative;margin:8px 12px 0}' +
    '#s-list header #q{padding:15px 44px;font-size:17px;border-radius:28px;border:2px solid #2d7ff9;background:#0d2150}' +
    '#q::-webkit-search-cancel-button{display:none}' +
    '.hpSearch i{position:absolute;left:16px;top:50%;transform:translateY(-50%);font-style:normal;pointer-events:none}' +
    '.hpSearch button{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:34px;height:34px;border-radius:50%;border:0;background:#ffffff1f;color:#fff;font-size:18px}' +
    '#chips{flex:none;padding:10px 12px;gap:5px}' +
    '#chips .chip,#chips select{flex:none;text-align:center;padding:10px 8px;border-radius:999px;background:#0d2150;border:1px solid #2b4480;color:#fff;font-size:13px}' +
    '#chips .chip.on,#chips select.on{background:#1677ff;border-color:#1677ff;font-weight:700}' +
    '#chips select{font-family:inherit;flex:1;min-width:100px;width:0;padding-left:6px;padding-right:2px}' +
    '#items{padding:0 12px 8px}' +
    '#items .item{background:#12244d;border:1px solid #223a72;padding:11px 8px 11px 12px}' +
    '#items .item>div:nth-child(2){flex:1;min-width:0}' +
    '#items .badge{background:#1677ff;font-size:22px;padding:10px 6px}' +
    '#items .t{font-weight:700}' +
    '#items .fav{flex:none;background:none;border:0;color:#7f93c4;font-size:24px;padding:6px 4px}' +
    '#items .fav.on{color:#ffd21f}' +
    '#items .go{color:#fff;font-size:24px}' +
    '#s-list .note{padding:3px 12px;font-size:9px;text-align:center}' +
    '.hpBar{display:flex;background:#071a44;padding:4px 0 calc(4px + env(safe-area-inset-bottom))}' +
    '.hpBar button{flex:1;background:none;border:0;color:#fff;font-size:14px;padding:10px}' +
    '.hpBar button+button{border-left:1px solid #ffffff33}.hpBar button.on{color:#4da3ff;font-weight:700}';
  document.head.appendChild(st);

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }

  // ---------- header ----------
  const version = header.querySelector('h1 span');
  const top = el('div', 'hpTop',
    '<svg viewBox="0 0 24 32" width="24" height="32"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#ffd21f"/><circle cx="12" cy="11.5" r="4.5" fill="#06286e"/></svg>' +
    '<div class="hpName">TEC-nav <b>Pro</b><small></small></div>' +
    '<button id="hpReports">👥<span>Road<br>Reports</span></button>');
  top.querySelector('small').textContent = version ? version.textContent : '';

  const hero = el('div', 'hpHero',
    '<svg viewBox="0 0 390 120" preserveAspectRatio="xMidYMid slice">' +
    '<defs><linearGradient id="hpSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f8fe0"/><stop offset="1" stop-color="#bfe0ff"/></linearGradient></defs>' +
    '<rect width="390" height="120" fill="url(#hpSky)"/>' +
    '<g fill="#5b6f8f"><path d="M286 78V42l10-30 10 30v36z"/><path d="M306 78V54h38l8 10v14z"/><path d="M250 78V60l14-10 14 10v18z"/><path d="M356 78V56l12-9 12 9v22z"/></g>' +
    '<g fill="#3f7d3a"><circle cx="232" cy="80" r="14"/><circle cx="254" cy="84" r="12"/><circle cx="350" cy="82" r="15"/><circle cx="378" cy="84" r="14"/><circle cx="20" cy="78" r="18"/></g>' +
    '<rect y="84" width="390" height="36" fill="#4a4f59"/><path d="M0 108H390" stroke="#fff" stroke-width="2" stroke-dasharray="18 14"/>' +
    '<rect x="28" y="36" width="170" height="62" rx="10" fill="#ffd21f"/>' +
    '<g fill="#173a66"><rect x="36" y="44" width="28" height="26" rx="3"/><rect x="68" y="44" width="28" height="26" rx="3"/><rect x="100" y="44" width="28" height="26" rx="3"/><rect x="132" y="44" width="28" height="26" rx="3"/><path d="M165 44h24q6 0 7 7l2 23h-33z"/></g>' +
    '<text x="42" y="88" font-size="14" font-weight="800" font-style="italic" fill="#06286e">TEC</text>' +
    '<g fill="#14161b" stroke="#c9ced8" stroke-width="4"><circle cx="64" cy="98" r="11"/><circle cx="164" cy="98" r="11"/></g></svg>' +
    '<span>Votre mobilité,<br>notre priorité</span>');

  const search = el('div', 'hpSearch', '<i>🔍</i>');
  const clear = el('button', null, '✕');
  clear.setAttribute('aria-label', 'Effacer la recherche');
  header.insertBefore(top, header.firstChild);
  header.insertBefore(hero, top.nextSibling);
  header.insertBefore(search, q);
  search.appendChild(q); search.appendChild(clear);
  q.placeholder = 'Rechercher une ligne (ex. 6, Gare)';

  // the picture makes room for the results while searching
  function fit() { hero.style.display = q.value || document.activeElement === q ? 'none' : ''; clear.style.display = q.value ? '' : 'none'; }
  ['input', 'focus', 'blur'].forEach(function (ev) { q.addEventListener(ev, fit); });
  clear.onclick = function () { q.value = ''; fit(); renderList(); };
  fit();

  // ---------- bottom bar ----------
  const bar = el('div', 'hpBar');
  const bPos = el('button', null, '◎ Ma position'), bSet = el('button', null, '⚙ Paramètres');
  bar.appendChild(bPos); bar.appendChild(bSet);
  $('s-list').appendChild(bar);
  bSet.onclick = function () { openSettings(); };

  function locate(done, fail) {
    if (!navigator.geolocation) { fail(); return; }
    navigator.geolocation.getCurrentPosition(function (p) { done(p.coords.latitude, p.coords.longitude); }, fail,
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
  }
  function setNear(list) {
    near = list;
    bPos.classList.toggle('on', !!list);
    renderChips(); renderList();
  }
  bPos.onclick = function () {
    if (near) { setNear(null); return; }
    bPos.textContent = '◎ Recherche GPS…';
    const reset = function () { bPos.textContent = '◎ Ma position'; };
    locate(function (lat, lon) {
      reset(); q.value = ''; agencyFilter = ''; fit();
      setNear(linesNear(DATA, lat, lon, 500));
    }, function () { reset(); banner('Position GPS indisponible.'); setTimeout(function () { const b = $('errbar'); if (b) b.remove(); }, 4000); });
  };
  top.querySelector('#hpReports').onclick = function () {
    if (!window.openReports) return;
    window.openReports();
    locate(function (lat, lon) { spd.last = { lat: lat, lon: lon, t: Date.now() }; }, function () {});
  };

  // ---------- filters and line cards ----------
  renderChips = function () {
    const box = $('chips'); box.innerHTML = '';
    const chip = function (text, on, click) {
      const c = el('div', 'chip' + (on ? ' on' : ''));
      c.textContent = text; c.onclick = click; box.appendChild(c);
    };
    const pick = function (k) { near = null; bPos.classList.remove('on'); agencyFilter = k; renderChips(); renderList(); };
    chip('📍 Adresse', false, openAddr);
    chip('Toutes', !near && !agencyFilter, function () { pick(''); });
    chip('★ Favoris', !near && agencyFilter === 'FAV', function () { pick('FAV'); });
    const sel = el('select');
    const options = [['', 'Région']].concat(Object.entries(AGENCIES).filter(function (e) { return DATA.some(function (r) { return r.agency === e[0]; }); }));
    if (agencyFilter === 'GPX') options.push(['GPX', 'GPX']);
    options.forEach(function (o) { const opt = el('option'); opt.value = o[0]; opt.textContent = o[1]; sel.appendChild(opt); });
    sel.value = near || agencyFilter === 'FAV' ? '' : agencyFilter;
    if (sel.value) sel.className = 'on';
    sel.onchange = function () { pick(sel.value); };
    box.appendChild(sel);
  };

  renderList = function () {
    const text = norm(q.value.trim()), box = $('items'); box.innerHTML = '';
    let list = near ? near.map(function (n) { return n.line; }) : DATA.filter(function (r) {
      return !agencyFilter || (agencyFilter === 'FAV' ? favs.indexOf(r.id) >= 0 : r.agency === agencyFilter);
    });
    if (text) {
      const rank = function (r) { const s = norm(r.short); return s === text ? 0 : (s.startsWith(text) ? 1 : 2); };
      list = list.filter(function (r) { return norm(r.short).startsWith(text) || norm(r.short + ' ' + r.long).includes(text); })
        .sort(function (a, b) { return rank(a) - rank(b); });
    }
    if (!list.length) {
      box.appendChild(el('div', 'msg', near && !text ? 'Aucune ligne à moins de 500 m.' :
        (agencyFilter === 'FAV' && !text ? 'Aucun favori. Touchez ☆ à côté d’une ligne.' : 'Aucune ligne trouvée.')));
      return;
    }
    list.slice(0, 150).forEach(function (r) {
      const card = el('div', 'item', '<div class="badge"></div><div><div class="t"></div><div class="s"></div></div><button class="fav"></button><span class="go">›</span>');
      card.querySelector('.badge').textContent = r.short;
      card.querySelector('.t').textContent = r.long;
      const found = near && near.find(function (n) { return n.line === r; });
      card.querySelector('.s').textContent = (found ? 'à ' + Math.round(found.dist) + ' m · ' : '') +
        (r.agency === 'GPX' ? 'Itinéraire GPX · ' + r.file : (AGENCIES[r.agency] ? 'TEC ' + AGENCIES[r.agency] : r.id));
      const star = card.querySelector('.fav');
      const paint = function () {
        const on = favs.indexOf(r.id) >= 0;
        star.textContent = on ? '★' : '☆'; star.classList.toggle('on', on);
        star.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris');
      };
      paint();
      star.onclick = function (e) {
        e.stopPropagation();
        favs = favs.indexOf(r.id) >= 0 ? favs.filter(function (id) { return id !== r.id; }) : favs.concat(r.id);
        try { localStorage.setItem(FAV, JSON.stringify(favs)); } catch (err) {}
        if (agencyFilter === 'FAV') renderList(); else paint();
      };
      card.onclick = function () { pickLine(r); };
      box.appendChild(card);
    });
    if (list.length > 150) box.appendChild(el('div', 'msg', 'Affichage de 150 sur ' + list.length + '. Précisez la recherche.'));
  };

  renderChips();
  if (DATA.length) renderList();
  window.__homeLoaded = true;
})();
// END home.js
