(function () {
  const CONFIG = window.TEC_REPORTS_CONFIG || {};
  const STORAGE_KEY = 'tec_community_reports';
  const SESSION_KEY = 'tec_firebase_reports_session';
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
    return typeof CONFIG.firebaseApiKey === 'string' && CONFIG.firebaseApiKey.length > 10 &&
      typeof CONFIG.firebaseProjectId === 'string' && CONFIG.firebaseProjectId.length > 3;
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
    if (!response.ok) {
      // Firestore queries report errors as a list: [{ error: {...} }]
      const error = (Array.isArray(data) ? data[0] || {} : data).error;
      const failure = new Error(
        (error && (error.message || error.status)) || data.message || data.msg ||
        data.error_description || ('HTTP ' + response.status)
      );
      failure.status = response.status;
      throw failure;
    }
    return data;
  }

  function saveSession(session) {
    session.expires_at = Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
    return session;
  }

  async function getSession() {
    let session = null;
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
    if (session && session.access_token && session.expires_at > Math.floor(Date.now() / 1000) + 60) return session;

    const url = 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' +
      encodeURIComponent(CONFIG.firebaseApiKey);
    if (session && session.refresh_token) {
      const refreshed = await responseJson(await fetch(
        'https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(CONFIG.firebaseApiKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refresh_token }).toString()
      }));
      return saveSession({
        access_token: refreshed.id_token,
        refresh_token: refreshed.refresh_token,
        user: { id: refreshed.user_id }
      });
    }

    const created = await responseJson(await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true })
    }));
    if (!created.idToken || !created.localId) {
      throw new Error('Activez la connexion anonyme dans Firebase Authentication.');
    }
    return saveSession({
      access_token: created.idToken,
      refresh_token: created.refreshToken,
      user: { id: created.localId }
    });
  }

  function firestoreUrl(path) {
    return 'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(CONFIG.firebaseProjectId) + '/databases/(default)/documents' + path;
  }

  async function cloudRequest(path, options) {
    const session = await getSession();
    const response = await fetch(firestoreUrl(path), Object.assign({}, options, {
      headers: Object.assign({
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json'
      }, options && options.headers)
    }));
    return responseJson(response);
  }

  function firestoreValue(value) {
    if (value.stringValue != null) return value.stringValue;
    if (value.timestampValue != null) return value.timestampValue;
    if (value.doubleValue != null) return Number(value.doubleValue);
    if (value.integerValue != null) return Number(value.integerValue);
    return null;
  }

  function reportFromDocument(document) {
    const fields = document.fields || {};
    const nameParts = (document.name || '').split('/');
    return {
      id: nameParts[nameParts.length - 1],
      kind: firestoreValue(fields.kind || {}),
      lat: firestoreValue(fields.lat || {}),
      lon: firestoreValue(fields.lon || {}),
      expires_at: firestoreValue(fields.expires_at || {})
    };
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
      const icon = L.divIcon({
        className: 'community-report-marker',
        html: '<span style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border:2px solid #fff;border-radius:50%;background:' + type.color + ';box-shadow:0 2px 6px #0008;font-size:19px;line-height:1">' + type.icon + '</span>',
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });
      const marker = L.marker([Number(report.lat), Number(report.lon)], {
        icon: icon,
        title: type.label,
        keyboard: true
      });
      marker.bindTooltip(type.icon + ' ' + type.label, { direction: 'top', offset: [0, -18] });
      marker.addTo(layer);
    });
  }

  async function refreshReports() {
    if (refreshBusy || !nav || !map) return;
    refreshBusy = true;
    try {
      if (cloudReady()) {
        const bounds = map.getBounds();
        const data = await cloudRequest(':runQuery', {
          method: 'POST',
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'road_reports' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'expires_at' },
                  op: 'GREATER_THAN',
                  // Rules require expires_at > request.time; the margin lets Firestore prove it.
                  value: { timestampValue: new Date(Date.now() + 120000).toISOString() }
                }
              },
              orderBy: [{
                field: { fieldPath: 'expires_at' },
                direction: 'ASCENDING'
              }],
              limit: 500
            }
          })
        });
        reports = (Array.isArray(data) ? data : [])
          .filter(function (row) { return row.document; })
          .map(function (row) { return reportFromDocument(row.document); })
          .filter(function (report) {
            return validReport(report) &&
              Number(report.lat) >= bounds.getSouth() && Number(report.lat) <= bounds.getNorth() &&
              Number(report.lon) >= bounds.getWest() && Number(report.lon) <= bounds.getEast();
          });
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
        const id = window.crypto && window.crypto.randomUUID ?
          window.crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
        // The report carries no user id. The private report_limits document, written in the
        // same commit, lets the rules enforce one report per minute per account.
        const root = 'projects/' + CONFIG.firebaseProjectId + '/databases/(default)/documents';
        await cloudRequest(':commit', {
          method: 'POST',
          body: JSON.stringify({
            writes: [{
              update: {
                name: root + '/road_reports/' + id,
                fields: {
                  kind: { stringValue: report.kind },
                  lat: { doubleValue: report.lat },
                  lon: { doubleValue: report.lon },
                  expires_at: { timestampValue: report.expires_at }
                }
              },
              currentDocument: { exists: false }
            }, {
              update: {
                name: root + '/report_limits/' + session.user.id,
                fields: { report_id: { stringValue: id } }
              },
              updateTransforms: [{ fieldPath: 'created_at', setToServerValue: 'REQUEST_TIME' }]
            }]
          })
        });
        report.id = id;
        reports = reports.filter(function (existing) { return existing.id !== id; });
        reports.push(report);
        drawReports();
        message('Votre signalement a été partagé avec les autres utilisateurs.');
      } else {
        reports = localReports();
        reports.push(Object.assign({ id: Date.now() + '-' + Math.random().toString(36).slice(2) }, report));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
        message('Signalement enregistré sur ce téléphone. Configurez Firebase pour le partager.', true);
      }
      await refreshReports();
      closePanel();
    } catch (error) {
      message(error.status === 403 ?
        'Envoi refusé : un seul signalement par minute. Réessayez dans un instant.' :
        'Échec de l’envoi du signalement : ' + error.message, true);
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
      button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 32 32" width="34" height="34">' +
        '<path d="M16 4L30 28H2Z" fill="#fbbc04" stroke="#fbbc04" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M16 13v12M10 19h12" stroke="#202124" stroke-width="3" stroke-linecap="round"/></svg>';
      button.setAttribute('aria-label', 'Signaler un événement');
      button.style.cssText = 'position:absolute;right:8px;bottom:8px;z-index:1300;display:flex;align-items:center;justify-content:center;width:48px;height:48px;padding:0;border:0;border-radius:50%;background:#fff;box-shadow:0 2px 6px #0007';
      button.addEventListener('click', openPanel);
      document.getElementById('mapwrap').appendChild(button);
      map.on('moveend', refreshReports);
    }
    refreshReports();
    if (!refreshTimer) refreshTimer = setInterval(refreshReports, 60000);
  }

  window.openReports = openPanel;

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
