// nav-pro.js - navigation screen: brand header, speed top-left, button column, next-stop card and trip bar
(function () {
  const top = $('top'), panel = $('panel'), wrap = $('mapwrap');
  const st = document.createElement('style');
  st.textContent =
    '#top{background:#06286e !important;gap:8px}' +
    '#navBack,#navTitle{display:none !important}' +
    '.npBrand{flex:1;display:flex;align-items:center;gap:8px;font-size:19px;font-weight:800;font-style:italic}.npBrand b{color:#ffd21f}' +
    '#npReports{background:none;border:0;border-left:1px solid #ffffff55;color:#fff;font-size:11px;line-height:1.15;text-align:left;padding:2px 0 2px 10px;display:flex;align-items:center;gap:6px}' +
    '#top>button.back:not(#navBack){margin:0 !important}' +
    '#communityReportButton{display:none !important}' +
    '#manBar{position:relative;padding-right:48px !important}' +
    '#npClose{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:50%;border:2px solid #fff;background:none;color:#fff;font-size:18px;padding:0}' +
    '#spdW{top:calc(var(--topH,54px) + 8px) !important;bottom:auto !important;align-items:center !important}' +
    '#lateChip{right:8px !important;cursor:pointer}' +
    '#navCol{top:calc(var(--topH,54px) + 42px) !important;bottom:auto !important;gap:6px !important}' +
    '#navCol .mbtn{width:42px;height:42px;background:#0b1a38;color:#fff}#navCol .mbtn.on{background:#1677ff}' +
    '#navCol #bCmp{position:static !important;top:auto !important}' +
    '#b3d{flex-direction:column}#b3d span{font-size:12px;line-height:13px;color:#8fa0c4}#b3d span.sel{color:#4da3ff}#navCol #b3d.on{background:#0b1a38}' +
    '#npCard #stopTxt{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:16px}' +
    '#panel{background:#071a44 !important;padding:6px 8px calc(4px + env(safe-area-inset-bottom)) !important}' +
    '#npCard{background:#0d2150;border:1px solid #223a72;border-radius:14px;padding:6px 10px;margin:0 0 6px;gap:10px}' +
    '#npCard .ico{background:none;font-size:26px}' +
    '#npCard>div:nth-child(2){flex:1;min-width:0}' +
    '#npCard .npLabel{font-size:12px;color:#b9c6e6}' +
    '#npCard>.npLine{flex:none;text-align:center;border-left:1px solid #2b4480;padding-left:10px;font-size:12px}' +
    '.npLine b{display:block;min-width:48px;margin-top:2px;padding:3px 6px;border-radius:8px;background:#1677ff;font-size:19px}' +
    '#navBtns button{height:40px !important;border-radius:12px;background:#0d2150;border-color:#2b4480}' +
    '#navBtns button.on{background:#1677ff;border-color:#1677ff}' +
    '#status.ok,#ttRow,#say{display:none !important}' +
    '#npBar{display:flex;margin-top:6px;background:#0b1a38;border-radius:12px;padding:5px 0}' +
    '#npBar>div{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:10px;padding:0 8px}' +
    '#npBar>div+div{border-left:1px solid #2b4480}' +
    '#npBar b{display:block;font-size:18px;line-height:1.15}' +
    '#npBar small{display:block;font-size:12px;color:#b9c6e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#npBar .npTxt{min-width:0}#npBar svg{width:30px;height:30px;flex:none}#npBar i{font-style:normal;font-size:24px}';
  document.head.appendChild(st);

  function el(tag, id, html) {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (html) e.innerHTML = html;
    return e;
  }

  // ---------- header ----------
  const brand = el('div', null, '<svg viewBox="0 0 24 32" width="18" height="24"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#ffd21f"/><circle cx="12" cy="11.5" r="4.5" fill="#06286e"/></svg><span>TEC-nav <b>Pro</b></span>');
  brand.className = 'npBrand';
  const reports = el('button', 'npReports',
    '<svg viewBox="0 0 32 32" width="28" height="28"><path d="M16 4L30 28H2Z" fill="#fbbc04" stroke="#fbbc04" stroke-width="3" stroke-linejoin="round"/><path d="M16 13v12M10 19h12" stroke="#202124" stroke-width="3" stroke-linecap="round"/></svg><span>Road<br>Reports</span>');
  reports.onclick = function () { if (window.openReports) window.openReports(); };
  top.insertBefore(brand, $('navTitle'));
  top.insertBefore(reports, $('navTitle').nextSibling);

  const close = el('button', 'npClose', '✕');
  close.setAttribute('aria-label', 'Quitter la navigation');
  close.onclick = function () { $('navBack').onclick(); };
  $('manBar').insertBefore(close, $('manBar').firstChild);

  // ---------- map buttons ----------
  const col = $('bLoc').parentNode;
  col.id = 'navCol';
  col.insertBefore($('bCmp'), col.firstChild);
  const _applyTilt = applyTilt;
  applyTilt = function () {
    _applyTilt();
    const b = $('b3d');
    b.innerHTML = '<span' + (tilt3d ? '' : ' class="sel"') + '>2D</span><span' + (tilt3d ? ' class="sel"' : '') + '>3D</span>';
  };
  applyTilt();

  // ---------- next stop card, buttons, trip bar ----------
  const card = $('stopTxt').closest('.row');
  card.id = 'npCard';
  card.querySelector('.ico').textContent = '🚌';
  const label = el('div', null, 'Prochain arrêt :');
  label.className = 'npLabel';
  $('stopTxt').parentNode.insertBefore(label, $('stopTxt'));
  const badge = el('div', null, 'Ligne<b></b>');
  badge.className = 'npLine';
  card.appendChild(badge);
  document.querySelector('#panel .btns').id = 'navBtns';
  const bar = el('div', 'npBar',
    '<div><i>🏁</i><div class="npTxt"><b id="npMin">—</b><small id="npKm"></small></div></div>' +
    '<div><span id="npIco"></span><div class="npTxt"><b id="npDist">—</b><small id="npMan"></small></div></div>');
  panel.appendChild(bar);

  // the panel stays fully visible: everything on it is compact now
  openPanel = closePanel = function () { panel.classList.remove('min'); };
  openPanel();

  // seconds of driving from here to a point of the line: from the timetable, else about 25 km/h
  function secondsTo(along) {
    if (tt.state === 'ok' && tt.sel) {
      const a = schedAt(tt.sel, nav.along), b = schedAt(tt.sel, along);
      if (a != null && b != null) return { s: Math.max(0, b - a), approx: false };
    }
    return { s: Math.max(0, along - nav.along) / (25 / 3.6), approx: true };
  }
  function minutes(t) { return (t.approx ? '≈ ' : '') + Math.max(1, Math.round(t.s / 60)) + ' min'; }

  function update() {
    $('npIco').innerHTML = $('manIco').innerHTML;
    $('npDist').textContent = $('manSub').textContent.replace(/^(dans|à) /, '').replace(/ de l’itinéraire$/, '');
    $('npMan').textContent = $('manTxt').textContent;
    const on = nav && nav.along != null && !(nav.offCount >= 3);
    if (!on) { $('npMin').textContent = '—'; $('npKm').textContent = ''; return; }
    const end = secondsTo(route.total);
    $('npMin').textContent = minutes(end);
    $('npKm').textContent = fmtDist(Math.max(0, route.total - nav.along)) + ' • ' + hhmm2(nowSecs() + end.s);
    const i = route.stops.findIndex(function (s) { return s.name === $('stopTxt').textContent && s.along >= nav.along - 100; });
    if (i >= 0) {
      $('stopSub').textContent = $('stopSub').textContent.replace(/^Prochain arrêt • /, '')
        .replace(/ • (\d+\/\d+)$/, ' • ' + minutes(secondsTo(route.stops[i].along)) + ' • $1');
    }
  }
  const _startNav = startNav;
  startNav = function (line) {
    _startNav.apply(this, arguments);
    openPanel();
    badge.querySelector('b').textContent = line.short;
    $('npMin').textContent = $('npDist').textContent = '—';
    $('npKm').textContent = $('npMan').textContent = ''; $('npIco').innerHTML = '';
  };
  const _onFix = onFix;
  onFix = function () { _onFix.apply(this, arguments); if (nav) update(); };
  $('ttRow') && ($('ttRow').style.display = 'none');
  document.addEventListener('click', function (e) { if (e.target.id === 'lateChip') openCourses(); });
})();
window.__navProLoaded = true;
// END nav-pro.js
