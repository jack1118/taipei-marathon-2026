import { computeHeadings, idxAtKm, stepIdx, panoFor, nearbyLandmarks, nearestIdx, pointAtKm, lerpAngle } from './lib.js';
import { COURSES, COMMON } from './data/courses.js';
import { GOOGLE_KEY } from './config.js';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const REPO = 'https://github.com/jack1118/taipei-marathon-2026';
// 沿線地標：座標取自 Google Maps 地點搜尋（2026-12-18）
const LANDMARKS = [
  ['北門', 121.51123, 25.047725], ['總統府', 121.5119507, 25.0399991], ['景福門', 121.5176437, 25.0390558],
  ['中正紀念堂', 121.5201832, 25.035502], ['臺大醫院', 121.5191987, 25.0409785], ['立法院', 121.5200855, 25.0432766],
  ['臺北市立美術館', 121.5244037, 25.072136], ['臺北故事館', 121.5245933, 25.0731071], ['圓山大飯店', 121.5265151, 25.0789293],
  ['美麗華摩天輪', 121.5577484, 25.0829319], ['臺北小巨蛋', 121.5501199, 25.0506849], ['臺北田徑場', 121.5517379, 25.0496413],
];

const $ = id => document.getElementById(id);
const MOBILE = matchMedia('(max-width: 900px)').matches;
// 手機預設每步 200 m：嵌入式街景每換一格約 300 KB，全馬 20 m 一步約 680 MB
const MAP_LOCALE = { 'CooperativeGesturesHandler.MobileHelpText': '用兩指移動地圖', 'CooperativeGesturesHandler.WindowsHelpText': '按住 Ctrl 再捲動來縮放地圖', 'CooperativeGesturesHandler.MacHelpText': '按住 ⌘ 再捲動來縮放地圖' };
const S = { course: null, R: [], H: [], P: [], idx: 0, playing: false, step: MOBILE ? 200 : 20 };
let overview, follow, ovMarker, fMarker;
const mapsReady = [];

