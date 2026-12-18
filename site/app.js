import { computeHeadings, idxAtKm, stepIdx, panoFor, nearbyLandmarks, nearestIdx, pointAtKm, lerpAngle } from './lib.js?v=__BUILD__';
import { COURSES, COMMON } from './data/courses.js?v=__BUILD__';
import { ROADS } from './data/roads.js?v=__BUILD__';
import { ROAD_NOTES } from './data/roadnotes.js?v=__BUILD__';
import { GOOGLE_KEY } from './config.js?v=__BUILD__';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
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
const S = { course: null, R: [], H: [], P: [], pois: [], idx: 0, playing: false, step: MOBILE ? 200 : 20 };
let overview, follow, ovMarker;
// 跑者視角的「你在這裡」畫成地圖圖層（不用 DOM Marker：傾斜視角下 Marker 不會跟鏡頭同步）
function setRunner(ll) {
  for (const m of [follow, svMap]) { const s = m && m.getSource('me'); if (s) s.setData(pt(ll)); }
}
// 沒有 Google 街景的路段：街景區改顯示路線全貌（第一次需要時才建立，之後只切換顯示）
let svMap = null;
function ensureSvMap() {
  if (svMap) return svMap;
  const box = $('svMapBox');
  svMap = new maplibregl.Map({ container: box, style: STYLE, center: [S.R[0][0], S.R[0][1]], zoom: 11, dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: MOBILE, locale: MAP_LOCALE, attributionControl: { compact: true } });
  collapseAttribution(svMap);
  svMap.on('load', () => {
    addRouteLayers(svMap, 4);
    svMap.getSource('marks').setData(courseMarks());
    svMap.addSource('me', { type: 'geojson', data: pt([S.R[S.idx][0], S.R[S.idx][1]]) });
    svMap.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 8, 'circle-color': '#c2410c', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    fitSvMap();
  });
  return svMap;
}
function fitSvMap() {
  if (!svMap || !svMap.getSource('route')) return;
  svMap.getSource('route').setData(line(S.R));
  svMap.getSource('marks').setData(courseMarks());
  const b = S.R.reduce((bb, p) => bb.extend([p[0], p[1]]), new maplibregl.LngLatBounds([S.R[0][0], S.R[0][1]], [S.R[0][0], S.R[0][1]]));
  svMap.resize(); svMap.fitBounds(b, { padding: 24, duration: 0 });
}
const mapsReady = [];

