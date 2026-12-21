(function () {
  const CONFIG = window.TEC_REPORTS_CONFIG || {};
  const STORAGE_KEY = 'tec_community_reports';
  const SESSION_KEY = 'tec_reports_session';
  const TYPES = {
    traffic: { label: 'Circulation dense', icon: '🚗', color: '#ff9f0a', hours: 0.5 },
    roadwork: { label: 'Travaux', icon: '🚧', color: '#ff9f0a', hours: 12 },
    police: { label: 'Police / contrôle routier', icon: '👮', color: '#5e9cff', hours: 1 },
    radar: { label: 'Radar mobile', icon: '📷', color: '#ff453a', hours: 1 },
    crash: { label: 'Accident', icon: '⚠️', color: '#ff453a', hours: 2 },
    hazard: { label: 'Danger sur la route', icon: '🛑', color: '#bf5af2', hours: 2 }
  };
  let layer = null;
  let panel = null;
  let status = null;
  let refreshTimer = null;
  let refreshBusy = false;
  let reports = [];

  function cloudReady() {
    return typeof CONFIG.supabaseUrl === 'string' && CONFIG.supabaseUrl.startsWith('https://') &&
      typeof CONFIG.supabaseAnonKey === 'string' && CONFIG.supabaseAnonKey.length > 10;
  }

  function validReport(report) {
    return report && TYPES[report.kind] &&
      Number.isFinite(Number(report.lat)) && Number.isFinite(Number(report.lon)) &&
      Math.abs(Number(report.lat)) <= 90 && Math.abs(Number(report.lon)) <= 180 &&
      Date.parse(report.expires_at) > Date.now();
  }

  function localReports() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(saved) ? saved.filter(validReport) : [];
    } catch (e) {
      return [];
    }
  }

  function message(text, isError) {
    if (!status) return;
    status.textContent = text;
    status.style.color = isError ? '#ff9f0a' : '#9aa3b2';
  }

  async function responseJson(response) {
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { message: text.slice(0, 180) }; }
    if (!response.ok) throw new Error(data.message || data.msg || data.error_description || ('HTTP ' + response.status));
    return data;
  }

  function saveSession(session) {
    session.expires_at = session.expires_at || Math.floor(Date.now() / 1000) + (session.expires_in || 3600);
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
    return session;
  }

  async function getSession() {
    let session = null;
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
    if (session && session.access_token && session.expires_at > Math.floor(Date.now() / 1000) + 60) return session;

    const headers = { apikey: CONFIG.supabaseAnonKey, 'Content-Type': 'application/json' };
    if (session && session.refresh_token) {
      const refreshed = await responseJson(await fetch(CONFIG.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', headers: headers, body: JSON.stringify({ refresh_token: session.refresh_token })
      }));
      return saveSession(refreshed);
    }

    const created = await responseJson(await fetch(CONFIG.supabaseUrl + '/auth/v1/signup', {
      method: 'POST', headers: headers, body: JSON.stringify({ data: {} })
    }));
    if (!created.access_token || !created.user || !created.user.id) {
      throw new Error('La connexion anonyme n’est pas activée dans Supabase.');
    }
    return saveSession(created);
  }

  async function cloudRequest(path, options) {
    const session = await getSession();
    const response = await fetch(CONFIG.supabaseUrl + path, Object.assign({}, options, {
      headers: Object.assign({
        apikey: CONFIG.supabaseAnonKey,
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json'
      }, options && options.headers)
    }));
    return responseJson(response);
  }

  function closePanel() {
    if (panel) panel.style.display = 'none';
  }

  function openPanel() {
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'communityReportPanel';
      panel.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(15,17,21,.97);color:#fff;padding:18px;overflow:auto;font-family:system-ui,sans-serif';
      const title = document.createElement('h2');
      title.textContent = 'Signaler un événement';
      title.style.margin = '0 0 8px';
      panel.appendChild(title);
      const intro = document.createElement('div');
      intro.textContent = 'Choisissez ce que vous observez. Le signalement sera associé à votre position GPS et expirera automatiquement.';
      intro.style.cssText = 'color:#9aa3b2;font-size:14px;margin-bottom:12px';
      panel.appendChild(intro);
      status = document.createElement('div');
      status.style.cssText = 'min-height:20px;font-size:13px;margin:8px 0';
      panel.appendChild(status);

      Object.keys(TYPES).forEach(function (kind) {
        const type = TYPES[kind];
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = type.icon + '  ' + type.label;
        button.style.cssText = 'display:block;width:100%;padding:14px;margin:0 0 8px;border-radius:10px;border:1px solid #2a2f3a;background:#1a1d24;color:#fff;text-align:left;font-size:16px';
        button.addEventListener('click', function () { submitReport(kind); });
        panel.appendChild(button);
      });

      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = 'Fermer';
      close.style.cssText = 'width:100%;padding:12px;border-radius:10px;border:1px solid #2a2f3a;background:#1a1d24;color:#fff;font-size:15px';
      close.addEventListener('click', closePanel);
      panel.appendChild(close);
      document.body.appendChild(panel);
    }
    panel.style.display = 'block';
    message(cloudReady() ? 'Les signalements seront partagés avec les autres utilisateurs.' : 'Le service de partage n’est pas configuré : les signalements resteront sur ce téléphone.', !cloudReady());
  }

  function drawReports() {
    if (!layer || !window.L) return;
    layer.clearLayers();
    reports.filter(validReport).forEach(function (report) {
      const type = TYPES[report.kind];
      const marker = L.circleMarker([Number(report.lat), Number(report.lon)], {
        radius: 9, color: '#fff', weight: 2, fillColor: type.color, fillOpacity: 0.95
      });
      marker.bindTooltip(type.icon + ' ' + type.label, { direction: 'top', offset: [0, -7] });
      marker.addTo(layer);
    });
  }

  async function refreshReports() {
    if (refreshBusy || !nav || !map) return;
    refreshBusy = true;
    try {
      if (cloudReady()) {
        const bounds = map.getBounds();
        const area = '(' + [
          'lat.gte.' + bounds.getSouth().toFixed(5),
          'lat.lte.' + bounds.getNorth().toFixed(5),
          'lon.gte.' + bounds.getWest().toFixed(5),
          'lon.lte.' + bounds.getEast().toFixed(5)
        ].join(',') + ')';
        const q = '?select=id,kind,lat,lon,expires_at&expires_at=gt.' +
          encodeURIComponent(new Date().toISOString()) + '&and=' + encodeURIComponent(area) +
          '&order=created_at.desc&limit=500';
        const data = await cloudRequest('/rest/v1/road_reports' + q, { method: 'GET' });
        reports = Array.isArray(data) ? data.filter(validReport) : [];
        if (status) message('Les signalements de la communauté ont été actualisés.');
      } else {
        reports = localReports();
      }
      drawReports();
    } catch (error) {
      if (status) message('Impossible de récupérer les signalements : ' + error.message, true);
    } finally {
      refreshBusy = false;
    }
  }

  async function submitReport(kind) {
    const position = spd && spd.last;
    if (!position || Date.now() - position.t > 60000 ||
        !Number.isFinite(position.lat) || !Number.isFinite(position.lon)) {
      message('Position GPS en attente. Réessayez lorsque le signal sera disponible.', true);
      return;
    }
    const type = TYPES[kind];
    if (!type) return;
    const expiresAt = new Date(Date.now() + type.hours * 60 * 60 * 1000).toISOString();
    const report = { kind: kind, lat: position.lat, lon: position.lon, expires_at: expiresAt };
    try {
      if (cloudReady()) {
        const session = await getSession();
        await cloudRequest('/rest/v1/road_reports', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(Object.assign({}, report, { user_id: session.user.id }))
        });
        message('Votre signalement a été partagé avec les autres utilisateurs.');
      } else {
        reports = localReports();
        reports.push(Object.assign({ id: Date.now() + '-' + Math.random().toString(36).slice(2) }, report));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
        message('Signalement enregistré sur ce téléphone. Configurez Supabase pour le partager.', true);
      }
      await refreshReports();
      closePanel();
    } catch (error) {
      message('Échec de l’envoi du signalement : ' + error.message, true);
    }
  }

  function startReports() {
    if (!map || !window.L) return;
    if (!layer) layer = L.layerGroup().addTo(map);
    let button = document.getElementById('communityReportButton');
    if (!button) {
      button = document.createElement('button');
      button.id = 'communityReportButton';
      button.type = 'button';
      button.innerHTML = '<span aria-hidden="true" style="font-size:11px;line-height:1">＋</span> Signaler';
      button.setAttribute('aria-label', 'Signaler un événement');
      button.style.cssText = 'position:absolute;right:10px;bottom:10px;z-index:1300;display:flex;align-items:center;gap:5px;padding:8px 10px;border:1px solid #c8d8eb;border-radius:10px;background:#e8f1ff;color:#27476b;font:500 13px system-ui,sans-serif;box-shadow:0 2px 6px #0005';
      button.addEventListener('click', openPanel);
      document.getElementById('mapwrap').appendChild(button);
      map.on('moveend', refreshReports);
    }
    refreshReports();
    if (!refreshTimer) refreshTimer = setInterval(refreshReports, 60000);
  }

  const originalStartNav = window.startNav;
  window.startNav = function () {
    originalStartNav.apply(this, arguments);
    startReports();
  };
  const originalHandleBack = window.handleBack;
  window.handleBack = function () {
    if (panel && panel.style.display === 'block') { closePanel(); return true; }
    return originalHandleBack ? originalHandleBack.apply(this, arguments) : false;
  };
})();