const fc = feats => ({ type: 'FeatureCollection', features: feats });
const pt = (coords, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } });
const line = R => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: R.map(p => [p[0], p[1]]) } });
const followOffset = () => [0, $('follow').clientHeight * 0.28];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- street view ----------
function showStreetView(p, h) {
  const sv = $('sv');
  if (!GOOGLE_KEY) {
    sv.innerHTML = `<a class="fallback" target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p[1]},${p[0]}&heading=${h}">在 Google 地圖開這裡的街景 ↗</a>`;
    return Promise.resolve();
  }
  let frames = sv.querySelectorAll('iframe');
  if (frames.length < 2) {
    sv.innerHTML = '<div id="nopano" hidden>這一段沒有 Google 官方街景<br><small>街景車開不進去的路段（例如河濱自行車道、田徑場內）；請看跑者視角</small></div>';
    for (let k = 0; k < 2; k++) {
      const f = document.createElement('iframe');
      f.referrerPolicy = 'no-referrer-when-downgrade'; f.allowFullscreen = true; f.loading = 'eager';
      f.title = 'Google 街景'; f.style.opacity = k ? 0 : 1; sv.append(f);
    }
    frames = sv.querySelectorAll('iframe');
  }
  $('gmaps').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p[1]},${p[0]}&heading=${h}`;
  const pano = panoFor(S.P, p[2]);
  $('nopano').hidden = !!pano;
  frames.forEach(f => f.style.visibility = pano ? 'visible' : 'hidden');
  const c = S.course;
  const body = `組別：${c.name}\n位置：${p[2].toFixed(2)} km\n照片 ID：${pano ? pano[1] : '（無）'}\n問題：`;
  $('report').href = `${REPO}/issues/new?title=${encodeURIComponent(`街景回報 ${c.name} ${p[2].toFixed(2)} km`)}&body=${encodeURIComponent(body)}`;
  if (!pano) return Promise.resolve();
  const front = [...frames].find(f => f.style.opacity === '1'), back = [...frames].find(f => f !== front);
  const src = `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(GOOGLE_KEY)}&pano=${pano[1]}&location=${p[1]},${p[0]}&heading=${h}&pitch=0&fov=80&language=zh-TW`;
  if (front.dataset.src === src) return Promise.resolve();
  return new Promise(res => {
    const swap = () => { back.style.opacity = 1; front.style.opacity = 0; back.style.zIndex = 2; front.style.zIndex = 1; res(); };
    back.onload = () => setTimeout(swap, 350);
    back.dataset.src = src; back.src = src;
    setTimeout(res, 4000);
  });
}

// ---------- position ----------
function updatePositionUI(i, moveMarkers = true) {
  const p = S.R[i], h = Math.round(S.H[i]);
  $('kmLabel').textContent = p[2].toFixed(2) + ' km';
  $('slider').value = i;
  $('svInfo').textContent = `第 ${p[2].toFixed(2)} km・朝 ${h}°`;
  if (moveMarkers) { ovMarker && ovMarker.setLngLat([p[0], p[1]]); fMarker && fMarker.setLngLat([p[0], p[1]]); }
  const near = nearbyLandmarks(p, S.H[i], LANDMARKS);
  $('nearLm').textContent = near.map(o => `${o.t}：${o.dir} ${o.distM} m`).join('　');
  const src = follow && follow.getSource('lm');
  if (src) src.setData(fc(LANDMARKS.map(([t, x, y]) => [t, x, y, Math.hypot((x - p[0]) * 101000, (y - p[1]) * 111000)]).filter(l => l[3] < 800).map(([t, x, y, d]) => pt([x, y], { t, d: Math.round(d) }))));
  updateCursor(p[2]);
}

// 鏡頭沿路線曲線移動（不是兩點直線），方向沿途平滑轉；glideTok 讓新的移動取消舊的
let glideTok = 0;
function headingAtKm(km) {
  const q = pointAtKm(S.R, km), i = q[2], j = Math.min(i + 1, S.R.length - 1);
  const t = (km - S.R[i][2]) / ((S.R[j][2] - S.R[i][2]) || 1);
  return lerpAngle(S.H[i], S.H[j], Math.max(0, Math.min(1, t)));
}
function placeCamera(km) {
  const q = pointAtKm(S.R, km), ll = [q[0], q[1]];
  fMarker && fMarker.setLngLat(ll);
  ovMarker && ovMarker.setLngLat(ll);
  follow && follow.jumpTo({ center: ll, bearing: headingAtKm(km), offset: followOffset() });
  updateCursor(km);
}
function glide(fromKm, toKm, ms, linear) {
  const tok = ++glideTok, t0 = performance.now();
  const frame = now => {
    if (tok !== glideTok) return;
    const t = Math.min(1, (now - t0) / ms), e = linear ? t : t * t * (3 - 2 * t);
    placeCamera(fromKm + (toKm - fromKm) * e);
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// glideMs > 0：沿路線滑過去；0：直接跳（拖拉、點地圖、滑桿）
async function go(i, glideMs = 0, linear = false) {
  const fromKm = S.R[S.idx] ? S.R[S.idx][2] : 0;
  S.idx = Math.max(0, Math.min(S.R.length - 1, i));
  const p = S.R[S.idx], h = Math.round(S.H[S.idx]);
  updatePositionUI(S.idx, !glideMs);
  if (glideMs) glide(fromKm, p[2], glideMs, linear);
  else { glideTok++; placeCamera(p[2]); }
  await showStreetView(p, h);
}

function togglePlay(force) {
  const b = $('play');
  S.playing = force === undefined ? !S.playing : force;
  b.textContent = S.playing ? '❚❚ 暫停' : (MOBILE ? '▶ 播放' : '▶ 沿路播放');
  if (!S.playing) return;
  (async function loop() {
    while (S.playing && S.idx < S.R.length - 1) {
      const t0 = Date.now(), interval = S.step <= 50 ? 1200 : 2000;
      await go(stepIdx(S.R, S.idx, 1, S.step), interval, true);
      const wait = interval - (Date.now() - t0);
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
    }
    if (S.playing) togglePlay(false);
  })();
}

// ---------- profile ----------
function drawProfile() {
  const svg = $('profile'), R = S.R, c = S.course, max = c.distanceKm;
  const eMin = Math.min(...R.map(p => p[3])), eMax = Math.max(...R.map(p => p[3]));
  const x = km => (km / max * 1000).toFixed(1), y = e => (100 - (e - eMin) / (eMax - eMin || 1) * 60).toFixed(1);
  const d = R.filter((_, i) => i % 3 === 0 || i === R.length - 1).map((p, i) => `${i ? 'L' : 'M'}${x(p[2])},${y(p[3])}`).join('');
  let g = '';
  for (let k = 5; k < max; k += 5) g += `<line x1="${x(k)}" x2="${x(k)}" y1="0" y2="110" stroke="#e6eaec"/><text x="${+x(k) + 3}" y="108" font-size="10" fill="#55636d">${k}K</text>`;
  g += `<path d="${d}L1000,110L0,110Z" fill="#d6e6ec"/><path d="${d}" fill="none" stroke="#2b6f87" stroke-width="1.5"/>`;
  // 關門時間標籤：與前一個太近（<45/1000）就往下錯開一排，避免 40K 與終點重疊
  let lastX = -1e9, row = 0;
  c.cutoffs.forEach(o => {
    const cx = +x(o.km); row = cx - lastX < 45 ? 1 - row : 0; lastX = cx;
    const ty = row ? 24 : 11, tx = Math.min(cx, 972);
    g += `<line x1="${cx}" x2="${cx}" y1="${ty + 3}" y2="110" stroke="#b91c1c" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/><text x="${tx}" y="${ty}" font-size="9" fill="#b91c1c" fill-opacity=".75" text-anchor="middle">${o.time}</text>`;
  });
  c.aid.forEach(o => { const i = idxAtKm(R, o.km); g += `<circle cx="${x(o.km)}" cy="${y(R[i][3])}" r="4" fill="#15803d" stroke="#fff" stroke-width="1.5"><title>補給站 約 ${o.km} km</title></circle>`; });
  g += `<line id="cur" y1="0" y2="110" stroke="#c2410c" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
  svg.innerHTML = g;
  S.profY = e => +y(e) / 110;
  svg.onclick = ev => { const r = svg.getBoundingClientRect(); togglePlay(false); go(idxAtKm(R, (ev.clientX - r.left) / r.width * max)); };
}