const fc = feats => ({ type: 'FeatureCollection', features: feats });
const pt = (coords, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } });
const line = R => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: R.map(p => [p[0], p[1]]) } });
// 跑者放在畫面下方約 1/7 處：前方的路多、身後已跑過的路少。
// 用 padding 推中心點（jumpTo 不支援 offset，之前的寫法在連續移動時被忽略）
const followPadding = () => ({ top: $('follow').clientHeight * 0.72, bottom: 0, left: 0, right: 0 });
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
    sv.innerHTML = '<div id="svMapBox" hidden></div>';
    for (let k = 0; k < 2; k++) {
      const f = document.createElement('iframe');
      f.referrerPolicy = 'no-referrer-when-downgrade'; f.allowFullscreen = true; f.loading = 'eager';
      f.title = 'Google 街景'; f.style.opacity = k ? 0 : 1; sv.append(f);
    }
    frames = sv.querySelectorAll('iframe');
  }
  const pano = panoFor(S.P, p[2]);
  const box = $('svMapBox'), wasHidden = box.hidden;
  box.hidden = !!pano;
  $('svCredit').hidden = !pano;
  if (!pano) { ensureSvMap(); if (wasHidden) requestAnimationFrame(fitSvMap); setRunner([p[0], p[1]]); }
  frames.forEach(f => f.style.visibility = pano ? 'visible' : 'hidden');
  if (!pano) return Promise.resolve();
  const front = [...frames].find(f => f.style.opacity === '1'), back = [...frames].find(f => f !== front);
  const src = `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(GOOGLE_KEY)}&pano=${pano[1]}&location=${p[1]},${p[0]}&heading=${h}&pitch=0&fov=80&language=zh-TW`;
  if (front.dataset.src === src) return Promise.resolve();
  return new Promise(res => {
    const swap = () => {
      back.style.opacity = 1; front.style.opacity = 0; back.style.zIndex = 2; front.style.zIndex = 1;
      back.tabIndex = 0; back.removeAttribute('aria-hidden'); front.tabIndex = -1; front.setAttribute('aria-hidden', 'true');
      res();
    };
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
  $('slider').setAttribute('aria-valuetext', `${p[2].toFixed(1)} 公里`);
  $('svInfo').textContent = `${p[2].toFixed(2)} km`;
  if (moveMarkers) { ovMarker && ovMarker.setLngLat([p[0], p[1]]); setRunner([p[0], p[1]]); }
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
// 補給站、關門點、折返點：接近時跳出提示，播放經過時放慢
function buildPois() {
  const c = S.course;
  return [
    ...c.aid.map(o => ({ km: o.km, kind: 'aid', title: `補給站・約 ${o.km} km`, sub: '水、運動飲料' + (AID_KINDS.filter(([, , k]) => o.items.some(i => i.startsWith(k))).map(([, l]) => l).join('、').replace(/^(.)/, '＋$1')) })),
    ...c.cutoffs.slice(0, -1).map(o => ({ km: o.km, kind: 'cut', title: `關門點・約 ${o.km} km`, sub: `${o.time} 前通過・${o.where}` })),
    { km: c.turnaround.km, kind: 'turn', title: `折返點・約 ${c.turnaround.km} km`, sub: c.turnaround.where },
  ].sort((a, b) => a.km - b.km);
}
// 跑者視角右上角資訊框（賽車遊戲式）：目前公里數、剩餘距離、下一個補給站
function updateHud(km) {
  const el = $('hud'); if (!el || !S.course) return;
  const next = S.course.aid.find(o => o.km >= km + 0.15);
  el.innerHTML = `<div class="now"><b>${km.toFixed(1)}</b><span>km</span></div>`
    + (next && !document.getElementById('poiCallout')?.classList.contains('aid') ? `<div class="aid">${ICON.water}<b>${(next.km - km).toFixed(1)}</b><span>km</span></div>` : '');
}
// 跑者視角的天空跟著比賽當天鳴槍時的預報走：晴＝淡藍、陰＝灰、下雨＝深灰＋雨絲
const SKY = {
  clear: { sky: '#bcd9ee', fog: '#e9eff3' },
  cloudy: { sky: '#c3ccd4', fog: '#e6e9ec' },
  drizzle: { sky: '#a7b1ba', fog: '#d9dde0' },
  rain: { sky: '#939ea8', fog: '#d0d5d9' },
};
let skyReady = false, skyKind = 'clear';
function skyKindOf(code, cloud, pp) {
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if ((code >= 51 && code <= 57) || pp >= 60) return 'drizzle';
  if (code >= 2 || cloud >= 70) return 'cloudy';
  return 'clear';
}
function applySky() {
  const k = SKY[skyKind];
  const rain = $('rain'); if (rain) rain.className = skyKind === 'rain' || skyKind === 'drizzle' ? skyKind : '';
  // 地平線與遠方圖資之間沒有東西可畫（透明），底色填霧的顏色，天空再一路漸層到同色，就不會出現一條硬邊
  $('follow').style.background = k.fog;
  if (!skyReady) return;
  follow.setSky({ 'sky-color': k.sky, 'horizon-color': k.fog, 'fog-color': k.fog, 'fog-ground-blend': 0.5, 'horizon-fog-blend': 1, 'sky-horizon-blend': 1, 'atmosphere-blend': 0 });
}
let calloutKey = '';
function updateCallout(km) {
  const el = $('poiCallout'); if (!el) return;
  const poi = S.pois.find(p => km >= p.km - 0.15 && km <= p.km + 0.05);
  const key = poi ? poi.kind + poi.km : '';
  if (key === calloutKey) return;
  calloutKey = key;
  if (!poi) { el.classList.remove('show'); return; }
  el.className = poi.kind;
  el.innerHTML = `${esc(poi.title)}<small>${esc(poi.sub)}</small>`;
  requestAnimationFrame(() => el.classList.add('show'));
}
function placeCamera(km) {
  const q = pointAtKm(S.R, km), ll = [q[0], q[1]];
  // 先移鏡頭再放標記：標記用「當下」的鏡頭算螢幕位置，順序反了會停在舊位置
  follow && follow.jumpTo({ center: ll, bearing: headingAtKm(km), padding: followPadding() });
  setRunner(ll);
  ovMarker && ovMarker.setLngLat(ll);
  updateCursor(km);
  updateCallout(km);
  updateHud(km);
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
      const next = stepIdx(S.R, S.idx, 1, S.step), fromKm = S.R[S.idx][2], toKm = S.R[next][2];
      const near = S.pois.some(p => p.km >= fromKm - 0.05 && p.km <= toKm + 0.15);
      const t0 = Date.now(), interval = (S.step <= 50 ? 1200 : 2000) * (near ? 2.5 : 1);
      await go(next, interval, true);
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
  let lbl = '';
  for (let k = 5; k < max; k += 5) { g += `<line x1="${x(k)}" x2="${x(k)}" y1="0" y2="110" stroke="#e6eaec"/>`; lbl += `<span class="plbl km" style="left:${k / max * 100}%">${k}K</span>`; }
  g += `<path d="${d}L1000,110L0,110Z" fill="#d6e6ec"/><path d="${d}" fill="none" stroke="#2b6f87" stroke-width="1.5"/>`;
  // 關門時間標籤：依實際寬度換算最小間距，太近就放到下一排（最多 3 排），避免 40K 與終點重疊
  const minGap = 40 / Math.max(svg.clientWidth || 360, 1) * 100, rowLast = [-1e9, -1e9, -1e9];
  c.cutoffs.forEach(o => {
    const cx = +x(o.km), lx = Math.min(Math.max(o.km / max * 100, 5), 94);
    let row = rowLast.findIndex(v => lx - v >= minGap); if (row < 0) row = rowLast.indexOf(Math.min(...rowLast));
    rowLast[row] = lx;
    const ty = 2 + row * 14;
    g += `<line x1="${cx}" x2="${cx}" y1="0" y2="110" stroke="#b91c1c" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`;
    lbl += `<span class="plbl cut" style="left:${lx}%;top:${ty}px">${o.time}</span>`;
  });
  c.aid.forEach(o => { const i = idxAtKm(R, o.km); g += `<circle cx="${x(o.km)}" cy="${y(R[i][3])}" r="4" fill="#15803d" stroke="#fff" stroke-width="1.5"><title>補給站 約 ${o.km} km</title></circle>`; });
  g += `<line id="cur" y1="0" y2="110" stroke="#c2410c" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
  svg.innerHTML = g;
  document.querySelectorAll('#profileWrap .plbl').forEach(e => e.remove());
  svg.insertAdjacentHTML('afterend', lbl);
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

// 補給：每站一列，額外供應用「圖示＋文字」標籤表示（不靠表頭，往下滑也看得懂）
const ICON = {
  // 16×16、線寬 1.8 的自繪圖示
  sponge: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="4" width="12" height="8" rx="2.5"/><circle cx="5.5" cy="7" r=".9" class="f"/><circle cx="9.5" cy="9.2" r=".9" class="f"/><circle cx="11.3" cy="6.6" r=".7" class="f"/></svg>',
  food: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v4.5a1.5 1.5 0 0 0 3 0V2M5.5 2v12"/><path d="M11.5 14V2c-1.6.8-2.3 2.6-2.3 4.8 0 1.4.9 2.2 2.3 2.2"/></svg>',
  salt: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 6.5h6l.8 7.5H4.2z"/><path d="M5.5 6.5C5.5 4 6.6 2.5 8 2.5s2.5 1.5 2.5 4"/><circle cx="7" cy="4.4" r=".5" class="f"/><circle cx="9" cy="4.4" r=".5" class="f"/></svg>',
  gel: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 4.5 6.5 2h3L11 4.5V13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M5 8h6"/></svg>',
  water: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h9l-1.3 10.6a1 1 0 0 1-1 .9H5.8a1 1 0 0 1-1-.9z"/><path d="M4.3 7.2c1.2-.7 2.4.7 3.7 0s2.5-.7 3.7 0"/></svg>',
};
const AID_KINDS = [['sponge', '海綿', '海綿'], ['food', '食物', '食物'], ['salt', '鹽糖', '鹽糖'], ['gel', '果膠', 'Betery']];
function aidTable(c) {
  const has = (o, k) => o.items.some(i => i.startsWith(k));
  const rows = c.aid.map(o => {
    const chips = AID_KINDS.filter(([, , k]) => has(o, k)).map(([cls, label]) => `<span class="chip ${cls}">${ICON[cls]}${label}</span>`).join('');
    return `<li class="${o.km % 5 === 0 ? 'major' : 'minor'}"><span class="km">${o.km} km</span><span class="chips">${chips || '<span class="only">只有水和運動飲料</span>'}</span></li>`;
  }).join('');
  const special = c.aid.filter(o => o.items.some(i => i.includes('郭元益'))).map(o => o.km);
  return `<p class="aid-lead">每站都有<b>水</b>和<b>運動飲料</b>，下面列出額外供應。</p><ol class="aidlist">${rows}</ol>`
    + `<p class="aid-note">食物：香蕉、小番茄、餅乾等${special.length ? `；${special.join('、')} km 另有郭元益造型餅乾` : ''}。果膠：Betery 能量果膠。補給站常擁擠，接近時提早靠邊、別急停。官方只公布公里數，實際位置以現場為準。</p>`;
}

// 地點 → Google 地圖搜尋連結（括號裡是路段範圍就保留，是說明文字就去掉）
function mapLink(where) {
  const base = where.split('、')[0].replace(/（([^）]*)）/, (m, inner) => inner.includes('完賽') ? '' : ' ' + inner.replace(/－/g, ' '));
  return `<a class="maplink" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(base + ' 臺北市')}">地圖↗</a>`;
}
const addMin = (hhmm, m) => { const t = +hhmm.slice(0, 2) * 60 + +hhmm.slice(3) + m; return `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`; };

// 比賽日早上時間軸：集合、寄物、鳴槍、關門、領回依時間排好（資料全取自競賽規程）
function timelineCard(c, src) {
  const [dropA, dropB] = c.baggage.drop.time.split('–'), [pickA, pickB] = c.baggage.pickup.time.split('–');
  const ev = [
    [dropA, '寄物開始', `${esc(c.baggage.drop.where)} ${mapLink(c.baggage.drop.where)}`],
    [c.assemble, '集合', `${esc(c.startPlace)} ${mapLink(c.startPlace)}`],
    [dropB, '<span class="warn">寄物截止</span>', ''],
    [c.start, '<b>鳴槍</b>', ''],
    [addMin(c.start, 15), '<span class="warn">超過 15 分鐘禁止出發</span>', ''],
    [c.cutoffs[0].time, `第一個關門點 ${c.cutoffs[0].km}K`, esc(c.cutoffs[0].where)],
    [pickA, '開始領回寄物', `${esc(c.baggage.pickup.where)} ${mapLink(c.baggage.pickup.where)}`],
    [c.cutoffs.at(-1).time, '終點關門', esc(c.finishPlace)],
    [pickB, '<span class="warn">寄物領回截止</span>', ''],
  ].sort((a, b) => a[0].localeCompare(b[0]));
  const rows = [];
  for (const e of ev) {   // 同一時間的事件合併成一列
    const last = rows.at(-1);
    if (last && last[0] === e[0]) { last[1] += '・' + e[1]; if (e[2]) last[2] += (last[2] ? '<br>' : '') + e[2]; } else rows.push([...e]);
  }
  return `<div class="box tl-box"><h3>比賽日時間軸（12/20 週日）</h3><ol class="tl">${rows.map(([t, w, d]) => `<li><time>${t}</time><div><div class="what">${w}</div>${d ? `<div class="where">${d}</div>` : ''}</div></li>`).join('')}</ol>`
    + `<p class="aid-note">${esc(COMMON.rules[2])}。${esc(COMMON.rules[1])}。</p>${src(c.sources[0])}</div>`;
}

// 路線：官方路口表整理出的路段，點一列就跳到該段起點
function routeCard(c) {
  // 顯示用：每段的終點接到下一段的起點（路段表在交界處留有吸附用的緩衝，不直接顯示）
  const all = ROADS[c.id].map(([n, a, b], i, arr) => [n, a, i + 1 < arr.length ? arr[i + 1][1] : b]);
  const segs = all.filter(([, a, b]) => b - a >= 0.1);
  const notes = ROAD_NOTES[c.id] || {};
  const rows = segs.map(([n, a, b]) => {
    const [lvl, txt] = notes[`${n}@${a}`] || notes[n] || [];
    return `<li><button type="button" class="seg${lvl ? ' lv-' + lvl : ''}" data-km="${a}"><span class="km">${(+a).toFixed(1)}–${(+b).toFixed(1)}</span><span class="nm">${esc(n)}${txt ? `<span class="note">${esc(txt)}</span>` : ''}</span><span class="go" aria-hidden="true">▶</span></button></li>`;
  }).join('');
  return `<div class="box"><h3>路線</h3><ol class="segs">${rows}</ol>`
    + `<p class="aid-note">折返：${esc(c.turnaround.where)}${c.turnaround.km ? `，約 ${c.turnaround.km} km` : ''}。公里數依官方各路口管制時間表整理，為約略值。</p>`
    + `<div class="src">官方連結：${COMMON.links.map(l => `<a href="${l.url}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('・')}</div></div>`;
}

// ---------- info ----------
function renderInfo() {
  const c = S.course, hrs = `${Math.floor(c.limitMin / 60)} 小時${c.limitMin % 60 ? ` ${c.limitMin % 60} 分` : ''}`;
  const src = s => `<div class="src">出處：<a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a></div>`;
  const lim = `限時 <b>${Math.floor(c.limitMin / 60)}</b> 小時${c.limitMin % 60 ? ` <b>${c.limitMin % 60}</b> 分` : ''}`;
  tickClock();
  const kitOpen = Date.now() < new Date(COMMON.pickupKit.deadline).getTime();
  // 賽前領物：三天並排的日期方塊，已過的變灰、今天標示、最後一天強調
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const kd = COMMON.pickupKit.days;
  const dayChip = (d, k) => {
    const st = d.date < today ? 'past' : d.date === today ? 'today' : '';
    const tag = d.date < today ? '已過' : d.date === today ? '今天' : k === kd.length - 1 ? '最後一天' : '';
    return `<li class="kd ${st}${k === kd.length - 1 ? ' last' : ''}"><span class="d">${esc(d.label)}</span><span class="t">${d.open}–${d.close}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</li>`;
  };
  const kit = kitOpen
    ? `<div class="box kit"><h3>賽前領物 <span class="pill">比賽當天不開放</span></h3><ol class="kdays">${kd.map(dayChip).join('')}</ol><p class="kwhere"><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('花博爭豔館 臺北市中山區玉門街1號')}">${esc(COMMON.pickupKit.where.replace('（', '・').replace('）', ''))} ↗</a></p>${src(COMMON.pickupKit.source)}</div>`
    : `<div class="box past"><h3>賽前領物（已結束）</h3>${esc(COMMON.pickupKit.noRaceDay)}。${src(COMMON.pickupKit.source)}</div>`;
  // 依日期排序：領物截止前領物排第一；之後集合、寄物、關門在前，領物移到最後
  const cards = `
    ${timelineCard(c, src)}
    <div class="box"><h3>關門時間</h3><table><tr><th>約</th><th>路口</th><th>時間</th></tr>${c.cutoffs.map(o => `<tr><td>${o.km} km</td><td>${esc(o.where)}</td><td><b>${o.time}</b></td></tr>`).join('')}</table>${esc(COMMON.rules[1])}。${src(c.sources[0])}</div>
    <div class="box"><h3>補給站</h3>${aidTable(c)}${src(c.sources[1])}</div>
    ${routeCard(c)}`;
  const glance = `<div class="box glance"><span class="g"><span class="k">鳴槍</span>12/20（日）<b>${c.start}</b></span><span class="g"><span class="k">限時</span>${lim.replace('限時 ', '')}</span><span class="g wx" id="glanceWx" hidden></span></div>`;
  $('info').innerHTML = glance + (kitOpen ? kit + cards : cards + kit);
}

// 起跑倒數：鳴槍前顯示「距鳴槍」，比賽中顯示「已開跑」，限時過後顯示「賽事已結束」
function tickClock() {
  const c = S.course; if (!c) return;
  const start = new Date(`2026-12-20T${c.start}:00+08:00`).getTime(), now = Date.now();
  const pad = n => String(n).padStart(2, '0');
  let label, html;
  if (now < start) {
    const s = Math.floor((start - now) / 1000), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
    label = '距鳴槍';
    html = d ? `${d}<i>天</i>${h}<i>時</i>` : s >= 3600 ? `${h}<i>時</i>${m}<i>分</i>` : `${pad(m)}:${pad(s % 60)}`;
  } else if (now < start + c.limitMin * 60000) {
    const s = Math.floor((now - start) / 1000);
    label = '已開跑'; html = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}`;
  } else { label = '12/20'; html = '<i class="end">賽事已結束</i>'; }
  $('clockLabel').textContent = label;
  $('clock').innerHTML = html;
}
setInterval(tickClock, 1000);

// ---------- weather ----------
const pad2 = n => String(n).padStart(2, '0');
// 天氣圖：長條＝降雨機率，折線＝氣溫，標出鳴槍與關門時間（SVG 等比例縮放，字不會變形）
function weatherChart(h, from, to, c) {
  const pts = h.time.map((t, i) => [+t.slice(11, 13), i]).filter(([hr]) => hr >= from && hr <= to);
  if (pts.length < 2) return '';
  const W = 360, H = 170, L = 8, R = 8, T = 22, B = 26, n = pts.length, slot = (W - L - R) / n;
  const temps = pts.map(([, i]) => Math.round(Number(h.temperature_2m[i]))), pps = pts.map(([, i]) => Math.round(Number(h.precipitation_probability[i])));
  const tMin = Math.min(...temps) - 1, tMax = Math.max(...temps) + 1, yT = t => T + 6 + (tMax - t) / (tMax - tMin || 1) * 46, plotB = H - B;
  const cx = k => L + slot * (k + 0.5), xAt = hhmm => L + slot * ((+hhmm.slice(0, 2) + +hhmm.slice(3) / 60) - pts[0][0] + 0.5);
  let g = '';
  pps.forEach((v, k) => { const bh = Math.max(0, v) / 100 * (plotB - T - 70); g += `<rect x="${cx(k) - slot * 0.32}" y="${plotB - bh}" width="${slot * 0.64}" height="${bh}" rx="3" fill="#93c5fd"/><text x="${cx(k)}" y="${plotB - bh - 3}" class="pp">${isFinite(v) ? v : ''}%</text>`; });
  g += `<polyline points="${temps.map((t, k) => `${cx(k)},${yT(t)}`).join(' ')}" fill="none" stroke="#c2410c" stroke-width="2"/>`;
  temps.forEach((t, k) => { g += `<circle cx="${cx(k)}" cy="${yT(t)}" r="3" fill="#c2410c"/><text x="${cx(k)}" y="${yT(t) - 7}" class="tt">${t}°</text>`; });
  pts.forEach(([hr], k) => { g += `<text x="${cx(k)}" y="${H - 9}" class="hr">${pad2(hr)}</text>`; });
  const endT = addMin(c.start, c.limitMin);
  [[c.start, '鳴槍'], [endT, '關門']].forEach(([t, lab]) => { const x = xAt(t); if (x < L || x > W - R) return; g += `<line x1="${x}" x2="${x}" y1="${T - 6}" y2="${plotB}" stroke="#13212b" stroke-dasharray="3 3" stroke-opacity=".55"/><text x="${x}" y="${T - 9}" class="mk">${lab} ${t}</text>`; });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="比賽時段逐時氣溫與降雨機率">${g}</svg><div class="wx-legend"><span class="sw bar"></span>降雨機率　<span class="sw line"></span>氣溫</div>`;
}

async function loadWeather() {
  const c = S.course, from = +c.assemble.slice(0, 2) - 1, to = Math.ceil(+c.start.slice(0, 2) + c.limitMin / 60);
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=25.0375&longitude=121.5625&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,wind_speed_10m,weather_code,cloud_cover&timezone=Asia%2FTaipei&start_date=2026-12-20&end_date=2026-12-20';
  try {
    const r = await fetch(u);
    if (!r.ok) throw new Error(r.status);
    const h = (await r.json()).hourly;
    if (!h || !h.time || !h.time.length) throw new Error('no data');
    let rows = '<tr><th>時間</th><th>氣溫</th><th>體感</th><th>濕度</th><th>降雨機率</th><th>風速</th></tr>';
    h.time.forEach((t, i) => {
      const hr = +t.slice(11, 13); if (hr < from || hr > to) return;
      const n = v => { const x = Math.round(Number(v)); return isFinite(x) ? x : '—'; };
      rows += `<tr><td>${t.slice(11)}</td><td>${n(h.temperature_2m[i])}°C</td><td>${n(h.apparent_temperature[i])}°C</td><td>${n(h.relative_humidity_2m[i])}%</td><td>${n(h.precipitation_probability[i])}%</td><td>${n(h.wind_speed_10m[i])} km/h</td></tr>`;
    });
    $('wx').innerHTML = rows;
    $('wxChart').innerHTML = weatherChart(h, from, to, c);
    // 比賽時段摘要；降雨機率高時附上準備建議（一般建議，非大會規定）
    const idx = h.time.map((t, i) => [+t.slice(11, 13), i]).filter(([hr]) => hr >= from && hr <= to).map(([, i]) => i);
    const vals = k => idx.map(i => Math.round(Number(h[k][i]))).filter(isFinite);
    const T = vals('temperature_2m'), PP = vals('precipitation_probability');
    const rng = a => Math.min(...a) === Math.max(...a) ? `${a[0]}` : `${Math.min(...a)}–${Math.max(...a)}`;
    $('wxNote').innerHTML = T.length ? `<div class="sum">比賽時段 ${pad2(from)}–${pad2(to)} 時：${rng(T)}°C，降雨機率 ${rng(PP)}%</div>`
      + (Math.max(...PP) >= 60 ? `<div class="tip">預報可能下雨，準備建議：起跑前穿輕便雨衣保暖、容易摩擦的部位擦防磨膏、寄物袋多放一雙乾襪子和毛巾。</div>` : '') : '';
    const iS = h.time.findIndex(t => t.slice(11, 13) === c.start.slice(0, 2));
    const tC = Math.round(Number(h.temperature_2m[iS])), pp = Math.round(Number(h.precipitation_probability[iS]));
    if (iS >= 0) { skyKind = skyKindOf(Number(h.weather_code[iS]), Number(h.cloud_cover[iS]), pp); applySky(); }
    const gw = $('glanceWx');
    if (gw) { gw.hidden = iS < 0 || !isFinite(tC); gw.classList.toggle('rain', pp >= 60);
      gw.innerHTML = `<span class="k">鳴槍時天氣</span><b>${tC}°C</b>・${pp >= 60 ? '預報有雨，帶輕便雨衣' : pp >= 30 ? `降雨機率 ${pp}%` : '降雨機率低'}`; }
    const now = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    $('wxSrc').textContent = `市府附近・Open-Meteo 預報・取得於 ${now}`;
  } catch (e) {
    $('wx').innerHTML = '<tr><td class="muted">天氣暫時無法取得，請稍後重新整理，或查看中央氣象署。</td></tr>';
    $('wxNote').innerHTML = '';
    $('wxChart').innerHTML = '';
    if ($('glanceWx')) $('glanceWx').hidden = true;
  }
}

// ---------- maps ----------
function addRouteLayers(map, width, lane = false) {
  map.addSource('route', { type: 'geojson', data: line(S.R) });
  if (lane) {
    // 跑者視角：路線畫成鋪在路面上的半透明藍色賽道（寬度隨縮放變化，約一個車道寬），中央白色虛線
    const w = ['interpolate', ['exponential', 2], ['zoom'], 14, 3, 17, 14, 19, 56, 21, 224];
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1d6fd1', 'line-opacity': 0.5, 'line-width': w } });
    map.addLayer({ id: 'route-dash', type: 'line', source: 'route', paint: { 'line-color': '#ffffff', 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1, 19, 3], 'line-dasharray': [3, 3] } });
  } else {
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': width + 3 } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#c2410c', 'line-width': width } });
  }
  map.addSource('marks', { type: 'geojson', data: fc([]) });
  // 標籤互相避讓：起點/終點/折返優先，其次公里數，關門標籤最後（被擋到的放大地圖才出現）
  map.addLayer({ id: 'marks', type: 'symbol', source: 'marks', layout: { 'text-field': ['get', 't'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': false, 'text-padding': 1, 'symbol-sort-key': ['case', ['has', 'aid'], 4, ['has', 'cut'], 3, ['in', 'K', ['get', 't']], 2, 1] }, paint: { 'text-color': ['case', ['has', 'aid'], '#15803d', ['has', 'cut'], '#b91c1c', '#13212b'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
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
  // 補給站（位置依官方公里數在軌跡上推算）
  c.aid.forEach(o => { const q = R[idxAtKm(R, o.km)]; f.push(pt([q[0], q[1]], { t: `補給 ${o.km}K`, aid: 1 })); });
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
  collapseAttribution(overview);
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
      follow.jumpTo({ center: [p[0], p[1]], bearing: S.H[i], padding: followPadding() });
    });
  });
  ovMarker.on('dragend', () => go(nearestIdx(S.R, ovMarker.getLngLat())));

  follow = new maplibregl.Map({ container: 'follow', style: STYLE, center: [p0[0], p0[1]], zoom: 18.6, pitch: 76, maxPitch: 85, bearing: S.H[0], cooperativeGestures: MOBILE, locale: MAP_LOCALE, attributionControl: { compact: true } });
  collapseAttribution(follow);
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
    skyReady = true; applySky();
    addRouteLayers(follow, 7, true);
    follow.addSource('me', { type: 'geojson', data: pt([S.R[S.idx][0], S.R[S.idx][1]]) });
    follow.addLayer({ id: 'me-halo', type: 'circle', source: 'me', paint: { 'circle-radius': 16, 'circle-color': '#c2410c', 'circle-opacity': 0.25, 'circle-pitch-alignment': 'map' } });
    follow.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 9, 'circle-color': '#c2410c', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3, 'circle-pitch-alignment': 'viewport' } });
    addLandmarkLayers(follow, true);
    applyCourseToMaps();
    updatePositionUI(S.idx);
    placeCamera(S.R[S.idx][2]);  // 地圖載入後重新套用鏡頭與標記位置（載入前套用的不會更新標記）
  });
  follow.on('click', e => { togglePlay(false); go(nearestIdx(S.R, e.lngLat)); });
  const co = document.createElement('div'); co.id = 'poiCallout'; co.setAttribute('aria-live', 'polite');
  const hud = document.createElement('div'); hud.id = 'hud'; hud.setAttribute('aria-hidden', 'true');
  $('follow').parentElement.append(hud);
  const rain = document.createElement('div'); rain.id = 'rain'; rain.setAttribute('aria-hidden', 'true');
  $('follow').append(rain); applySky();
  $('follow').parentElement.append(co);
}

