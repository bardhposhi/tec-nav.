// nav-ui.js - next manoeuvre under the line title, with a large turn arrow
(function () {
  const top = $('top'), bar = $('manIco').closest('.row'), wrap = $('mapwrap');
  bar.id = 'manBar';
  top.appendChild(bar);

  const st = document.createElement('style');
  st.textContent = '#top{flex-wrap:wrap}' +
    '#manBar{flex-basis:100%;margin:4px 0 2px;padding:8px 10px;gap:12px;border-radius:14px;background:#0b6b45}' +
    '#manBar.off{background:#a3261f}' +
    '#manBar #manIco{width:56px;height:56px;background:rgba(0,0,0,.22);border-radius:12px;font-size:32px}' +
    '#manBar>div:last-child{display:flex;flex-direction:column-reverse;flex:1;min-width:0}' +      // distance above the instruction
    '#manBar #manSub,#manBar #manTxt{white-space:normal}' +
    '#manBar #manSub{font-size:23px;font-weight:700;line-height:1.2;color:#fff}' +
    '#manBar #manTxt{font-size:16px;font-weight:500;line-height:1.25;color:#fff}' +
    '#bCmp,#lateChip{top:calc(var(--topH, 54px) + 6px) !important}';
  document.head.appendChild(st);
  if (window.ResizeObserver) new ResizeObserver(function () {
    if (top.offsetHeight) wrap.style.setProperty('--topH', top.offsetHeight + 'px');
  }).observe(top);

  const TURNS = {
    '⬆': 'M12 21V4M5.5 10.5L12 4l6.5 6.5',
    '➡': 'M6 21v-8a4 4 0 0 1 4-4h9M14 4l5 5-5 5',
    '⬅': 'M18 21v-8a4 4 0 0 0-4-4H5M10 4L5 9l5 5',
    '↗': 'M8 21v-8l9-9M9 4h8v8',
    '↖': 'M16 21v-8L7 4M15 4H7v8',
    '↩': 'M17 21V9a5 5 0 0 0-10 0v8M3 13l4 4 4-4'
  };
  function roundaboutSvg() {
    const m = route.mans.find(x => (x.end || x.along) > (nav && nav.along || 0) - 10) || {};
    return '<svg viewBox="0 0 24 24" width="50" height="50" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="6"/><path d="M12 23v-5"/>' +
      '<path d="M12 6V1M9 3.5L12 .8l3 2.7" transform="rotate(' + Math.round(m.delta || 0) + ' 12 12)"/>' +
      '<text x="12" y="15" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff" stroke="none">' + (m.exit || '') + '</text></svg>';
  }
  function drawTurn() {
    const ico = $('manIco'), key = ico.textContent;
    if (ico.firstElementChild) return;
    bar.classList.toggle('off', key === '⚠');
    if (key === '⟳') ico.innerHTML = roundaboutSvg();
    else if (TURNS[key]) ico.innerHTML = '<svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="' + TURNS[key] + '"/></svg>';
  }
  const _startNav = startNav;
  startNav = function () { _startNav.apply(this, arguments); drawTurn(); };
  const _onFix = onFix;
  onFix = function () { _onFix.apply(this, arguments); drawTurn(); };

  // On the line, take the heading from the road itself so the route always runs ahead of the arrow.
  const _setHeading = setHeading;
  setHeading = function (lat, lon) {
    if (!route || !nav || nav.along == null || nav.offCount > 0) return _setHeading(lat, lon);
    const from = Math.min(nav.along, route.total - 20), a = posAt(route, from), b = posAt(route, from + 20);
    const road = bearing(a[0], a[1], b[0], b[1]);
    if (lastFix && hav(lastFix[0], lastFix[1], lat, lon) >= 4) {
      const moved = bearing(lastFix[0], lastFix[1], lat, lon);
      if (Math.abs((moved - road + 540) % 360 - 180) > 120) return _setHeading(lat, lon);   // driving the other way
    }
    lastFix = [lat, lon];
    rot += ((road - rot % 360 + 540) % 360) - 180;
    const el = document.getElementById('uarrow');
    if (el) el.style.transform = 'rotate(' + Math.round(rot) + 'deg)';
    rotMap(headUp ? -rot : 0);
  };
})();
window.__navUiLoaded = true;
// END nav-ui.js