// 目前位置：橘色直線＋海拔曲線上的圓點＋公里數小標（HTML 疊在 SVG 上，不會被拉伸）
function updateCursor(km) {
  if (!S.profY) return;
  const f = Math.max(0, Math.min(1, km / S.course.distanceKm)), ele = S.R[idxAtKm(S.R, km)][3];
  const c = $('cur'); if (c) { c.setAttribute('x1', f * 1000); c.setAttribute('x2', f * 1000); }
  const pin = $('curPin'), lbl = $('curKm');
  pin.style.left = lbl.style.left = (f * 100) + '%';
  pin.style.top = (S.profY(ele) * 100) + '%';
  lbl.textContent = km.toFixed(1) + ' km';
  lbl.classList.toggle('flip', f > .85);
}

// ---------- info ----------
function renderInfo() {
  const c = S.course, hrs = `${Math.floor(c.limitMin / 60)} 小時${c.limitMin % 60 ? ` ${c.limitMin % 60} 分` : ''}`;
  const src = s => `<div class="src">出處：<a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a></div>`;
  $('metaStart').textContent = MOBILE
    ? `起跑 ${c.start}・限時 ${Math.floor(c.limitMin / 60)}:${String(c.limitMin % 60).padStart(2, '0')}`
    : `${c.name}・${c.startPlace}・集合 ${c.assemble}・起跑 ${c.start}・限時 ${hrs}`;
  $('info').innerHTML = `
    <div class="box"><h3>集合與起跑</h3>集合 <b>${c.assemble}</b>，起跑 <b>${c.start}</b>（12/20 週日），限時 ${hrs}。<br>起點：${esc(c.startPlace)}；終點：${esc(c.finishPlace)}。<br>${esc(COMMON.rules[0])}。${src(c.sources[0])}</div>
    <div class="box"><h3>寄物</h3>寄物 <b>${c.baggage.drop.time}</b>：${esc(c.baggage.drop.where)}<br>領回 <b>${c.baggage.pickup.time}</b>：${esc(c.baggage.pickup.where)}<br>${esc(COMMON.rules[2])}。${src(c.sources[0])}</div>
    <div class="box"><h3>關門時間</h3><table><tr><th>約</th><th>路口</th><th>時間</th></tr>${c.cutoffs.map(o => `<tr><td>${o.km} km</td><td>${esc(o.where)}</td><td><b>${o.time}</b></td></tr>`).join('')}</table>${esc(COMMON.rules[1])}。${src(c.sources[0])}</div>
    <div class="box"><h3>補給站</h3><table><tr><th>約</th><th>供應</th></tr>${c.aid.map(o => `<tr><td>${o.km} km</td><td>${o.items.map(esc).join('、')}</td></tr>`).join('')}</table>官方只公布公里數，實際位置以現場為準；${esc(COMMON.rules[3])}。${src(c.sources[1])}</div>
    <div class="box"><h3>賽前領物</h3>${esc(COMMON.pickupKit.time)}<br>${esc(COMMON.pickupKit.where)}<br><b>${esc(COMMON.pickupKit.noRaceDay)}</b>。${src(COMMON.pickupKit.source)}</div>
    <div class="box"><h3>路線與交通</h3>${esc(c.routeText)}<br>折返：${esc(c.turnaround.where)}${c.turnaround.km ? `，約 ${c.turnaround.km} km` : ''}。<div class="src">官方連結：${COMMON.links.map(l => `<a href="${l.url}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('・')}</div></div>`;
}