// 地圖版權標示預設收合成 ⓘ（點開可看）：MapLibre 載入後會自動展開一次，等第一次畫面穩定再收起
function collapseAttribution(map) {
  map.once('idle', () => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
}

// ---------- course ----------
async function setCourse(id) {
  if (!Object.hasOwn(COURSES, id)) id = 'full';
  togglePlay(false);
  let R, P;
  try {
    [R, P] = await Promise.all([
      fetch(`data/${id}/route.json?v=__BUILD__`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(`data/${id}/pano.json?v=__BUILD__`).then(r => r.ok ? r.json() : []).catch(() => []),
    ]);
  } catch (e) {
    $('sv').innerHTML = '<div id="nopano">路線資料載入失敗<br><small>請確認網路連線後重新整理頁面</small></div>';
    return;
  }
  Object.assign(S, { course: COURSES[id], R, P, H: computeHeadings(R, 60), idx: 0 });
  S.pois = buildPois(); calloutKey = '';
  document.querySelectorAll('.tabs button').forEach(b => { const on = b.dataset.course === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  const url = new URL(location.href); url.searchParams.set('c', id); history.replaceState(null, '', url);
  $('slider').max = R.length - 1;
  renderInfo();
  drawProfile();
  if (!overview) initMaps(); else applyCourseToMaps();
  fitSvMap();
  loadWeather();
  // 網址可帶 ?km=12.5 直接開在指定位置（方便分享某一段）
  const km0 = parseFloat(new URLSearchParams(location.search).get('km'));
  await go(isFinite(km0) ? idxAtKm(R, km0) : 0);
}

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => setCourse(b.dataset.course));
document.querySelector('.tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const bs = [...document.querySelectorAll('.tabs button')], i = bs.indexOf(document.activeElement);
  const n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length];
  n.focus(); setCourse(n.dataset.course);
});
$('info').addEventListener('click', e => {
  const b = e.target.closest('button.seg'); if (!b) return;
  togglePlay(false); go(idxAtKm(S.R, +b.dataset.km));
  document.querySelector('.sv-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('slider').oninput = e => { togglePlay(false); go(+e.target.value); };
$('prev').onclick = () => { togglePlay(false); go(stepIdx(S.R, S.idx, -1, S.step), 700); };
$('next').onclick = () => { togglePlay(false); go(stepIdx(S.R, S.idx, 1, S.step), 700); };
$('step').onchange = e => { S.step = +e.target.value; };
$('play').onclick = () => togglePlay();
$('step').value = String(S.step);
// 手機版面：跑者視角全寬，全貌縮成右上角小窗（點小窗放大、可拖紅點；再點「縮小」收回）；海拔圖移出固定控制列
// 小窗只看路線和紅點；放大後才顯示地標
function showOverviewLandmarks(on) {
  // 小窗只看路線、紅點和主要標示；補給站標籤放大後才出現
  if (overview.getLayer('marks')) overview.setFilter('marks', on ? null : ['!', ['has', 'aid']]);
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
  const hint = document.createElement('span'); hint.className = 'expand-hint'; hint.setAttribute('aria-hidden', 'true');
  hint.innerHTML = '<svg viewBox="0 0 16 16"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/></svg>';
  inset.append($('overview'), close, hint); wrap.append(inset);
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