// ---------- weather ----------
async function loadWeather() {
  const c = S.course, from = +c.assemble.slice(0, 2) - 1, to = Math.ceil(+c.start.slice(0, 2) + c.limitMin / 60);
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=25.0375&longitude=121.5625&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,wind_speed_10m&timezone=Asia%2FTaipei&start_date=2026-12-20&end_date=2026-12-20';
  try {
    const r = await fetch(u);
    if (!r.ok) throw new Error(r.status);
    const h = (await r.json()).hourly;
    if (!h || !h.time || !h.time.length) throw new Error('no data');
    let rows = '<tr><th>時間</th><th>氣溫</th><th>體感</th><th>濕度</th><th>降雨機率</th><th>風速</th></tr>';
    h.time.forEach((t, i) => {
      const hr = +t.slice(11, 13); if (hr < from || hr > to) return;
      rows += `<tr><td>${t.slice(11)}</td><td>${h.temperature_2m[i]}°C</td><td>${h.apparent_temperature[i]}°C</td><td>${h.relative_humidity_2m[i]}%</td><td>${h.precipitation_probability[i]}%</td><td>${h.wind_speed_10m[i]} km/h</td></tr>`;
    });
    $('wx').innerHTML = rows;
    const iS = h.time.findIndex(t => t.slice(11, 13) === c.start.slice(0, 2));
    $('metaWx').textContent = iS < 0 ? '' : MOBILE
      ? `${Math.round(h.temperature_2m[iS])}°C 降雨 ${h.precipitation_probability[iS]}%`
      : `起跑時預報 ${h.temperature_2m[iS]}°C・降雨機率 ${h.precipitation_probability[iS]}%`;
    const now = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    $('wxSrc').textContent = `市府附近・Open-Meteo 預報・取得於 ${now}`;
  } catch (e) {
    $('wx').innerHTML = '<tr><td class="muted">天氣暫時無法取得，請稍後重新整理，或查看中央氣象署。</td></tr>';
    $('metaWx').textContent = '';
  }
}

// ---------- maps ----------
function addRouteLayers(map, width) {
  map.addSource('route', { type: 'geojson', data: line(S.R) });
  map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': width + 3 } });
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#c2410c', 'line-width': width } });
  map.addSource('marks', { type: 'geojson', data: fc([]) });
  // 標籤互相避讓：起點/終點/折返優先，其次公里數，關門標籤最後（被擋到的放大地圖才出現）
  map.addLayer({ id: 'marks', type: 'symbol', source: 'marks', layout: { 'text-field': ['get', 't'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': false, 'text-padding': 1, 'symbol-sort-key': ['case', ['has', 'cut'], 3, ['in', 'K', ['get', 't']], 2, 1] }, paint: { 'text-color': ['case', ['has', 'cut'], '#b91c1c', '#13212b'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
}
function addLandmarkLayers(map, big) {
  map.addSource('lm', { type: 'geojson', data: fc(big ? [] : LANDMARKS.map(([t, x, y]) => pt([x, y], { t }))) });
  map.addLayer({ id: 'lm-dot', type: 'circle', source: 'lm', paint: { 'circle-radius': big ? 7 : 4, 'circle-color': '#1d4ed8', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'lm-label', type: 'symbol', source: 'lm', minzoom: big ? 0 : 12.5, layout: { 'text-field': ['get', 't'], 'text-font': ['Noto Sans Bold'], 'text-size': big ? 16 : 11, 'text-anchor': 'bottom', 'text-offset': [0, -0.8], 'text-allow-overlap': false, 'text-padding': 4, 'symbol-sort-key': ['get', 'd'] }, paint: { 'text-color': '#1d4ed8', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
}
function courseMarks() {
  const R = S.R, c = S.course, f = [];
  for (let k = 5; k < c.distanceKm; k += 5) { const p = R[idxAtKm(R, k)]; f.push(pt([p[0], p[1]], { t: k + 'K' })); }
  f.push(pt([R[0][0], R[0][1]], { t: '起點' }), pt([R.at(-1)[0], R.at(-1)[1]], { t: '終點' }));
  // 關門點（位置依官方公里數在軌跡上推算）
  c.cutoffs.slice(0, -1).forEach(o => { const q = R[idxAtKm(R, o.km)]; f.push(pt([q[0], q[1]], { t: `關門 ${o.time}`, cut: 1 })); });
  const tp = R[idxAtKm(R, c.turnaround.km)]; f.push(pt([tp[0], tp[1]], { t: '折返' }));
  return fc(f);
}
function applyCourseToMaps() {
  for (const m of [overview, follow]) {
    if (!m || !m.getSource('route')) continue;
    m.getSource('route').setData(line(S.R));
    m.getSource('marks').setData(courseMarks());
  }
  if (overview) {
    const b = S.R.reduce((bb, p) => bb.extend([p[0], p[1]]), new maplibregl.LngLatBounds([S.R[0][0], S.R[0][1]], [S.R[0][0], S.R[0][1]]));
    overview.fitBounds(b, { padding: MOBILE && !$('ovInset')?.classList.contains('big') ? 8 : 18, duration: 0 });
  }
}

function initMaps() {
  const p0 = S.R[0];
  overview = new maplibregl.Map({ container: 'overview', style: STYLE, center: [p0[0], p0[1]], zoom: 11, dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: MOBILE, locale: MAP_LOCALE, attributionControl: { compact: true } });
  overview.on('load', () => { addRouteLayers(overview, 3); addLandmarkLayers(overview, false); if (MOBILE) showOverviewLandmarks(false); applyCourseToMaps(); });
  overview.on('click', e => {
    if (MOBILE && !$('ovInset').classList.contains('big')) return setInset(true);
    togglePlay(false); go(nearestIdx(S.R, e.lngLat));
  });
  ovMarker = new maplibregl.Marker({ color: '#c2410c', scale: MOBILE ? .6 : .9, draggable: true }).setLngLat([p0[0], p0[1]]).addTo(overview);
  let raf = 0;
  ovMarker.on('dragstart', () => { togglePlay(false); glideTok++; });
  ovMarker.on('drag', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = nearestIdx(S.R, ovMarker.getLngLat()), p = S.R[i];
      S.idx = i; updatePositionUI(i);
      follow.jumpTo({ center: [p[0], p[1]], bearing: S.H[i], offset: followOffset() });
    });
  });
  ovMarker.on('dragend', () => go(nearestIdx(S.R, ovMarker.getLngLat())));

  follow = new maplibregl.Map({ container: 'follow', style: STYLE, center: [p0[0], p0[1]], zoom: 18.6, pitch: 76, maxPitch: 85, bearing: S.H[0], cooperativeGestures: MOBILE, locale: MAP_LOCALE, attributionControl: { compact: true } });
  follow.on('load', () => {
    const KEEP = ['highway-name-major', 'highway-name-minor'];
    follow.getStyle().layers.filter(l => l.type === 'symbol' && !KEEP.includes(l.id)).forEach(l => follow.setLayoutProperty(l.id, 'visibility', 'none'));
    KEEP.forEach(id => {
      if (!follow.getLayer(id)) return;
      follow.setLayoutProperty(id, 'text-size', 14);
      follow.setLayoutProperty(id, 'text-pitch-alignment', 'viewport');
      follow.setLayoutProperty(id, 'text-rotation-alignment', 'viewport');
      follow.setLayoutProperty(id, 'symbol-spacing', 1200);
      follow.setLayoutProperty(id, 'text-field', ['coalesce', ['get', 'name:zh-Hant'], ['get', 'name']]);
      follow.setPaintProperty(id, 'text-halo-width', 2);
    });
    follow.setSky({ 'sky-color': '#bcd9ee', 'horizon-color': '#e9eff3', 'fog-color': '#e9eff3', 'fog-ground-blend': 0.35, 'horizon-fog-blend': 0.6, 'sky-horizon-blend': 0.5, 'atmosphere-blend': 0 });
    addRouteLayers(follow, 7);
    addLandmarkLayers(follow, true);
    applyCourseToMaps();
    updatePositionUI(S.idx);
  });
  follow.on('click', e => { togglePlay(false); go(nearestIdx(S.R, e.lngLat)); });
  fMarker = new maplibregl.Marker({ color: '#c2410c' }).setLngLat([p0[0], p0[1]]).addTo(follow);
}

// ---------- course ----------
async function setCourse(id) {
  if (!Object.hasOwn(COURSES, id)) id = 'full';
  togglePlay(false);
  let R, P;
  try {
    [R, P] = await Promise.all([
      fetch(`data/${id}/route.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(`data/${id}/pano.json`).then(r => r.ok ? r.json() : []).catch(() => []),
    ]);
  } catch (e) {
    $('sv').innerHTML = '<div id="nopano">路線資料載入失敗<br><small>請確認網路連線後重新整理頁面</small></div>';
    return;
  }
  Object.assign(S, { course: COURSES[id], R, P, H: computeHeadings(R, 60), idx: 0 });
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.course === id)));
  const url = new URL(location.href); url.searchParams.set('c', id); history.replaceState(null, '', url);
  $('slider').max = R.length - 1;
  renderInfo();
  drawProfile();
  if (!overview) initMaps(); else applyCourseToMaps();
  loadWeather();
  await go(0);
}

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => setCourse(b.dataset.course));
$('slider').oninput = e => { togglePlay(false); go(+e.target.value); };
$('prev').onclick = () => { togglePlay(false); go(stepIdx(S.R, S.idx, -1, S.step), 700); };
$('next').onclick = () => { togglePlay(false); go(stepIdx(S.R, S.idx, 1, S.step), 700); };
$('step').onchange = e => { S.step = +e.target.value; };
$('play').onclick = () => togglePlay();
$('step').value = String(S.step);
// 手機版面：跑者視角全寬，全貌縮成右上角小窗（點小窗放大、可拖紅點；再點「縮小」收回）；海拔圖移出固定控制列
// 小窗只看路線和紅點；放大後才顯示地標
function showOverviewLandmarks(on) {
  ['lm-dot', 'lm-label'].forEach(id => overview.getLayer(id) && overview.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'));
}
function setInset(big) {
  $('ovInset').classList.toggle('big', big);
  showOverviewLandmarks(big);
  requestAnimationFrame(() => { overview.resize(); applyCourseToMaps(); });
}
if (MOBILE) {
  $('followBox').open = true;
  $('followBox').querySelector('summary').addEventListener('click', e => e.preventDefault());
  const wrap = document.createElement('div'); wrap.id = 'followWrap';
  $('follow').before(wrap); wrap.append($('follow'));
  const inset = document.createElement('div'); inset.id = 'ovInset';
  const close = document.createElement('button'); close.id = 'ovClose'; close.textContent = '✕ 縮小';
  close.onclick = e => { e.stopPropagation(); setInset(false); };
  inset.append($('overview'), close); wrap.append(inset);
  document.querySelector('.maps > section.card').remove();
  const card = document.createElement('section'); card.className = 'card profile-card';
  card.innerHTML = '<h2>海拔與關門 <small>點圖可跳到該處</small></h2>';
  card.append($('profileWrap'), document.querySelector('.legend'));
  document.querySelector('.maps').after(card);
  $('play').textContent = '▶ 播放';
}
$('followBox').addEventListener('toggle', () => follow && follow.resize());

setCourse(new URLSearchParams(location.search).get('c') || 'full');
window.__app = { S, setCourse, go, maps: () => ({ follow, overview }) };
