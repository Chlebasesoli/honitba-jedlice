// 3D mapa honitby Jedlice – terén, stromy, cesty a myslivecká zařízení
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { TEMATA, DOBY, MESICE } from './lexikon.js';
import { FIREBASE } from './config.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isMobile = matchMedia('(max-width:760px)').matches || matchMedia('(pointer:coarse)').matches;
const narrowMQ = matchMedia('(max-width:760px)'), narrow = () => narrowMQ.matches;   // spodní list místo bočního panelu
const LQ = isMobile;   // mobil: lehčí stromy, terén a textury
const SFX = LQ ? '_m' : '';   // menší obrázky podkladu
const store = {
  get(k, d) { try { const v = localStorage.getItem('hj:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hj:' + k, JSON.stringify(v)); } catch { } }
};
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = s => { if (!s) return ''; const [y, m, d] = String(s).split('-'); return d ? `${+d}. ${+m}. ${y}` : String(s); };

// ---------- typy zařízení ----------
const TYPES = {
  kazatelna: { n: 'Kazatelna', ab: 'K', c: '#e4572e', h: 4, dir: true },
  posed: { n: 'Posed', ab: 'P', c: '#f0a202', h: 3, dir: true },
  zebrik: { n: 'Žebřík', ab: 'Ž', c: '#c9a227', h: 3, dir: true },
  fotopast: { n: 'Fotopast', ab: 'F', c: '#2a9dd8', h: 1, dir: true },
  krmelec: { n: 'Krmelec', ab: 'Kr', c: '#8a5a3b', h: 0 },
  zasypnik: { n: 'Zásypník', ab: 'Z', c: '#b07d4f', h: 0 },
  slaniste: { n: 'Slaniště', ab: 'S', c: '#7d8a91', h: 0 },
  vnadiste: { n: 'Vnadiště', ab: 'V', c: '#a33b2f', h: 0 },
  napajedlo: { n: 'Napajedlo', ab: 'N', c: '#1f6fb2', h: 0 },
  kaliste: { n: 'Kaliště', ab: 'Ka', c: '#6d5a42', h: 0 },
  oplocenka: { n: 'Oplocenka', ab: 'O', c: '#6c9a2f', h: 0 },
  jine: { n: 'Jiné', ab: '?', c: '#7a62b8', h: 0 },
};
const STATES = { ok: 'V pořádku', oprava: 'Potřebuje opravu', nefunkcni: 'Nefunkční', plan: 'Plánované' };
const STATE_CLS = { ok: '', oprava: 'warn', nefunkcni: 'bad', plan: 'plan' };
const DIRS = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'];
const DIRNAME = { S: 'severu', SV: 'severovýchodu', V: 'východu', JV: 'jihovýchodu', J: 'jihu', JZ: 'jihozápadu', Z: 'západu', SZ: 'severozápadu' };
const dirOf = deg => DIRS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];

// ---------- souřadnice ----------
proj4.defs('EPSG:5514', '+proj=krovak +lat_0=49.5 +lon_0=24.83333333333333 +alpha=30.28813972222222 +k=0.9999 +x_0=0 +y_0=0 +ellps=bessel +towgs84=570.8,85.7,462.8,4.998,1.587,5.261,3.56 +units=m +no_defs');
let META, SIZE, HALF, G, STEP, Z0;
let H, C;              // výšky terénu, výška porostu (mřížka)
let EX = store.get('ex', 1.5);
const toWGS = (x, y) => { const [lon, lat] = proj4('EPSG:5514', 'EPSG:4326', [x + META.x0, y + META.y0]); return { lat, lon }; };
const fromWGS = (lat, lon) => { const [X, Y] = proj4('EPSG:4326', 'EPSG:5514', [lon, lat]); return { x: X - META.x0, y: Y - META.y0 }; };
const fmtLL = ({ lat, lon }) => `${lat.toFixed(5)}N, ${lon.toFixed(5)}E`;

function hAt(x, y) {
  const gx = Math.min(Math.max(x / STEP, 0), G - 1.001), gy = Math.min(Math.max((SIZE - y) / STEP, 0), G - 1.001);
  const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, k = j * G + i;
  return (H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fy) + (H[k + G] * (1 - fx) + H[k + G + 1] * fx) * fy;
}
function cAt(x, y) {
  const i = Math.round(Math.min(Math.max(x / STEP, 0), G - 1)), j = Math.round(Math.min(Math.max((SIZE - y) / STEP, 0), G - 1));
  return C[j * G + i];
}
const wy = h => (h - Z0) * EX;
const toW = (x, y, up = 0) => new THREE.Vector3(x - HALF, wy(hAt(x, y)) + up, HALF - y);
const fromW = v => ({ x: v.x + HALF, y: HALF - v.z });
const inside = (x, y) => x >= 0 && y >= 0 && x <= SIZE && y <= SIZE;

// ---------- načítání ----------
let loadedBytes = 0;
const lbar = $('#lbar'), ltxt = $('#ltxt');
async function fetchBytes(url, label, expect) {
  ltxt.textContent = label;
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(); const parts = []; let n = 0;
  for (; ;) {
    const { done, value } = await rd.read(); if (done) break;
    parts.push(value); n += value.length; loadedBytes += value.length;
    lbar.style.width = Math.min(100, loadedBytes / 1e6 / expect * 100) + '%';
    ltxt.textContent = `${label} ${(loadedBytes / 1e6).toFixed(1)} MB`;
  }
  return new Blob(parts);
}
async function blobToImage(blob) {
  return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

// ---------- scéna ----------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
const PR_MAX = Math.min(devicePixelRatio, isMobile ? 1.5 : 2);
let prCur = PR_MAX;
renderer.setPixelRatio(prCur);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 2, 40000);
const skyLight = () => matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
function applySky() {
  const dark = skyLight();
  const col = new THREE.Color(dark ? 0x22323a : 0xc9dae2);
  scene.background = col; scene.fog = new THREE.Fog(col, 4000, 16000);
}
applySky();
new MutationObserver(applySky).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
scene.add(new THREE.HemisphereLight(0xe8f0f4, 0x3b4a30, 1.5));
const sun = new THREE.DirectionalLight(0xfff1d8, 2.2); sun.position.set(-1, 1.3, 0.6); scene.add(sun);

const controls = new MapControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.zoomToCursor = true;
controls.minDistance = 25; controls.maxDistance = 11000;
controls.maxPolarAngle = 1.45;
controls.screenSpacePanning = false;

function detailOn(v) {
  const el = $('#detail'), was = el.classList.contains('on');
  el.classList.toggle('on', v); document.body.classList.toggle('dopen', v);
  if (v && !was) setSheet('half'); else applyOffset();
}
// mobil: panel jako vysouvací list – 'peek' (jen hlavička), 'half', 'full'
let sheet = 'half';
function setSheet(s) {
  const el = $('#detail'); sheet = s;
  if (narrow()) { const h = el.querySelector('header'); if (h) el.style.setProperty('--peek', h.offsetHeight + 'px'); }
  el.classList.toggle('peek', narrow() && s === 'peek'); el.classList.toggle('full', narrow() && s === 'full');
  applyOffset(); dirty = true; setTimeout(applyOffset, 260);   // po animaci listu
}
{
  const el = $('#detail'); let sd = null;
  el.addEventListener('pointerdown', e => {
    if (!narrow() || !e.target.closest('header') || e.target.closest('button,input,select,a')) return;
    sd = { y: e.clientY, t: performance.now() }; try { el.setPointerCapture(e.pointerId); } catch {}
  });
  el.addEventListener('pointerup', e => {
    if (!sd) return; const dy = e.clientY - sd.y; sd = null;
    const up = { peek: 'half', half: 'full', full: 'full' }, dn = { full: 'half', half: 'peek', peek: 'peek' };
    if (dy < -25) setSheet(up[sheet]); else if (dy > 25) setSheet(dn[sheet]);
    else if (Math.abs(dy) < 10) setSheet(sheet === 'peek' ? 'half' : sheet === 'full' ? 'half' : 'peek');
  });
  el.addEventListener('pointercancel', () => { sd = null; });
  new ResizeObserver(() => applyOffset()).observe(el);
}
// mobil: posun obrazu nad list jen mírný – velký posun kazil vykreslení horní části mapy
function applyOffset() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const open = document.body.classList.contains('dopen') && !fp.on && w && h;
  if (open && narrow()) { const s = Math.min($('#detail').offsetHeight, h * 0.14); camera.setViewOffset(w, h, 0, Math.round(s / 2), w, h); dirty = true; }
  else if (open && w > 820) camera.setViewOffset(w, h, Math.min(220, (w - 400) / 2), 0, w, h);   // detail vpravo – posunout obraz doleva
  else camera.clearViewOffset();
  dirty = true;
}
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
  applyOffset();
  dirty = true;
}
new ResizeObserver(resize).observe(canvas.parentElement);

let dirty = true;
controls.addEventListener('change', () => { dirty = true; });

// ---------- terén ----------
let terrain, skirt, tex, texCanvas, tctx, TEX, baseImgs = {}, S;
function buildTerrain() {
  const s = LQ ? 3 : 1, n = Math.floor((G - 1) / s) + 1;
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const k = r * n + c, x = c * s * STEP, y = SIZE - r * s * STEP;
    pos[k * 3] = x - HALF; pos[k * 3 + 1] = wy(H[r * s * G + c * s]); pos[k * 3 + 2] = HALF - y;
    uv[k * 2] = x / SIZE; uv[k * 2 + 1] = y / SIZE;
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6); let q = 0;
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const a = r * n + c, b = a + 1, d = a + n, e = d + 1;
    idx[q++] = a; idx[q++] = d; idx[q++] = b; idx[q++] = b; idx[q++] = d; idx[q++] = e;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  terrain = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex }));
  terrain.userData = { n, s };
  terrain.raycast = () => { };
  scene.add(terrain);
  buildSkirt();
}
function updateTerrainHeights() {
  const { n, s } = terrain.userData, p = terrain.geometry.attributes.position;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) p.array[(r * n + c) * 3 + 1] = wy(H[r * s * G + c * s]);
  p.needsUpdate = true; terrain.geometry.computeBoundingSphere();
  scene.remove(skirt); skirt.geometry.dispose(); buildSkirt();
}
function buildSkirt() {
  // boky „modelu“ – řez zeminou
  const pts = [];
  const step = 8;
  for (let x = 0; x <= SIZE; x += step) pts.push([x, 0]);
  for (let y = 0; y <= SIZE; y += step) pts.push([SIZE, y]);
  for (let x = SIZE; x >= 0; x -= step) pts.push([x, SIZE]);
  for (let y = SIZE; y >= 0; y -= step) pts.push([0, y]);
  const bottom = wy(META.zmin) - 70;
  const pos = [], col = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const a = [x1 - HALF, wy(hAt(x1, y1)), HALF - y1], b = [x2 - HALF, wy(hAt(x2, y2)), HALF - y2];
    const a0 = [a[0], bottom, a[2]], b0 = [b[0], bottom, b[2]];
    pos.push(...a, ...a0, ...b, ...b, ...a0, ...b0);
    const top = [0.42, 0.33, 0.24], bot = [0.22, 0.17, 0.13];
    col.push(...top, ...bot, ...top, ...top, ...bot, ...bot);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  skirt = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  skirt.raycast = () => { };
  scene.add(skirt);
}

// ---------- vrstvy (kreslené do textury) ----------
const LAYERS = [
  ['stromy', 'Stromy (3D)', true], ['budovy', 'Budovy (3D)', true], ['cesty', 'Lesní cesty a silnice', true],
  ['pruseky', 'Průseky', true], ['toky', 'Potoky a vodní plochy', true], ['nazvy', 'Pomístní názvy', true],
  ['zarizeni', 'Zařízení – štítky', true], ['honitba', 'Hranice honitby', true], ['stat', 'Státní hranice', true],
  ['ku', 'Hranice katastrů', false], ['vedeni', 'Elektrické vedení', false], ['smery', 'Směry výhledu a záběru', true],
  ['vitr', 'Vítr na mapě (proudnice)', false],
];
const L = Object.assign(Object.fromEntries(LAYERS.map(([k, , d]) => [k, d])), store.get('layers', {}));
let base = store.get('base', 'map');
let VEC = { };
let boundary = null;      // [[x,y],...] – platná hranice (vlastní úprava, jinak oficiální)
let ownBoundary = null;   // úprava uložená v nastaveni/hranice
const officialBoundary = () => VEC.honitba?.pts?.length > 2 ? VEC.honitba.pts : null;
const pickBoundary = () => { boundary = ownBoundary || officialBoundary(); buildFence(); colorTrees(); };
let draftPoly = null;     // rozpracované měření / hranice
let viewshed = null;      // {id, cv, x, y, R, ha}
let wind = null;          // ze kterého směru fouká (°)

const P = (x, y) => [x * S, (SIZE - y) * S];
function pathOf(ctx, cs, close) {
  ctx.beginPath();
  cs.forEach((p, i) => { const [a, b] = P(p[0], p[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
  if (close) ctx.closePath();
}
function stroke(ctx, items, w, col, dash) {
  ctx.lineWidth = w; ctx.strokeStyle = col; ctx.setLineDash(dash || []);
  for (const it of items) { pathOf(ctx, it.c); ctx.stroke(); }
  ctx.setLineDash([]);
}
let composeQueued = false;
function compose() { if (!composeQueued) { composeQueued = true; requestAnimationFrame(doCompose); } }
function doCompose() {
  composeQueued = false;
  const ctx = tctx, img = baseImgs[base] || baseImgs.map, orto = base === 'orto';
  ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.drawImage(img, 0, 0, TEX, TEX);
  const m = S;
  if (L.toky) {
    ctx.fillStyle = orto ? 'rgba(60,120,180,.35)' : '#6b9fc7';
    for (const p of VEC.voda || []) { ctx.beginPath(); for (const ring of p.c) { ring.forEach((q, i) => { const [a, b] = P(q[0], q[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); } ctx.fill('evenodd'); }
    stroke(ctx, (VEC.toky || []).filter(t => t.s), Math.max(2, 2 * m), orto ? '#7fc0ff' : '#2f6fa8');
    stroke(ctx, (VEC.toky || []).filter(t => !t.s), Math.max(1.6, 1.5 * m), orto ? '#7fc0ff' : '#2f6fa8', [6, 5]);
  }
  if (L.vedeni) stroke(ctx, VEC.vedeni || [], 1.5, 'rgba(60,60,60,.7)', [10, 4, 2, 4]);
  if (L.pruseky) stroke(ctx, VEC.pruseky || [], Math.max(2, 2.5 * m), orto ? 'rgba(230,230,200,.55)' : 'rgba(205,214,165,.9)', [7, 5]);
  if (L.cesty) {
    const udr = (VEC.cesty || []).filter(c => c.k === 'udr'), neudr = (VEC.cesty || []).filter(c => c.k !== 'udr');
    stroke(ctx, neudr, Math.max(2.4, 2.5 * m), orto ? 'rgba(255,240,200,.85)' : '#8a6d3e', [5, 4]);
    stroke(ctx, udr, Math.max(4.6, 4 * m), '#5a4426');
    stroke(ctx, udr, Math.max(2.8, 3 * m), orto ? '#fff1c9' : '#f1dfa6');
    stroke(ctx, VEC.silnice || [], Math.max(6.5, 7 * m), '#3b3b3b');
    stroke(ctx, VEC.silnice || [], Math.max(4.6, 5.5 * m), '#fdf8ea');
  }
  if (L.ku) stroke(ctx, VEC.ku || [], 2.5, orto ? 'rgba(230,200,255,.9)' : '#6e4e8a', [12, 6]);
  if (L.stat) { stroke(ctx, VEC.stat || [], 9, 'rgba(255,255,255,.55)'); stroke(ctx, VEC.stat || [], 5, '#b3261e', [16, 8]); }
  // směry výhledu kazatelen a záběru fotopastí
  if (L.smery) for (const d of devices.values()) {
    if (d.smer == null || d.smer === '' || !TYPES[d.typ]?.dir) continue;
    const l = d.loc, R = d.typ === 'fotopast' ? 25 : 120, a = (+d.smer) * Math.PI / 180, half = d.typ === 'fotopast' ? 0.38 : 0.6;
    const [cx, cy] = P(l.x, l.y);
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R * m, a - Math.PI / 2 - half, a - Math.PI / 2 + half); ctx.closePath();
    ctx.fillStyle = hexA(TYPES[d.typ].c, .12); ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = hexA(TYPES[d.typ].c, .5); ctx.stroke();
  }
  if (viewshed) {
    const v = viewshed, [x0, y0] = P(v.x - v.R, v.y + v.R);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(v.cv, x0, y0, 2 * v.R * m, 2 * v.R * m);
    const [cx, cy] = P(v.x, v.y);
    ctx.beginPath(); ctx.arc(cx, cy, v.R * m, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,107,26,.9)'; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
  }
  if (wind != null && selected && devices.get(selected)) {
    const l = devices.get(selected).loc, to = (wind + 180) * Math.PI / 180, R = 350;
    const [cx, cy] = P(l.x, l.y);
    const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * m);
    gr.addColorStop(0, 'rgba(120,70,190,.55)'); gr.addColorStop(1, 'rgba(120,70,190,0)');
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * m, to - Math.PI / 2 - 0.45, to - Math.PI / 2 + 0.45); ctx.closePath();
    ctx.fillStyle = gr; ctx.fill();
  }
  if (L.honitba && boundary && boundary.length > 2) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, TEX, TEX);
    boundary.forEach((p, i) => { const [a, b] = P(p[0], p[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath();
    ctx.clip('evenodd');
    ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,.55)'; ctx.fillRect(0, 0, TEX, TEX);   // okolí méně barevné
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = orto ? 'rgba(20,22,20,.30)' : 'rgba(40,40,36,.22)'; ctx.fillRect(0, 0, TEX, TEX);
    ctx.restore();
    pathOf(ctx, boundary, true); ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(40,20,0,.55)'; ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = '#ff6b1a'; ctx.stroke();
  }
  if (draftPoly && draftPoly.pts.length) {
    const pts = draftPoly.pts;
    pathOf(ctx, pts, draftPoly.kind === 'boundary' && pts.length > 2);
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = draftPoly.kind === 'boundary' ? '#ff6b1a' : '#ffd23f'; ctx.stroke();
    for (const p of pts) { const [a, b] = P(p[0], p[1]); ctx.beginPath(); ctx.arc(a, b, 6, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#222'; ctx.stroke(); }
  }
  if (gotoMark) {
    const [a, b] = P(gotoMark.x, gotoMark.y);
    ctx.beginPath(); ctx.arc(a, b, 10, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = '#ff6b1a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(a, b, 3, 0, 7); ctx.fillStyle = '#ff6b1a'; ctx.fill();
  }
  tex.needsUpdate = true; dirty = true;
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

// ---------- stromy ----------
let treeGroup, treeChunks = [];
const CH = 520;
const CLEAR = { kazatelna: 6, posed: 5, krmelec: 7, zasypnik: 3, slaniste: 2.5, vnadiste: 4, napajedlo: 4.5, kaliste: 5.5, jine: 1.5 };
function treeHidden(x, y) {
  if (NET) { const sn = nearestRoad(x, y, 4); if (sn && sn.d < RCLS[sn.k].w + 0.5) return true; }   // cesty bez stromů
  for (const d of devices.values()) {
    const r = CLEAR[d.typ]; if (!r) continue;
    const dx = x - d.loc.x, dy = y - d.loc.y; if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}
function refreshTreesNear(locs) {
  if (!TREES) return;
  const cells = new Set(locs.map(l => Math.min(9, Math.floor(l.y / CH)) * 100 + Math.min(9, Math.floor(l.x / CH))));
  placeTrees(ch => cells.has(Math.floor(ch.cy / CH) * 100 + Math.floor(ch.cx / CH)) || locs.some(l => Math.abs(l.x - ch.cx) < CH / 2 + 10 && Math.abs(l.y - ch.cy) < CH / 2 + 10));
}
function treeGeos() {
  // Geometrie v jednotkách: x,z × poloměr koruny, y × výška stromu (0 = zem, 1 = špička).
  // Barvy vrcholů = „stínování“ (spodek a nitro koruny tmavší); odstín dodává barva instance.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hsh = (x, y, z) => { const v = Math.sin(Math.round(x * 1e3) * 12.9898 + Math.round(y * 1e3) * 78.233 + Math.round(z * 1e3) * 37.719) * 43758.5453; return v - Math.floor(v); };
  const prep = g => { const r = g.index ? g.toNonIndexed() : g; r.deleteAttribute('uv'); return r; };
  const shade = (g, f) => { const p = g.attributes.position, a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const c = f(p.getX(i), p.getY(i), p.getZ(i)); a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const trunk = (top, r0, col, segY = 3) => shade(prep(new THREE.CylinderGeometry(r0 * 0.5, r0, top, LQ ? 5 : 7, LQ ? Math.max(1, Math.ceil(segY / 3)) : segY, true).translate(0, top / 2, 0)),
    typeof col === 'function' ? (x, y) => col(y / top) : (x, y) => { const v = 0.75 + 0.35 * y / top; return col.map(c => c * v); });
  // smrk: patra větví s nepravidelným, svěšeným okrajem
  function spruce(yb, tiers, seg, rim) {
    const parts = [], tr = trunk(yb + (1 - yb) * 0.6, 0.07, [0.36, 0.27, 0.21]);
    for (let k = 0; k < tiers; k++) {
      const f = k / tiers, y0 = yb + (1 - yb) * f * 0.86, hgt = (1 - yb) * (k === tiers - 1 ? 1 - f * 0.86 : 0.3);
      const rad = 0.8 * Math.pow(1 - f, 0.9) + 0.1;
      const g = new THREE.ConeGeometry(rad, hgt, seg, 1, true).translate(0, y0 + hgt / 2, 0);
      const p = g.attributes.position, jit = [];
      for (let i = 0; i <= seg; i++) jit.push(0.78 + rnd() * 0.42);
      jit[seg] = jit[0];
      for (let i = 0; i < p.count; i++) if (p.getY(i) < y0 + hgt * 0.5) {   // okraj patra
        const j = jit[i % (seg + 1)]; p.setX(i, p.getX(i) * j); p.setZ(i, p.getZ(i) * j); p.setY(i, p.getY(i) - 0.06 * j * (1 - yb));   // svěšené větve
      }
      g.computeVertexNormals();
      parts.push(shade(prep(g), (x, y) => { const up = (y - yb) / (1 - yb), lip = y < y0 + hgt * 0.3 ? 0.62 : 1.06;
        const v = (0.5 + 0.55 * up) * lip; return [v * 0.97, v, v * 0.94]; }));
    }
    return [mergeGeometries(parts), tr];
  }
  // listnáč: koruna z několika zaoblených shluků, spodek ve stínu
  function broadleaf(yb, blobs, detail) {
    const cy = yb + (1 - yb) * 0.52, ry = (1 - yb) * 0.5;
    const parts = [], tr = trunk(cy, 0.08, [0.5, 0.47, 0.42]);
    const spec = [[0, cy + ry * 0.12, 0, 0.78, ry * 0.85, detail]];
    for (let i = 0; i < blobs; i++) { const a = i / blobs * Math.PI * 2 + rnd() * 0.6, d = 0.42 + rnd() * 0.12;
      spec.push([Math.cos(a) * d, cy - ry * 0.15 + rnd() * ry * 0.45, Math.sin(a) * d, 0.5 + rnd() * 0.12, ry * (0.55 + rnd() * 0.15), 0]); }
    const bottom = cy - ry, top = cy + ry * 1.1;
    for (const [bx, by, bz, sr, sy, det] of spec) {
      const g = prep(new THREE.IcosahedronGeometry(1, det));
      const p = g.attributes.position, n = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = 0.9 + 0.18 * hsh(x + bx, y + by, z + bz);   // hrbolatý povrch (stejný posun pro sdílené vrcholy)
        p.setXYZ(i, bx + x * sr * w, by + y * sy * w, bz + z * sr * w);
        const nn = new THREE.Vector3(x / sr, y / sy, z / sr).normalize(); n.set([nn.x, nn.y, nn.z], i * 3);
      }
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      parts.push(shade(g, (x, y, z) => { const up = Math.min(1, Math.max(0, (y - bottom) / (top - bottom))), out = Math.min(1, Math.hypot(x, z));
        const v = 0.42 + 0.5 * up + 0.16 * out; return [v, v, v * 0.92]; }));
    }
    return [mergeGeometries(parts), tr];
  }
  const farCone = yb => shade(prep(new THREE.ConeGeometry(0.85, 1 - yb, LQ ? 5 : 7, 1, true).translate(0, yb + (1 - yb) / 2, 0)), (x, y) => { const v = 0.55 + 0.5 * (y - yb) / (1 - yb); return [v, v, v * 0.95]; });
  const farBlob = yb => { const cy = yb + (1 - yb) * 0.52, ry = (1 - yb) * 0.5, g = prep(LQ ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0)), p = g.attributes.position, n = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * 0.95, cy + y * ry, z * 0.95); const v = new THREE.Vector3(x, y, z).normalize(); n.set([v.x, v.y, v.z], i * 3); }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    return shade(g, (x, y) => { const v = 0.5 + 0.55 * (y - cy + ry) / (2 * ry); return [v, v, v * 0.93]; }); };
  // borovice: dlouhý holý kmen (nahoře oranžový), koruna z plochých nepravidelných chomáčů
  function pine(yb) {
    const tr = trunk(0.93, 0.06, t => t < 0.45 ? [0.42, 0.35, 0.3].map(c => c * (0.8 + t * 0.4)) : [0.78, 0.47, 0.27].map(c => c * (0.85 + (t - 0.45) * 0.3)), 4);
    const parts = [], cl = [[0, 0.95, 0, 0.5, 0.07], [0.32, 0.86, 0.1, 0.55, 0.08], [-0.28, 0.8, -0.2, 0.6, 0.09], [0.05, 0.74, 0.36, 0.5, 0.08], [-0.2, 0.9, 0.3, 0.45, 0.07]].slice(0, LQ ? 3 : 5);
    for (const [bx, by0, bz, sr, sy] of cl) {
      const by = yb + (1 - yb) * (by0 - 0.62) / 0.38;
      const g = prep(new THREE.IcosahedronGeometry(1, LQ ? 0 : 1)), p = g.attributes.position, n = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = 0.85 + 0.3 * hsh(x + bx, y + by0, z + bz);
        p.setXYZ(i, bx + x * sr * w, by + y * sy * (1 - yb) * 4 * w, bz + z * sr * w); const v = new THREE.Vector3(x / sr, y / sy, z / sr).normalize(); n.set([v.x, v.y, v.z], i * 3); }
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      parts.push(shade(g, (x, y) => { const v = y > by ? 1.05 : 0.6; return [v, v, v * 0.93]; }));
    }
    return [mergeGeometries(parts), tr];
  }
  // bříza: bílý kmen s tmavými pruhy, užší světlá koruna
  function birch(yb) {
    const tr = trunk(yb + (1 - yb) * 0.75, 0.05, t => { const d = (Math.sin(t * 61) > 0.72 || t < 0.08) ? 0.35 : 0.92; return [d, d, d * 0.96]; }, 14);
    const [crown] = broadleaf(yb, LQ ? 2 : 3, LQ ? 0 : 1);
    crown.scale(0.72, 1, 0.72);
    return [crown, tr];
  }
  const farPine = yb => { const g = farBlob(yb); g.scale(0.9, 0.55, 0.9); g.translate(0, (1 - yb) * 0.3 + yb * 0.45, 0); return g; };
  const farBirch = yb => { const g = farBlob(yb); g.scale(0.72, 1, 0.72); return g; };
  // pořadí: druh (smrk, listnáč, borovice, bříza) + 4 × vzrostlý; [koruna zblízka, koruna zdálky, kmen]
  const ST = LQ ? 5 : 8, SS = LQ ? 6 : 9, BD = LQ ? 0 : 1, BB = LQ ? 3 : 4;
  return [
    [...spruce(0.06, ST, SS), farCone(0.1)],
    [...broadleaf(0.28, BB, BD), farBlob(0.28)],
    [...pine(0.5), farPine(0.5)],
    [...birch(0.3), farBirch(0.3)],
    [...spruce(0.32, ST, SS), farCone(0.34)],
    [...broadleaf(0.42, BB + 1, BD), farBlob(0.42)],
    [...pine(0.62), farPine(0.62)],
    [...birch(0.42), farBirch(0.42)],
  ].map(([near, trunk, far]) => [near, far, trunk]);
}
let TREES = null;
function buildTrees(buf) {
  const dv = new DataView(buf), n = buf.byteLength / 8;
  TREES = { x: new Float32Array(n), y: new Float32Array(n), h: new Float32Array(n), r: new Float32Array(n), t: new Uint8Array(n), c: new Uint8Array(n), rot: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const o = i * 8;
    TREES.x[i] = dv.getUint16(o, true) / 10; TREES.y[i] = dv.getUint16(o + 2, true) / 10;
    TREES.h[i] = dv.getUint8(o + 4) / 4; TREES.r[i] = dv.getUint8(o + 5) / 10; TREES.t[i] = dv.getUint8(o + 6); TREES.c[i] = dv.getUint8(o + 7);
    TREES.rot[i] = (i * 2.399963) % 6.283;
  }
  const geos = treeGeos();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const trunkMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  treeGroup = new THREE.Group(); scene.add(treeGroup);
  // druh: jehličnan → smrk / borovice (světlejší na ortofotu), listnáč → ostatní / bříza (světlejší)
  const pct = (t, q) => { const v = []; for (let i = 0; i < n; i += 7) if (TREES.t[i] === t) v.push(TREES.c[i]); v.sort((a, b) => a - b); return v[Math.floor(v.length * q)] ?? 255; };
  const pineC = pct(0, 0.7), birchC = pct(1, 0.66);
  TREES.sp = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const jit = ((i * 7919) % 100) / 100 * 14 - 7;   // rozmazat hranici, ať druhy nejsou v pruzích
    TREES.sp[i] = TREES.t[i] === 0 ? (TREES.h[i] > 10 && TREES.c[i] + jit >= pineC ? 2 : 0) : (TREES.c[i] + jit >= birchC ? 3 : 1);
  }
  // stromy na okraji lesa mají korunu až k zemi
  const edge = (x, y) => { for (const [dx, dy] of [[9, 0], [-9, 0], [0, 9], [0, -9], [6, 6], [-6, 6], [6, -6], [-6, -6]]) if (cAt(x + dx, y + dy) < 2) return true; return false; };
  // okraje lesa u luk a cest lemují břízy, duby a buky (podle Street View z 7/2026) – část jehličnanů na okraji přebarvit
  const EDGE = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!edge(TREES.x[i], TREES.y[i])) continue;
    EDGE[i] = 1;
    if (TREES.sp[i] === 1 || TREES.sp[i] === 3) continue;
    const q = ((i * 2654435761) >>> 0) % 100;
    if (q < 30) TREES.sp[i] = 3; else if (q < 50) TREES.sp[i] = 1;
  }
  const NC = Math.ceil(SIZE / CH), buckets = new Map();
  for (let i = 0; i < n; i++) {
    const tall = TREES.h[i] > 14 && !EDGE[i];
    const k = (Math.min(NC - 1, Math.floor(TREES.y[i] / CH)) * NC + Math.min(NC - 1, Math.floor(TREES.x[i] / CH))) * 8 + TREES.sp[i] + (tall ? 4 : 0);
    let b = buckets.get(k); if (!b) buckets.set(k, b = []); b.push(i);
  }
  for (const [k, ids] of buckets) {
    // náhodné pořadí: zdálky se kreslí jen prvních N stromů (proředění), bez pruhů
    for (let i = ids.length - 1, sd = k * 7 + 3; i > 0; i--) { sd = (sd * 16807) % 2147483647; const j = sd % (i + 1); const t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
    const variant = k & 7, sp = variant & 3, type = sp === 0 || sp === 2 ? 0 : 1, cell = k >> 3;
    const near = new THREE.InstancedMesh(geos[variant][0], mat, ids.length);
    const far = new THREE.InstancedMesh(geos[variant][1], mat, ids.length);
    near.setColorAt(0, new THREE.Color());
    const trunk = new THREE.InstancedMesh(geos[variant][2], trunkMat, ids.length);   // kmen bez zeleného odstínu koruny
    far.instanceMatrix = near.instanceMatrix; far.instanceColor = near.instanceColor; trunk.instanceMatrix = near.instanceMatrix;
    near.raycast = far.raycast = trunk.raycast = () => { };
    const cx = (cell % (NC)) * CH + CH / 2, cy = Math.floor(cell / NC) * CH + CH / 2;
    const ch = { ids, near, far, trunk, cx, cy, type, sp };
    treeChunks.push(ch);
    treeGroup.add(near, far, trunk);
  }
  colorTrees(); placeTrees();
}
// barvy stromů; za hranicí honitby jsou stromy šedší, ať honitba vynikne
function colorTrees() {
  if (!TREES) return;
  let mask = null, MS = 10, MN = Math.ceil(SIZE / MS);
  if (L.honitba && boundary && boundary.length > 2) {
    const cv = document.createElement('canvas'); cv.width = cv.height = MN;
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.beginPath();
    boundary.forEach(([x, y], i) => i ? c.lineTo(x / MS, (SIZE - y) / MS) : c.moveTo(x / MS, (SIZE - y) / MS)); c.closePath(); c.fill();
    const d = c.getImageData(0, 0, MN, MN).data; mask = new Uint8Array(MN * MN); for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] > 0;
  }
  const col = new THREE.Color();
  for (const ch of treeChunks) {
    ch.ids.forEach((i, j) => {
      const v = (TREES.c[i] - 60) / 120, jit = ((i * 7919) % 100) / 100;
      const out = mask && !mask[Math.min(MN - 1, (SIZE - TREES.y[i]) / MS | 0) * MN + Math.min(MN - 1, TREES.x[i] / MS | 0)];
      const sat = out ? 0.45 : 1, lit = out ? 0.92 : 1;
      if (ch.sp === 0) col.setHSL(0.36 + jit * 0.03, (0.30 + jit * 0.08) * sat, (0.2 + v * 0.05 + jit * 0.03) * lit);        // smrk – tmavý, do modra
      else if (ch.sp === 2) col.setHSL(0.27 + jit * 0.03, (0.33 + jit * 0.08) * sat, (0.24 + v * 0.05 + jit * 0.04) * lit);   // borovice
      else if (ch.sp === 3) col.setHSL(0.19 + jit * 0.04, (0.48 + jit * 0.1) * sat, (0.36 + v * 0.06 + jit * 0.05) * lit);    // bříza – světlá
      else col.setHSL(0.24 + jit * 0.05, (0.40 + jit * 0.08) * sat, (0.26 + v * 0.07 + jit * 0.04) * lit);                    // ostatní listnáče
      ch.near.setColorAt(j, col);
    });
    ch.near.instanceColor.needsUpdate = true;
  }
  dirty = true;
}
function placeTrees(only) {
  if (!TREES) return;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
  for (const ch of treeChunks) {
    if (only && !only(ch)) continue;
    ch.ids.forEach((i, j) => {
      const x = TREES.x[i], y = TREES.y[i];
      p.set(x - HALF, wy(hAt(x, y)) - 0.3, HALF - y);
      const u = ((i * 2654435761) >>> 0) / 4294967296, w = ((i * 40503) % 1000) / 1000;
      e.set((u - 0.5) * 0.06, TREES.rot[i], (w - 0.5) * 0.06); q.setFromEuler(e);   // mírný náklon
      const k = [0.64, 1, 0.95, 0.8][ch.sp];   // smrky (jak na fotce u louky) a břízy štíhlejší
      if (treeHidden(x, y)) s.set(0, 0, 0); else s.set(TREES.r[i] * k * (0.88 + 0.24 * u), TREES.h[i] + 0.3, TREES.r[i] * k * (0.88 + 0.24 * w));
      ch.near.setMatrixAt(j, m.compose(p, q, s));
    });
    ch.near.instanceMatrix.needsUpdate = true;
    ch.near.computeBoundingSphere(); ch.far.boundingSphere = ch.near.boundingSphere.clone(); ch.trunk.boundingSphere = ch.near.boundingSphere.clone();
    ch.center = toW(ch.cx, ch.cy);
  }
  dirty = true;
}
function updateTreeLOD() {
  if (!treeGroup) return;
  treeGroup.visible = L.stromy;
  const nearD = fp.on || drv.on ? (LQ ? 350 : 2500) : (LQ ? 220 : 950);
  // zdálky proředit: stromy splývají a les je vidět i na podkladu
  const full = LQ ? 450 : 2600, thin = LQ ? 0.07 : 0.35, span = LQ ? 1800 : 7000;
  const cp = camera.position, H = CH / 2;
  for (const ch of treeChunks) {
    // vzdálenost k obdélníku chunku (ne ke středu) – jinak je „blízko“ i půlka lesa
    const c = ch.center, dx = Math.max(0, Math.abs(cp.x - c.x) - H), dz = Math.max(0, Math.abs(cp.z - c.z) - H);
    const d = Math.hypot(dx, dz, cp.y - c.y);
    const isNear = d < nearD;
    ch.near.visible = ch.trunk.visible = isNear; ch.far.visible = !isNear;
    const f = d <= full ? 1 : Math.max(thin, 1 - (1 - thin) * (d - full) / span);
    ch.near.count = ch.trunk.count = ch.ids.length;
    ch.far.count = Math.ceil(ch.ids.length * f);
  }
}

// ---------- budovy ----------
let buildGroup;
function buildBuildings() {
  if (buildGroup) { scene.remove(buildGroup); buildGroup.traverse(o => o.geometry?.dispose()); }
  buildGroup = new THREE.Group();
  const wall = new THREE.MeshLambertMaterial({ color: 0xe9e2d3 }), roof = new THREE.MeshLambertMaterial({ color: 0x9b4a32 });
  for (const b of VEC.budova || []) {
    const ring = b.c[0]; if (ring.length < 4) continue;
    let minH = 1e9, cx = 0, cy = 0;
    for (const [x, y] of ring) { minH = Math.min(minH, hAt(x, y)); cx += x; cy += y; }
    cx /= ring.length; cy /= ring.length;
    const shape = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x - cx, y - cy)));
    let area = Math.abs(THREE.ShapeUtils.area(shape.getPoints()));
    const hgt = area > 400 ? 7 : area > 80 ? 6 : 3.2;
    const g = new THREE.ExtrudeGeometry(shape, { depth: hgt, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, [roof, wall]);
    mesh.position.set(cx - HALF, wy(minH) - 0.5, HALF - cy);
    mesh.raycast = () => { };
    buildGroup.add(mesh);
  }
  scene.add(buildGroup);
  buildGroup.visible = L.budovy;
}

// ---------- hranice honitby ve 3D (stěna nad korunami, aby byla vidět i v lese) ----------
let fence, lineMats = [];
function buildFence() {
  if (fence) { scene.remove(fence); fence.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); fence = null; lineMats = []; }
  if (!boundary || boundary.length < 3 || !H) return;
  const pts = [];
  for (let i = 0; i < boundary.length; i++) {
    const [ax, ay] = boundary[i], [bx, by] = boundary[(i + 1) % boundary.length];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
    for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  pts.push(pts[0]);
  const raw = pts.map(([x, y]) => { let c = 0; for (const [dx, dy] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) c = Math.max(c, cAt(x + dx, y + dy)); return c; });
  const top = raw.map((_, i) => { let m = 0; for (let k = -4; k <= 4; k++) m = Math.max(m, raw[(i + k + raw.length) % raw.length]); return m + 5; });
  const pos = [], col = [], idx = [], line = [];
  pts.forEach(([x, y], i) => {
    const g = wy(hAt(x, y)), X = x - HALF, Z = HALF - y, t = g + top[i];
    pos.push(X, g, Z, X, t, Z); col.push(1, .42, .1, .35, 1, .42, .1, .04);
    line.push(X, t, Z);
    if (i) { const a = 2 * (i - 1); idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); wg.setIndex(idx);
  fence = new THREE.Group();
  const wall = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  wall.renderOrder = 2; wall.raycast = () => { }; fence.add(wall);
  for (const [w, c] of [[6.5, 0x4a2205], [3.5, 0xff7a26]]) {   // obrys + oranžová čára, šířka v px
    const lg = new LineGeometry(); lg.setPositions(line);
    const lm = new LineMaterial({ color: c, linewidth: w }); if (w > 4) lm.depthWrite = false;
    const l = new Line2(lg, lm); l.computeLineDistances(); l.raycast = () => { }; l.renderOrder = w > 4 ? 3 : 4;
    lineMats.push(lm); fence.add(l);
  }
  fence.visible = L.honitba;
  scene.add(fence);
}

// ---------- modely zařízení ----------
const MAT = {
  wood: new THREE.MeshLambertMaterial({ color: 0x8b6b47 }), dark: new THREE.MeshLambertMaterial({ color: 0x5a4330 }),
  roof: new THREE.MeshLambertMaterial({ color: 0x3e3b35 }), glass: new THREE.MeshLambertMaterial({ color: 0x1d2226 }),
  camo: new THREE.MeshLambertMaterial({ color: 0x4d5b38 }), white: new THREE.MeshLambertMaterial({ color: 0xf2f2ee }),
  water: new THREE.MeshLambertMaterial({ color: 0x3f86c4 }), mud: new THREE.MeshLambertMaterial({ color: 0x5e4c37 }),
  bait: new THREE.MeshLambertMaterial({ color: 0x7a3a2b }), hay: new THREE.MeshLambertMaterial({ color: 0xc8b26a }),
  green: new THREE.MeshLambertMaterial({ color: 0x2f5e52 }), greenDark: new THREE.MeshLambertMaterial({ color: 0x24443b }),
};
function bx(w, h, d, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; }
function ladder(g, h, z0, z1) {
  const L = Math.hypot(h, z0 - z1), ang = Math.atan2(z0 - z1, h);
  const lg = new THREE.Group();
  lg.add(bx(0.07, L, 0.07, MAT.wood, -0.25, L / 2, 0), bx(0.07, L, 0.07, MAT.wood, 0.25, L / 2, 0));
  for (let t = 0.35; t < L; t += 0.35) lg.add(bx(0.5, 0.04, 0.05, MAT.wood, 0, t, 0));
  lg.position.set(0, 0, z0); lg.rotation.x = -ang; g.add(lg);
}
function legs(g, h, w, d) { for (const [x, z] of [[-w, -d], [w, -d], [-w, d], [w, d]]) g.add(bx(0.13, h, 0.13, MAT.wood, x, h / 2, z)); }
function makeModel(d) {
  const g = new THREE.Group(), h = Math.max(0, +d.vyska || 0) || TYPES[d.typ]?.h || 0;
  let top = 2;
  switch (d.typ) {
    case 'kazatelna': {
      // podle fotek z honitby: tmavě zelená „krabice“ s okénky na tenkých, mírně rozkročených nohách
      const H2 = h || 4, wb = 0.95, wt = 0.65;
      const beam = (x0, y0, z0, x1, y1, z1, t = 0.1) => { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), m = bx(t, a.distanceTo(b), t, MAT.wood);
        m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(m); };
      const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sz] of C) beam(sx * wb, 0, sz * wb, sx * wt, H2, sz * wt, 0.11);
      for (let i = 0; i < 4; i++) { const [ax, az] = C[i], [cx2, cz] = C[(i + 1) % 4];
        beam(ax * wb, 0.1, az * wb, cx2 * (wt + 0.05), H2 * 0.9, cz * (wt + 0.05), 0.055); }
      g.add(bx(1.55, 0.08, 1.55, MAT.dark, 0, H2, 0));
      g.add(bx(1.45, 1.75, 1.45, MAT.green, 0, H2 + 0.92, 0));
      for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const w = bx(0.5, 0.22, 0.02, MAT.glass, 0, H2 + 1.38, 0.735); const gw = new THREE.Group(); gw.add(w); gw.rotation.y = r; g.add(gw); }
      const roof = bx(1.62, 0.07, 1.68, MAT.greenDark, 0, H2 + 1.84, 0.04); roof.rotation.x = -0.06; g.add(roof);
      ladder(g, H2, 1.7, 0.78); top = H2 + 2.2; break;
    }
    case 'posed': {
      const H2 = h || 3; legs(g, H2, 0.6, 0.5);
      g.add(bx(1.4, 0.08, 1.2, MAT.dark, 0, H2, 0));
      g.add(bx(1.2, 0.07, 0.35, MAT.wood, 0, H2 + 0.45, 0.3));
      g.add(bx(1.4, 0.07, 0.07, MAT.wood, 0, H2 + 0.9, -0.6));
      g.add(bx(0.07, 0.9, 0.07, MAT.wood, -0.7, H2 + 0.45, -0.6), bx(0.07, 0.9, 0.07, MAT.wood, 0.7, H2 + 0.45, -0.6));
      g.add(bx(1.2, 0.5, 0.06, MAT.wood, 0, H2 + 0.8, 0.5));
      ladder(g, H2, 1.8, 0.6); top = H2 + 1.3; break;
    }
    case 'zebrik': {
      const H2 = h || 3; ladder(g, H2 + 0.3, 1.3, 0.05);
      g.add(bx(0.7, 0.06, 0.5, MAT.dark, 0, H2, -0.15));
      g.add(bx(0.7, 0.06, 0.06, MAT.wood, 0, H2 + 0.75, -0.45));
      g.add(bx(0.45, 14, 0.45, MAT.dark, 0, 7, -0.75)); // kmen stromu, o který je opřený
      top = H2 + 1.2; break;
    }
    case 'fotopast': {
      g.add(bx(0.12, 1.3, 0.12, MAT.wood, 0, 0.65, 0.12));
      g.add(bx(0.18, 0.26, 0.12, MAT.camo, 0, 1.0, 0));
      g.add(bx(0.07, 0.07, 0.02, MAT.glass, 0, 1.05, -0.07));
      top = 1.6; break;
    }
    case 'krmelec': {
      legs(g, 2.2, 1.3, 0.7);
      g.add(bx(2.4, 0.9, 1.0, MAT.hay, 0, 1.3, 0));
      for (let x = -1.2; x <= 1.21; x += 0.3) g.add(bx(0.05, 1.0, 1.05, MAT.wood, x, 1.3, 0));
      const r1 = bx(3.2, 0.08, 1.5, MAT.roof, 0, 2.55, -0.5); r1.rotation.x = 0.6;
      const r2 = bx(3.2, 0.08, 1.5, MAT.roof, 0, 2.55, 0.5); r2.rotation.x = -0.6;
      g.add(r1, r2); g.add(bx(2.4, 0.15, 1.4, MAT.wood, 0, 0.35, 0)); top = 3.3; break;
    }
    case 'zasypnik': {
      g.add(bx(0.15, 1.2, 0.15, MAT.wood, 0, 0.6, 0));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 10), MAT.camo)); g.children.at(-1).position.y = 1.6;
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 4), MAT.roof); r.position.y = 2.15; r.rotation.y = Math.PI / 4; g.add(r);
      top = 2.6; break;
    }
    case 'slaniste': {
      g.add(bx(0.16, 1.4, 0.16, MAT.wood, 0, 0.7, 0));
      g.add(bx(0.28, 0.22, 0.28, MAT.white, 0, 1.5, 0)); top = 2; break;
    }
    case 'vnadiste': {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.08, 16), MAT.bait); c.position.y = 0.05; g.add(c);
      g.add(bx(0.12, 1, 0.12, MAT.wood, 1.2, 0.5, 0)); top = 1.5; break;
    }
    case 'napajedlo': case 'kaliste': {
      const R = d.typ === 'napajedlo' ? 2.2 : 3;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.9, 0.1, 20), d.typ === 'napajedlo' ? MAT.water : MAT.mud); c.position.y = 0.05; g.add(c);
      top = 1.2; break;
    }
    case 'oplocenka': {
      const R = 9, n = 18;
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2;
        g.add(bx(0.12, 1.8, 0.12, MAT.wood, Math.cos(a) * R, 0.9, Math.sin(a) * R));
        const len = 2 * R * Math.sin(Math.PI / n);
        for (const yy of [0.6, 1.5]) { const s = bx(len, 0.04, 0.04, MAT.dark, Math.cos((a + a2) / 2) * R, yy, Math.sin((a + a2) / 2) * R); s.rotation.y = -(a + a2) / 2 + Math.PI / 2; g.add(s); }
      }
      top = 2.5; break;
    }
    default: {
      g.add(bx(0.12, 2, 0.12, MAT.wood, 0, 1, 0));
      g.add(bx(0.6, 0.4, 0.05, MAT.white, 0, 1.8, -0.06)); top = 2.4;
    }
  }
  // zvětšení pro viditelnost z dálky – model mírně přerostlý
  g.userData.top = top;
  return g;
}

// ---------- zařízení: data a vykreslení ----------
const devices = new Map();   // id -> {id, ...data, loc:{x,y}, obj, pin}
let selected = null;
const devGroup = new THREE.Group(); scene.add(devGroup);
let treeQueue = [];
const pinsEl = document.createElement('div'); $('#labels').appendChild(pinsEl);
function devLoc(d) {
  if (typeof d.sx === 'number' && typeof d.sy === 'number') return { x: d.sx - META.x0, y: d.sy - META.y0 };
  if (typeof d.lat === 'number') return fromWGS(d.lat, d.lon);
  return { x: HALF, y: HALF };
}
function upsertDevice(id, data) {
  const old = devices.get(id);
  const oldLoc = old?.loc, oldTyp = old?.typ;
  if (old) { devGroup.remove(old.obj); old.obj.traverse(o => o.geometry?.dispose()); }
  const d = { ...data, id }; d.loc = devLoc(d);
  d.obj = makeModel(d);
  placeDevice(d);
  d.obj.traverse(o => { o.userData.devId = id; });
  devGroup.add(d.obj);
  d.pin = old?.pin || mkPin(id);
  d.pin.querySelector('b').style.background = TYPES[d.typ]?.c || '#777';
  d.pin.querySelector('b').textContent = TYPES[d.typ]?.ab || '?';
  d.pin.querySelector('span').textContent = d.nazev || TYPES[d.typ]?.n || 'Zařízení';
  devices.set(id, d);
  if (!oldLoc || oldLoc.x !== d.loc.x || oldLoc.y !== d.loc.y || oldTyp !== d.typ) treeQueue.push(d.loc, ...(oldLoc ? [oldLoc] : []));
}
function placeDevice(d) {
  const l = d.loc;
  d.obj.position.copy(toW(l.x, l.y, -0.1));
  d.obj.rotation.y = TYPES[d.typ]?.dir && d.smer !== '' && d.smer != null ? -(+d.smer) * Math.PI / 180 : 0;
}
function removeDevice(id) {
  const d = devices.get(id); if (!d) return;
  devGroup.remove(d.obj); d.pin.remove(); devices.delete(id); treeQueue.push(d.loc);
  if (selected === id) closeDetail();
}
function mkPin(id) {
  const b = document.createElement('button'); b.className = 'pin'; b.type = 'button';
  b.innerHTML = '<b></b><span></span>';
  b.addEventListener('click', e => { e.stopPropagation(); select(id, true); });
  pinsEl.appendChild(b); return b;
}

// ---------- popisky ----------
let nameEls = [];
function buildNames() {
  const box = $('#labels');
  nameEls.forEach(n => n.el.remove()); nameEls = [];
  for (const n of VEC.nazvy || []) {
    const el = document.createElement('div'); el.className = 'nm ' + n.k; el.textContent = n.n;
    box.insertBefore(el, pinsEl);
    nameEls.push({ el, x: n.c[0], y: n.c[1], k: n.k, w: 0 });
  }
  for (const n of VEC.ku_nazvy || []) {
    const el = document.createElement('div'); el.className = 'nm ku'; el.textContent = 'k. ú. ' + n.n;
    box.insertBefore(el, pinsEl);
    nameEls.push({ el, x: n.c[0], y: n.c[1], k: 'ku', w: 0 });
  }
}
const vtmp = new THREE.Vector3();
function project(v, W, Hh) {
  vtmp.copy(v).project(camera);
  if (vtmp.z > 1 || vtmp.z < -1) return null;
  return [(vtmp.x + 1) / 2 * W, (1 - vtmp.y) / 2 * Hh];
}
function updateLabels() {
  const W = canvas.clientWidth, Hh = canvas.clientHeight, taken = [];
  const free = (x, y, w, h) => { for (const r of taken) if (x < r[2] && x + w > r[0] && y < r[3] && y + h > r[1]) return false; taken.push([x, y, x + w, y + h]); return true; };
  const camD = camera.position.distanceTo(controls.target);
  // zařízení mají přednost
  const showPins = L.zarizeni && !fp.on;
  for (const d of devices.values()) {
    const top = d.obj.userData.top || 2;
    const s = showPins && project(d.obj.position.clone().add(new THREE.Vector3(0, top + 1, 0)), W, Hh);
    if (!s || s[0] < -40 || s[0] > W + 40 || s[1] < -20 || s[1] > Hh + 20) { d.pin.style.display = 'none'; continue; }
    d.pin.style.display = '';
    const dist = camera.position.distanceTo(d.obj.position);
    const compact = dist > 2600 && d.id !== selected;
    d.pin.classList.toggle('compact', compact);
    d.pin.classList.toggle('sel', d.id === selected);
    d.pin.style.transform = `translate(${s[0] - 14}px,${s[1] - 14}px)`;
    if (!d._w || d._c !== compact) { d._w = d.pin.offsetWidth; d._c = compact; }
    free(s[0] - 14, s[1] - 14, d._w, 28);
  }
  for (const b of barriers.values()) {
    const s = L.zarizeni && !fp.on && project(b.obj.position.clone().add(new THREE.Vector3(0, 3, 0)), W, Hh);
    const dist = camera.position.distanceTo(b.obj.position);
    if (!s || dist > 4500 || s[0] < -40 || s[0] > W + 40 || s[1] < -20 || s[1] > Hh + 20) { b.pin.style.display = 'none'; continue; }
    b.pin.style.display = ''; b.pin.classList.toggle('compact', dist > 1800);
    b.pin.style.transform = `translate(${s[0] - 14}px,${s[1] - 14}px)`;
  }
  const maxD = { obec: 14000, voda: 3200, teren: 5000, misto: 3000, cesta: 2500, sakral: 2200, chu: 0, ku: 9000 };
  for (const n of nameEls) {
    const on = L.nazvy && !fp.on && !drv.on && (n.k !== 'ku' || L.ku);
    let s = null;
    if (on) {
      const p = toW(n.x, n.y, 8);
      const dist = camera.position.distanceTo(p);
      if (dist < (maxD[n.k] ?? 3000) * (camD > 6000 ? 1 : 1)) s = project(p, W, Hh);
    }
    if (!s) { n.el.style.display = 'none'; continue; }
    if (!n.w) { n.el.style.display = ''; n.w = n.el.offsetWidth; n.h = n.el.offsetHeight; }
    if (!free(s[0] - n.w / 2, s[1] - n.h / 2, n.w, n.h)) { n.el.style.display = 'none'; continue; }
    n.el.style.display = '';
    n.el.style.transform = `translate(${s[0]}px,${s[1]}px) translate(-50%,-50%)`;
  }
}

// ---------- výběr bodu v terénu (paprsek proti výškové mřížce) ----------
const ray = new THREE.Raycaster();
function pickGround(cx, cy) {
  const r = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction, p = new THREE.Vector3();
  let prev = 0, step = 2;
  for (let t = 0; t < 30000; t += step) {
    p.copy(d).multiplyScalar(t).add(o);
    const l = fromW(p);
    if (!inside(l.x, l.y)) { if (t > 0 && (Math.abs(p.x) > HALF + 20000)) break; prev = t; step = Math.max(2, t * 0.004); continue; }
    if (p.y <= wy(hAt(l.x, l.y))) {
      let a = prev, b = t;
      for (let k = 0; k < 18; k++) { const m = (a + b) / 2; p.copy(d).multiplyScalar(m).add(o); const ll = fromW(p); if (p.y <= wy(hAt(ll.x, ll.y))) b = m; else a = m; }
      p.copy(d).multiplyScalar(b).add(o);
      return fromW(p);
    }
    prev = t; step = Math.max(1, t * 0.004);
  }
  return null;
}
function pickDevice(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects(devGroup.children, true)[0];
  return hit?.object.userData.devId || null;
}

// ---------- kamera ----------
let anim = null;
function viewPos(tx, ty, dist, polar, az) {
  const target = toW(tx, ty);
  const cur = camera.position.clone().sub(controls.target);
  const azim = az ?? Math.atan2(cur.x, cur.z);
  const ph = is2D ? 0.0001 : polar;
  return { target, pos: new THREE.Vector3(Math.sin(ph) * Math.sin(azim), Math.cos(ph), Math.sin(ph) * Math.cos(azim)).multiplyScalar(dist).add(target) };
}
function flyTo(tx, ty, dist = 900, polar = 0.95, az = null) {
  const { target, pos } = viewPos(tx, ty, dist, polar, az);
  anim = { t0: performance.now(), dur: matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 900, p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos, t1v: target };
}
function stepAnim(now) {
  if (!anim) return;
  let k = Math.min(1, (now - anim.t0) / anim.dur); const e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
  camera.position.lerpVectors(anim.p0, anim.p1, e); controls.target.lerpVectors(anim.t0v, anim.t1v, e);
  dirty = true; if (k >= 1) anim = null;
}
const HOME = () => { const k = SIZE / 5200; return camera.aspect < 0.8 ? [HALF + 100, HALF + 150, 9400 * k, 0.5, 0.2] : [HALF + 100, HALF + 250, 7600 * k, 0.82, 0.25]; };
function homeView() { flyTo(...HOME()); }
let is2D = false;
function set2D(v) {
  is2D = v; $('#dim').textContent = v ? '3D' : '2D';
  controls.maxPolarAngle = v ? 0.0001 : 1.45; controls.minPolarAngle = 0;
  const l = fromW(controls.target); flyTo(l.x, l.y, camera.position.distanceTo(controls.target), v ? 0.0001 : 0.95);
}
function keepAboveGround() {
  const l = fromW(camera.position);
  if (inside(l.x, l.y)) { const g = wy(hAt(l.x, l.y)) + 15; if (camera.position.y < g) { camera.position.y = g; } }
  // cíl kamery drží výšku terénu
  const t = fromW(controls.target);
  if (inside(t.x, t.y)) {
    const gy = wy(hAt(t.x, t.y)), dy = gy - controls.target.y;
    if (Math.abs(dy) > 0.5 && !anim) { controls.target.y += dy * 0.15; camera.position.y += dy * 0.15; }
  } else {
    controls.target.x = Math.max(-HALF, Math.min(HALF, controls.target.x)); controls.target.z = Math.max(-HALF, Math.min(HALF, controls.target.z));
  }
}

// ---------- pohled z místa ----------
const fp = { on: false, yaw: 0, pitch: -0.05, fov: 60, saved: null };
function enterFP(d) {
  fp.saved = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov };
  fp.on = true; controls.enabled = false; fp.dev = d; d.obj.visible = false;
  const l = d.loc, eye = (TYPES[d.typ]?.dir ? (+d.vyska || TYPES[d.typ].h) + 1.5 : 1.7);
  camera.position.copy(toW(l.x, l.y, eye));
  fp.yaw = d.smer !== '' && d.smer != null ? (+d.smer) * Math.PI / 180 : 0; fp.pitch = -0.04; fp.fov = 60;
  camera.near = 0.3; camera.updateProjectionMatrix();
  $('#fpbar').classList.add('on'); $('#hud').style.display = 'none'; document.body.classList.add('fpon');
  detailOn(false);
  applyFP();
}
function applyFP() {
  camera.rotation.order = 'YXZ'; camera.rotation.set(fp.pitch, -fp.yaw, 0);
  camera.fov = fp.fov; camera.updateProjectionMatrix(); dirty = true;
}
function exitFP() {
  if (!fp.on) return;
  fp.on = false; controls.enabled = true; if (fp.dev) fp.dev.obj.visible = !filt.size || filt.has(fp.dev.typ);
  camera.position.copy(fp.saved.pos); controls.target.copy(fp.saved.tgt); camera.fov = fp.saved.fov; camera.near = 2; camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  $('#fpbar').classList.remove('on'); $('#hud').style.display = ''; document.body.classList.remove('fpon');
  if (selected) detailOn(true);
  dirty = true;
}
$('#fpX').onclick = exitFP;
$('#fpL').onclick = () => { fp.yaw -= Math.PI / 8; applyFP(); };
$('#fpR').onclick = () => { fp.yaw += Math.PI / 8; applyFP(); };
$('#fpZ').onclick = () => { fp.fov = fp.fov > 30 ? 12 : 60; $('#fpZ').textContent = fp.fov < 30 ? 'Bez dalekohledu' : 'Dalekohled'; applyFP(); };

// ---------- síť cest a trasy (autem / pěšky) ----------
// třídy úseků z tools/network.py; car = nejvyšší rychlost autem (km/h), w = polovina šířky cesty (m)
const RCLS = [
  { n: 'silnice', car: 70, w: 3.2 }, { n: 'ulice', car: 40, w: 2.8 },
  { n: 'zpevněná lesní cesta', car: 40, w: 2.4 }, { n: 'nezpevněná cesta', car: 25, w: 1.8 },
  { n: 'průsek', car: 0, w: 1.2 },
];
const OFFROAD_CAR = 18, WALK_OFF = 3.2;   // km/h mimo cesty
let NET = null;
function buildNet() {
  const s = VEC.sit; if (!s || !H) return;
  const adj = Array.from({ length: s.n.length }, () => []);
  const E = s.e.map(([a, b, k, , flat]) => {
    const pts = []; for (let j = 0; j < flat.length; j += 2) pts.push([flat[j], flat[j + 1]]);
    const cum = [0]; for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
    // čas pěšky tam a zpět podle sklonu (Toblerova funkce), stoupání
    let wf = 0, wb = 0, up = 0, dn = 0;
    for (let j = 1; j < pts.length; j++) {
      const [x0, y0] = pts[j - 1], [x1, y1] = pts[j], L = cum[j] - cum[j - 1], n = Math.max(1, Math.ceil(L / 12));
      let hp = hAt(x0, y0);
      for (let q = 1; q <= n; q++) {
        const h = hAt(x0 + (x1 - x0) * q / n, y0 + (y1 - y0) * q / n), d = L / n, sl = (h - hp) / Math.max(d, 0.1);
        wf += d / (6 / 3.6 * Math.exp(-3.5 * Math.abs(sl + 0.05))); wb += d / (6 / 3.6 * Math.exp(-3.5 * Math.abs(-sl + 0.05)));
        if (h > hp) up += h - hp; else dn += hp - h; hp = h;
      }
    }
    return { a, b, k, pts, cum, len: cum[cum.length - 1], wf, wb, up, dn };
  });
  E.forEach((e, i) => { if (e.a !== e.b) { adj[e.a].push(i); adj[e.b].push(i); } });
  const GS = 25, grid = new Map();
  E.forEach((e, i) => {
    for (let j = 1; j < e.pts.length; j++) {
      const [x0, y0] = e.pts[j - 1], [x1, y1] = e.pts[j], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8));
      const seen = new Set();
      for (let q = 0; q <= n; q++) {
        const x = x0 + (x1 - x0) * q / n, y = y0 + (y1 - y0) * q / n;
        for (const [ox, oy] of [[0, 0], [4, 4], [-4, -4], [4, -4], [-4, 4]]) {
          const key = (Math.floor((x + ox) / GS) + 50) * 100000 + Math.floor((y + oy) / GS) + 50;
          if (seen.has(key)) continue; seen.add(key);
          let c = grid.get(key); if (!c) grid.set(key, c = []); c.push(i * 4096 + j);
        }
      }
    }
  });
  NET = { nodes: s.n, E, adj, grid, GS, blocked: new Set() };
  updateBlocked();
}
// nejbližší místo na cestě; ok(e, i) = filtr úseků
function nearestRoad(x, y, R = 30, ok = null) {
  if (!NET) return null;
  const { grid, GS, E } = NET, r = R <= 4 ? 0 : Math.ceil(R / GS), cx = Math.floor(x / GS), cy = Math.floor(y / GS);
  let best = null;
  const test = (i, j) => {
    const e = E[i]; if (ok && !ok(e, i)) return;
    const [x0, y0] = e.pts[j - 1], [x1, y1] = e.pts[j], dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)), px = x0 + dx * t, py = y0 + dy * t, d = Math.hypot(x - px, y - py);
    if (d <= R && (!best || d < best.d)) best = { e: i, j, d, x: px, y: py, s: e.cum[j - 1] + Math.sqrt(L2) * t, k: e.k };
  };
  if (R === Infinity) { E.forEach((e, i) => { for (let j = 1; j < e.pts.length; j++) test(i, j); }); return best; }
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    const c = grid.get((cx + a + 50) * 100000 + cy + b + 50); if (!c) continue;
    for (const tag of c) test(Math.floor(tag / 4096), tag % 4096);
  }
  return best;
}
let QUIET = null;   // úseky, kam autem při tichém příchodu nejezdit (blízko cíle)
const carOk = (e, i) => RCLS[e.k].car > 0 && !NET.blocked.has(i) && !QUIET?.has(i);
function edgeCost(e, i, fwd, mode) {
  if (mode === 'car') return carOk(e, i) ? e.len / (RCLS[e.k].car * 0.72 / 3.6) : Infinity;
  return (fwd ? e.wf : e.wb) * (PEN?.get(i) ?? 1);
}
function pointOn(e, s) {
  const P = e.pts, cum = e.cum; let j = 1;
  while (j < P.length - 1 && cum[j] < s) j++;
  const t = Math.max(0, Math.min(1, (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1)));
  return [P[j - 1][0] + (P[j][0] - P[j - 1][0]) * t, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * t];
}
function slice(e, s0, s1) {
  const a = Math.min(s0, s1), b = Math.max(s0, s1), out = [pointOn(e, a)];
  for (let j = 0; j < e.pts.length; j++) if (e.cum[j] > a + 0.05 && e.cum[j] < b - 0.05) out.push(e.pts[j]);
  out.push(pointOn(e, b));
  return s1 < s0 ? out.reverse() : out;
}
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() {
    const K = this.k, V = this.v, rk = K[0], rv = V[0], lk = K.pop(), lv = V.pop(), n = K.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= lk) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = lk; V[i] = lv; }
    return [rk, rv];
  }
}
// Dijkstra; virtuální uzly (body na úseku) mají id >= počet uzlů a hrany v `extra`
// rev: hledá cesty DO zdroje (krok v prev popisuje pohyb směrem ke zdroji)
function dijkstra(srcs, mode, extra, rev = false) {
  const N = NET.nodes.length + 4, dist = new Float64Array(N).fill(Infinity), prev = new Array(N).fill(null), hp = new Heap();
  for (const [n, c] of srcs) { if (c < dist[n]) { dist[n] = c; hp.push(c, n); } }
  while (hp.size) {
    const [d, u] = hp.pop(); if (d > dist[u]) continue;
    const relax = (v, c, step) => { const nd = d + c; if (nd < dist[v]) { dist[v] = nd; prev[v] = { u, step }; hp.push(nd, v); } };
    if (u < NET.nodes.length) for (const i of NET.adj[u]) {
      const e = NET.E[i], fwd = e.a === u, v = fwd ? e.b : e.a;
      const c = edgeCost(e, i, rev ? !fwd : fwd, mode); if (c === Infinity) continue;
      relax(v, c, rev ? { e: i, s0: fwd ? e.len : 0, s1: fwd ? 0 : e.len } : { e: i, s0: fwd ? 0 : e.len, s1: fwd ? e.len : 0 });
    }
    for (const x of extra.get(u) || []) if (x.c < Infinity) relax(x.to, x.c, x);
  }
  return { dist, prev };
}
const pushX = (m, k, v) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(v); };
// virtuální uzel `id` na místě snap; out = hrany z něj, in = hrany do něj (pro dopředné i zpětné hledání)
function linkVirtual(fw, bw, id, sn, mode) {
  const e = NET.E[sn.e], i = sn.e, s = sn.s, cf = edgeCost(e, i, true, mode), cb = edgeCost(e, i, false, mode), L = e.len || 1;
  // z virtuálního uzlu ven
  pushX(fw, id, { to: e.a, c: cb * s / L, e: i, s0: s, s1: 0 }); pushX(fw, id, { to: e.b, c: cf * (L - s) / L, e: i, s0: s, s1: L });
  pushX(fw, e.a, { to: id, c: cf * s / L, e: i, s0: 0, s1: s }); pushX(fw, e.b, { to: id, c: cb * (L - s) / L, e: i, s0: L, s1: s });
  // zpětné hledání: krok popisuje skutečný pohyb
  pushX(bw, id, { to: e.a, c: cf * s / L, e: i, s0: 0, s1: s }); pushX(bw, id, { to: e.b, c: cb * (L - s) / L, e: i, s0: L, s1: s });
  pushX(bw, e.a, { to: id, c: cb * s / L, e: i, s0: s, s1: 0 }); pushX(bw, e.b, { to: id, c: cf * (L - s) / L, e: i, s0: s, s1: L });
}
function linkSame(fw, bw, a, sa, b, sb, mode) {   // oba body na stejném úseku
  if (sa.e !== sb.e) return;
  const e = NET.E[sa.e], fwd = sb.s >= sa.s, c = edgeCost(e, sa.e, fwd, mode) * Math.abs(sb.s - sa.s) / (e.len || 1);
  pushX(fw, a, { to: b, c, e: sa.e, s0: sa.s, s1: sb.s }); pushX(bw, b, { to: a, c, e: sa.e, s0: sa.s, s1: sb.s });
}
function stepsFwd(prev, t) { const st = []; while (prev[t]) { st.unshift(prev[t].step); t = prev[t].u; } return st; }
function stepsRev(prev, n) { const st = []; while (prev[n]) { st.push(prev[n].step); n = prev[n].u; } return st; }
function stepsToPts(steps) {
  const out = [];
  for (const s of steps) {
    const e = NET.E[s.e], p = slice(e, s.s0, s.s1);
    for (const q of p) { const l = out[out.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 0.05) out.push([q[0], q[1], e.k]); }
  }
  return out;
}
const sumSteps = (steps, mode) => steps.reduce((a, s) => { const e = NET.E[s.e], f = Math.abs(s.s1 - s.s0) / (e.len || 1); return a + edgeCost(e, s.e, s.s1 >= s.s0, mode) * f; }, 0);

// hlavní plánovač: from = {x,y} nebo 'silnice'; to = {x,y}; opt.pen = ohled na vítr, opt.off = pěšky i mimo cesty
function planRoute(from, to, mode, opt = {}) {
  if (!NET) return { err: 'Síť cest se ještě načítá.' };
  PEN = opt.pen ? edgePen(opt.pen, to) : null;
  QUIET = null;
  if (opt.quiet) { QUIET = new Set(); NET.E.forEach((e, i) => { for (const p of e.pts) if (Math.hypot(p[0] - to.x, p[1] - to.y) < QUIET_R) { QUIET.add(i); break; } }); }
  try { return planInner(from, to, mode, opt.off ? offroadGrid(to, opt.pen) : null); } finally { PEN = null; QUIET = null; }
}
function stepsRevEnd(prev, n) { const st = []; while (prev[n]) { st.push(prev[n].step); n = prev[n].u; } return { st, end: n }; }
function planInner(from, to, mode, grid) {
  const N = NET.nodes.length, S = N, T = N + 1;
  const tSnapW = nearestRoad(to.x, to.y, 400) || nearestRoad(to.x, to.y, Infinity);
  if (!tSnapW) return { err: 'V okolí cíle není žádná cesta.' };
  const offT = tSnapW.d, legs = [], fromRoad = from === 'silnice';
  const publicSrc = () => { const src = new Map(); NET.E.forEach((e, i) => { if (e.k <= 1 && !NET.blocked.has(i)) { src.set(e.a, 0); src.set(e.b, 0); } }); return [...src]; };
  const walkOff = (x, y, d) => grid ? grid.at(x, y) : d / (WALK_OFF / 3.6);   // čas od místa na cestě k cíli mimo síť
  // pěšky od cíle (zpětně): zdrojem je cíl a s mřížkou i všechny uzly v jejím dosahu
  const fwW = new Map(), bwW = new Map();
  linkVirtual(fwW, bwW, T, tSnapW, 'walk');
  const wsrc = [[T, walkOff(tSnapW.x, tSnapW.y, offT)]];
  if (grid) NET.nodes.forEach(([x, y], n) => { if (Math.abs(x - to.x) < grid.R - 15 && Math.abs(y - to.y) < grid.R - 15) { const c = grid.at(x, y); if (c < Infinity) wsrc.push([n, c]); } });
  const nodePt = n => [NET.nodes[n][0], NET.nodes[n][1], -1];
  // dokončení pěší cesty z uzlu, kde končí cesta po síti
  const tail = end => end === T ? (grid ? grid.path(tSnapW.x, tSnapW.y) : offT > 3 ? [[to.x, to.y, -1]] : []) : grid.path(NET.nodes[end][0], NET.nodes[end][1]);
  const walkFrom = (prev, n, startPt) => {
    const { st, end } = stepsRevEnd(prev, n);
    let pts = stepsToPts(st);
    if (!pts.length && startPt) pts = [startPt];
    return pts.concat(tail(end));
  };
  if (mode === 'walk') {
    let pts, best;
    if (fromRoad) {
      const toT = dijkstra(wsrc, 'walk', bwW, true);
      let bn = -1, bd = Infinity; for (const [n] of publicSrc()) if (toT.dist[n] < bd) { bd = toT.dist[n]; bn = n; }
      if (bn < 0) return { err: 'Nenašel jsem cestu od silnice.' };
      pts = walkFrom(toT.prev, bn, nodePt(bn)); best = bd;
    } else {
      const sn = nearestRoad(from.x, from.y, 400) || nearestRoad(from.x, from.y, Infinity);
      linkVirtual(fwW, bwW, S, sn, 'walk'); linkSame(fwW, bwW, S, sn, T, tSnapW, 'walk');
      const r = dijkstra(wsrc, 'walk', bwW, true);
      const viaNet = r.dist[S] + sn.d / (WALK_OFF / 3.6), direct = grid ? grid.at(from.x, from.y) : Infinity;
      if (Math.min(viaNet, direct) === Infinity) return { err: 'Pěšky se k cíli nedostaneš.' };
      if (direct <= viaNet) { pts = grid.path(from.x, from.y); best = direct; }
      else { pts = walkFrom(r.prev, S, [sn.x, sn.y, sn.k]); if (sn.d > 3) pts.unshift([from.x, from.y, -1]); best = viaNet; }
    }
    legs.push({ mode: 'walk', pts });
    return finishRoute(legs, best);
  }
  // autem: dojet tam, odkud je to k cíli pěšky nejrychleji, a dojít
  const toT = dijkstra(wsrc, 'walk', bwW, true);
  const fwC = new Map(), bwC = new Map();
  let srcs, sSnap = null;
  if (fromRoad) srcs = publicSrc();
  else {
    sSnap = nearestRoad(from.x, from.y, 400, carOk) || nearestRoad(from.x, from.y, Infinity, carOk);
    if (!sSnap) return { err: 'Autem tu není kudy jet.' };
    linkVirtual(fwC, bwC, S, sSnap, 'car'); srcs = [[S, 0]];
  }
  const tSnapC = nearestRoad(to.x, to.y, 400, carOk);
  if (tSnapC) { linkVirtual(fwC, bwC, T, tSnapC, 'car'); if (sSnap) linkSame(fwC, bwC, S, sSnap, T, tSnapC, 'car'); }
  const car = dijkstra(srcs, 'car', fwC);
  const PARK = 45;   // s – zaparkovat a vystoupit
  let bn = -1, bt = Infinity;
  for (let n = 0; n < N; n++) { const t = car.dist[n] + toT.dist[n] + PARK; if (t < bt && !(QUIET && Math.hypot(NET.nodes[n][0] - to.x, NET.nodes[n][1] - to.y) < QUIET_R)) { bt = t; bn = n; } }
  let directT = Infinity;
  if (tSnapC && !QUIET) directT = car.dist[T] + walkOff(tSnapC.x, tSnapC.y, tSnapC.d) + (tSnapC.d > 8 ? PARK : 0);
  let carSteps, walkPts = [], total;
  if (directT <= bt) {
    if (directT === Infinity) return { err: 'Autem se k cíli nedostaneš – zkus pěšky.' };
    carSteps = stepsFwd(car.prev, T); total = directT;
    if (grid) walkPts = grid.path(tSnapC.x, tSnapC.y);
    else if (tSnapC.d > 3) walkPts = [[tSnapC.x, tSnapC.y, -1], [to.x, to.y, -1]];
  } else {
    if (bn < 0) return { err: 'Autem se k cíli nedostaneš – zkus pěšky.' };
    carSteps = stepsFwd(car.prev, bn); total = bt;
    walkPts = walkFrom(toT.prev, bn, nodePt(bn));
  }
  const cp = stepsToPts(carSteps);
  if (cp.length > 1) legs.push({ mode: 'car', pts: cp });
  const wl = walkPts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - walkPts[i - 1][0], p[1] - walkPts[i - 1][1]) : 0, 0);
  if (walkPts.length > 1 && wl > 15) {
    if (cp.length) { const l = cp[cp.length - 1]; if (Math.hypot(walkPts[0][0] - l[0], walkPts[0][1] - l[1]) > 0.5) walkPts.unshift([l[0], l[1], -1]); }
    legs.push({ mode: 'walk', pts: walkPts });
  }
  if (!legs.length) return { err: 'Jsi přímo u cíle.' };
  return finishRoute(legs, total);
}
function finishRoute(legs, total) {
  for (const L of legs) {
    L.cum = [0]; for (let j = 1; j < L.pts.length; j++) L.cum.push(L.cum[j - 1] + Math.hypot(L.pts[j][0] - L.pts[j - 1][0], L.pts[j][1] - L.pts[j - 1][1]));
    L.len = L.cum[L.cum.length - 1];
    let t = 0, up = 0, byK = {};
    for (let j = 1; j < L.pts.length; j++) {
      const d = L.cum[j] - L.cum[j - 1], k = L.pts[j][2], h0 = hAt(L.pts[j - 1][0], L.pts[j - 1][1]), h1 = hAt(L.pts[j][0], L.pts[j][1]);
      if (h1 > h0) up += h1 - h0;
      byK[k] = (byK[k] || 0) + d;
      if (L.mode === 'car') t += d / ((k >= 0 ? RCLS[k].car : OFFROAD_CAR) * 0.72 / 3.6);
      else { const sl = (h1 - h0) / Math.max(d, 0.1); t += d / ((k >= 0 ? 6 : WALK_OFF * 1.4) / 3.6 * Math.exp(-3.5 * Math.abs(sl + 0.05))); }
    }
    Object.assign(L, { t, up, byK });
  }
  return { legs, total };
}

// ---------- zobrazení trasy ----------
let route = null;        // {target, from, mode, res, obj}
let routeObj = null, routeMats = [];
function drawRoute() {
  if (routeObj) { scene.remove(routeObj); routeObj.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); routeObj = null; routeMats = []; }
  const res = route?.res; if (!res?.legs) { compose(); dirty = true; return; }
  routeObj = new THREE.Group();
  for (const L of res.legs) {
    const line = [];
    for (let j = 1; j < L.pts.length; j++) {
      const [x0, y0] = L.pts[j - 1], [x1, y1] = L.pts[j], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4));
      for (let q = j === 1 ? 0 : 1; q <= n; q++) { const x = x0 + (x1 - x0) * q / n, y = y0 + (y1 - y0) * q / n; line.push(x - HALF, wy(hAt(x, y)) + (drv.on ? 0.5 : 1.6), HALF - y); }
    }
    if (line.length < 6) continue;
    const car = L.mode === 'car';
    // přes stromy a kopce průsvitně, jinak plně
    for (const [w, c, dt, op] of [[car ? 9 : 8, 0x10233a, true, 1], [car ? 5.5 : 4.5, car ? 0x2f8cff : 0xffd23f, true, 1], [car ? 4 : 3.5, car ? 0x2f8cff : 0xffd23f, false, 0.45]]) {
      if (drv.on && !dt) continue;   // při jízdě jen čára na cestě
      const lg = new LineGeometry(); lg.setPositions(line);
      const lm = new LineMaterial({ color: c, linewidth: w, transparent: op < 1, opacity: op, depthTest: dt, dashed: !car && c !== 0x10233a, dashSize: 5, gapSize: 3.5 });
      if (c === 0x10233a) lm.depthWrite = false;
      const l = new Line2(lg, lm); l.computeLineDistances(); l.raycast = () => { }; l.renderOrder = dt ? (c === 0x10233a ? 5 : 6) : 7;
      routeMats.push(lm); routeObj.add(l);
    }
  }
  // parkoviště a start
  const P = res.legs.find(l => l.mode === 'car');
  if (P && res.legs.length > 1) routeObj.add(makeSign('P', '#2f6fd6', P.pts[P.pts.length - 1]));
  const s0 = res.legs[0].pts[0]; routeObj.add(makeSign(res.legs[0].mode === 'car' ? '🚗' : '🚶', '#1e7d46', s0));
  scene.add(routeObj); compose(); dirty = true;
}
function makeSign(txt, col, p) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
  c.fillStyle = col; c.beginPath(); c.arc(32, 32, 28, 0, 7); c.fill(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke();
  c.fillStyle = '#fff'; c.font = 'bold 34px Barlow, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 32, 34);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false }));
  sp.scale.set(0.05, 0.05, 1); sp.position.copy(toW(p[0], p[1], 6)); sp.renderOrder = 9; sp.raycast = () => { };
  return sp;
}
const fmtKm = m => m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
const fmtMin = s => s < 90 ? '1 min' : s < 3600 ? Math.round(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.round(s % 3600 / 60) + ' min';

function openRoute(target) {
  wxOpen = false;
  route = { target, from: store.get('rFrom', 'silnice'), mode: store.get('rMode', 'car'), wind: store.get('rWind', true), off: store.get('rOff', true), res: null };
  if (route.from !== 'silnice') route.from = 'silnice';
  calcRoute();
}
function calcRoute(fly = true) {
  const from = route.from === 'silnice' ? 'silnice' : route.from.pt;
  const pen = route.wind ? makeWindPen(route.target) : null;
  route.res = planRoute(from, route.target, route.mode, { pen, off: route.off, quiet: route.wind });
  route.rep = null;
  if (route.res.legs && pen) {
    route.rep = windReport(route.res.legs, route.target, pen);
    const base = planRoute(from, route.target, route.mode, { off: route.off, quiet: true });
    if (base.legs && route.rep) { route.rep.extra = route.res.legs.reduce((a, L) => a + L.t, 0) - base.legs.reduce((a, L) => a + L.t, 0); route.rep.baseRep = windReport(base.legs, route.target, pen); }
  }
  drawRoute(); renderRoute();
  if (route.res.legs && fly) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const L of route.res.legs) for (const [x, y] of L.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (narrow()) setSheet('peek');   // ať je trasa vidět, souhrn zůstane v hlavičce
    if (!drv.on) flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.max(700, Math.hypot(x1 - x0, y1 - y0) * (isMobile ? 1.5 : 1.9)), narrow() ? 0.45 : 0.7);
  }
}
function windHtml() {
  if (!route.wind) return '';
  if (wind == null) return `<p class="wrep">Směr větru neznám – předpověď zatím není, nastav ho v Nástrojích → Vítr.</p>`;
  const r = route.rep, wtxt = `Vítr ${windSrc === 'manual' ? '(ručně) ' : ''}${fmtWind(wind, windSpd)}${windSrc === 'auto' ? (windAt ? ' · ' + dayLbl(windAt) + ' ' + hhmm(windAt) : ' · teď') : ''}.`;
  if (!r) return `<p class="wrep">${esc(wtxt)}</p>`;
  let cls = 'ok', msg;
  if (r.standBad) { cls = 'bad'; msg = 'S tímhle větrem je místo nevhodné: fouká od kazatelny přímo do prostoru, kam se díváš, takže zvěř tě navětří, ať přijdeš odkudkoli.'; }
  else if (r.bad > 60) { cls = 'warn'; msg = `Na posledních ${fmtKm(r.tot)} ti vítr asi ${fmtKm(r.bad)} nese pach k místu, kam se díváš. Lepší příchod s tímhle větrem tu není.`; }
  else msg = 'Příchod je v pořádku: pach se nese mimo prostor před kazatelnou.';
  if (r.front > 40) msg += ` Trasa jde ${fmtKm(r.front)} přes výhled před kazatelnou.`;
  if (r.extra > 50 && r.baseRep && r.baseRep.bad > r.bad + 40) msg += ` Kvůli větru je o ${fmtMin(r.extra)} delší, ale obchází úsek, kde by tě zvěř navětřila.`;
  return `<p class="wrep ${cls}">${esc(wtxt)} ${esc(msg)}</p>`;
}
function closeRoute() { route = null; drawRoute(); if (selected && devices.get(selected)) renderDetail(); else closeDetail(); }
function renderRoute() {
  if (!route) return;
  const el = $('#detail'), r = route.res, t = route.target;
  const opts = [...devices.values()].filter(d => d.id !== t.id).sort((a, b) => (a.nazev || '').localeCompare(b.nazev || '', 'cs'))
    .map(d => `<option value="d:${esc(d.id)}" ${route.from?.id === d.id ? 'selected' : ''}>${esc(d.nazev || TYPES[d.typ]?.n)}</option>`).join('');
  let body = '';
  if (r?.err) body = `<p class="note" style="color:var(--bad)">${esc(r.err)}</p>`;
  else if (r?.legs) {
    const rows = r.legs.map(L => {
      const ks = Object.entries(L.byK).filter(([, m]) => m > 40).sort((a, b) => b[1] - a[1]).map(([k, m]) => `${k < 0 ? (L.mode === 'car' ? 'terénem' : 'mimo cestu') : RCLS[k].n} ${fmtKm(m)}`).join(', ');
      return `<dt>${L.mode === 'car' ? '🚗 Autem' : '🚶 Pěšky'}</dt><dd><b>${fmtKm(L.len)}</b> · ${fmtMin(L.t)}${L.mode === 'walk' && L.up > 4 ? ` · ↗ ${Math.round(L.up)} m` : ''}<br><small class="note">${esc(ks)}</small></dd>`;
    }).join('');
    const tot = r.legs.reduce((a, L) => a + L.t, 0) + (r.legs.length > 1 ? 45 : 0);
    const park = r.legs.length > 1 && r.legs[0].mode === 'car';
    body = `<dl class="kv">${rows}<dt>Celkem</dt><dd><b>${fmtMin(tot)}</b></dd></dl>${windHtml()}
     ${park ? `<p class="note">Auto nech u modrého <b>P</b>, dál pěšky (žlutá čárkovaná).</p>` : ''}
     <div class="acts" style="margin-top:8px"><button class="btn acc" id="rPlay">▶ Projet ve 3D</button><button class="btn" id="rDrive">${r.legs[0].mode === 'car' ? 'Řídit sám' : 'Jít sám'}</button></div>`;
  }
  let sum = 'Trasa autem nebo pěšky';
  if (r?.err) sum = 'Trasu nelze najít';
  else if (r?.legs) {
    const tot = r.legs.reduce((a, L) => a + L.t, 0) + (r.legs.length > 1 ? 45 : 0), rp = route.rep;
    sum = r.legs.map(L => (L.mode === 'car' ? '🚗 ' : '🚶 ') + fmtKm(L.len)).join(' + ') + ' · ' + fmtMin(tot)
      + (route.wind && wind != null && rp ? (rp.standBad ? ' · ⛔ vítr' : rp.bad > 60 ? ' · ⚠ vítr' : ' · vítr ✓') : '');
  }
  el.innerHTML = `<header style="--hc:#24533d"><h2></h2><p></p><button class="x" aria-label="Zavřít">×</button></header>
  <div class="body">
   <div class="seg" id="rMode"><button data-m="car" aria-pressed="${route.mode === 'car'}">🚗 Autem + pěšky</button><button data-m="walk" aria-pressed="${route.mode === 'walk'}">🚶 Jen pěšky</button></div>
   <div style="margin-top:10px">${body}</div>
   <label class="f">Odkud<select id="rFrom"><option value="silnice" ${route.from === 'silnice' ? 'selected' : ''}>Od nejbližší silnice (nejrychleji)</option><option value="mapa" ${route.from?.kind === 'mapa' ? 'selected' : ''}>${route.from?.kind === 'mapa' ? 'Z vybraného místa na mapě' : 'Vybrat místo na mapě…'}</option>${opts ? `<optgroup label="Od zařízení">${opts}</optgroup>` : ''}</select></label>
   <div class="row" style="margin-top:8px;gap:14px"><label class="chk"><input type="checkbox" id="rWind" ${route.wind ? 'checked' : ''}> Tichý příchod po větru</label><label class="chk"><input type="checkbox" id="rOff" ${route.off ? 'checked' : ''}> Pěšky i mimo cesty</label></div>
   ${route.wind ? `<label class="f">Kdy půjdeš? (vítr)<select id="rTime" ${windFc ? '' : 'disabled'}>${windTimeOpts()}</select></label>` : ''}
   <p class="note" style="margin-top:10px">${route.wind ? 'Tichý příchod: auto zůstane aspoň 200 m od místa a pěší trasa se vyhne místům, odkud by vítr nesl pach do prostoru před kazatelnou, i průchodu jejím výhledem. ' : ''}Časy jsou orientační. Autem jen po silnicích a lesních cestách, průseky pěšky. Závory a rozbité úseky zakresli v Nástrojích → Jízda a chůze, trasy se jim pak vyhnou.</p>
  </div>`;
  el.querySelector('h2').textContent = 'Cesta k: ' + (t.name || 'cíl'); el.querySelector('header p').textContent = sum;
  detailOn(true);
  el.querySelector('.x').onclick = closeRoute;
  for (const b of el.querySelectorAll('#rMode button')) b.onclick = () => { route.mode = b.dataset.m; store.set('rMode', route.mode); calcRoute(); };
  el.querySelector('#rWind').onchange = e => { route.wind = e.target.checked; store.set('rWind', route.wind); calcRoute(false); };
  el.querySelector('#rOff').onchange = e => { route.off = e.target.checked; store.set('rOff', route.off); calcRoute(false); };
  el.querySelector('#rTime')?.addEventListener('change', e => { windAt = e.target.value ? +e.target.value : null; windSrc = 'auto'; applyWind(); });
  el.querySelector('#rFrom').onchange = e => {
    const v = e.target.value;
    if (v === 'silnice') { route.from = 'silnice'; calcRoute(); }
    else if (v === 'mapa') startMode('routeFrom');
    else { const d = devices.get(v.slice(2)); if (d) { route.from = { kind: 'dev', id: d.id, pt: { x: d.loc.x, y: d.loc.y } }; calcRoute(); } }
  };
  el.querySelector('#rPlay')?.addEventListener('click', () => startDrive({ route: r, auto: true }));
  el.querySelector('#rDrive')?.addEventListener('click', () => startDrive({ route: r, auto: false }));
}

// ---------- závory a neprůjezdné úseky ----------
const barriers = new Map();
const barGroup = new THREE.Group(); scene.add(barGroup);
function barLoc(b) { return { x: b.sx - META.x0, y: b.sy - META.y0 }; }
function makeBarrier(b) {
  const g = new THREE.Group(), l = barLoc(b);
  const red = new THREE.MeshLambertMaterial({ color: 0xc8261e });
  if (b.typ === 'zavora') {
    g.add(bx(0.18, 1.1, 0.18, MAT.dark, -2.4, 0.55, 0)); g.add(bx(0.18, 1.1, 0.18, MAT.dark, 2.4, 0.55, 0));
    for (let i = 0; i < 6; i++) g.add(bx(0.8, 0.12, 0.12, i % 2 ? MAT.white : red, -2 + i * 0.8, 1.0, 0));
  } else {
    for (const x of [-1.6, 0, 1.6]) { g.add(bx(1.2, 0.35, 0.1, red, x, 0.7, 0)); g.add(bx(1.2, 0.2, 0.1, MAT.white, x, 0.45, 0)); g.add(bx(0.08, 0.8, 0.08, MAT.dark, x - 0.5, 0.4, 0)); g.add(bx(0.08, 0.8, 0.08, MAT.dark, x + 0.5, 0.4, 0)); }
  }
  g.position.copy(toW(l.x, l.y, -0.05));
  const sn = NET && nearestRoad(l.x, l.y, 30);
  if (sn) { const e = NET.E[sn.e], a = pointOn(e, Math.max(0, sn.s - 2)), c = pointOn(e, Math.min(e.len, sn.s + 2)); g.rotation.y = Math.atan2(c[1] - a[1], c[0] - a[0]); }
  g.traverse(o => { o.userData.barId = b.id; });
  return g;
}
function upsertBarrier(id, data) {
  const old = barriers.get(id); if (old) barGroup.remove(old.obj);
  const b = { ...data, id }; b.obj = makeBarrier(b); barGroup.add(b.obj);
  b.pin = old?.pin || (() => {
    const el = document.createElement('button'); el.className = 'pin bar'; el.type = 'button'; el.innerHTML = '<b>⛔</b><span></span>';
    el.addEventListener('click', e => { e.stopPropagation(); const x = barriers.get(id); if (x && canWrite && db && !drv.on) barrierDialog(x); });
    pinsEl.appendChild(el); return el;
  })();
  b.pin.querySelector('span').textContent = b.typ === 'zavora' ? 'Závora' : 'Neprůjezdné';
  b.pin.title = b.pozn || '';
  barriers.set(id, b);
}
function removeBarrier(id) { const b = barriers.get(id); if (!b) return; barGroup.remove(b.obj); b.pin?.remove(); barriers.delete(id); }
function updateBlocked() {
  if (!NET) return;
  NET.blocked = new Set();
  for (const b of barriers.values()) { const l = barLoc(b), sn = nearestRoad(l.x, l.y, 25); if (sn) NET.blocked.add(sn.e); }
  for (const b of barriers.values()) { barGroup.remove(b.obj); b.obj = makeBarrier(b); barGroup.add(b.obj); }
  const n = barriers.size, el = $('#barInfo');
  if (el) el.textContent = n ? `Zakresleno: ${[...barriers.values()].filter(b => b.typ === 'zavora').length} závor, ${[...barriers.values()].filter(b => b.typ !== 'zavora').length} neprůjezdných úseků. Kliknutím na ně v mapě je upravíš nebo smažeš.` : 'Zatím žádné závory ani neprůjezdné úseky.';
  if (route) calcRoute();
  dirty = true;
}
function barrierDialog(b, at) {
  const isNew = !b;
  modal(`<h2 style="font-size:24px">${isNew ? 'Nová překážka na cestě' : 'Překážka na cestě'}</h2>
   <div class="seg" id="bTyp" style="margin:10px 0"><button data-t="zavora" aria-pressed="${!b || b.typ === 'zavora'}">Závora</button><button data-t="neprujezdne" aria-pressed="${b?.typ === 'neprujezdne'}">Neprůjezdné autem</button></div>
   <label class="f">Poznámka<input type="text" id="bPozn" placeholder="např. klíč má hospodář, za deště bláto"></label>
   <p class="note">Trasy autem tímhle úsekem nepovedou, pěšky ano.</p>
   <div class="row" style="margin-top:12px"><button class="btn acc" id="bOk">${isNew ? 'Uložit' : 'Uložit změny'}</button>${!isNew ? '<button class="btn danger" id="bRm">Smazat</button>' : ''}<button class="btn" data-close>Zrušit</button></div>`, m => {
    let typ = b?.typ || 'zavora';
    m.querySelector('#bPozn').value = b?.pozn || '';
    for (const x of m.querySelectorAll('#bTyp button')) x.onclick = () => { typ = x.dataset.t; for (const y of m.querySelectorAll('#bTyp button')) y.setAttribute('aria-pressed', y === x); };
    m.querySelector('#bOk').onclick = async () => {
      const data = { typ, pozn: m.querySelector('#bPozn').value.trim().slice(0, 300), upraveno: Date.now(), upravil: await myId() };
      try {
        if (isNew) { const ll = toWGS(at.x, at.y); await db.collection('zavory').add({ ...data, sx: +(at.x + META.x0).toFixed(2), sy: +(at.y + META.y0).toFixed(2), lat: +ll.lat.toFixed(7), lon: +ll.lon.toFixed(7) }); }
        else await db.doc('zavory/' + b.id).set({ sx: b.sx, sy: b.sy, lat: b.lat, lon: b.lon, ...data });
      } catch (e) { alertMsg(e); }
      closeModal();
    };
    m.querySelector('#bRm')?.addEventListener('click', async () => { try { await db.doc('zavory/' + b.id).delete(); } catch (e) { alertMsg(e); } closeModal(); });
  });
}
function pickBarrier(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects(barGroup.children, true)[0];
  if (hit) return barriers.get(hit.object.userData.barId);
  const g = pickGround(cx, cy); if (!g) return null;
  const tol = camera.position.distanceTo(toW(g.x, g.y)) * 0.012 + 3;
  for (const b of barriers.values()) { const l = barLoc(b); if (Math.hypot(l.x - g.x, l.y - g.y) < tol) return b; }
  return null;
}

// ---------- jízda autem a chůze ----------
const drv = {
  on: false, mode: 'car', x: 0, y: 0, h: 0, v: 0, steer: 0, cam: 'chase', look: 0, pitch: -0.04, keys: new Set(), pad: new Set(),
  car: null, carX: 0, carY: 0, carH: 0, auto: false, warp: 1, legs: null, leg: 0, s: 0, msgT: 0, yS: 0, end: null, saved: null,
};
let treeGrid = null;
function buildTreeGrid() {
  if (!TREES) return null;
  const GS = 8, m = new Map();
  for (let i = 0; i < TREES.x.length; i++) {
    const x = TREES.x[i], y = TREES.y[i];
    if (treeHidden(x, y)) continue;
    const k = Math.floor(x / GS) * 10000 + Math.floor(y / GS);
    let a = m.get(k); if (!a) m.set(k, a = []); a.push(i);
  }
  return { GS, m };
}
// náraz do stromu při přesunu z (x0,y0) do (x,y): jen když se ke kmeni přibližuju – od stromu se dá vždycky odcouvat
function hitTree(x, y, R, x0 = null, y0 = null) {
  if (!TREES) return false;
  if (!treeGrid) treeGrid = buildTreeGrid();
  const { GS, m } = treeGrid, cx = Math.floor(x / GS), cy = Math.floor(y / GS);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const ids = m.get((cx + a) * 10000 + cy + b); if (!ids) continue;
    for (const i of ids) { const tr = Math.max(0.18, Math.min(0.45, TREES.h[i] * 0.014)) + R, dx = TREES.x[i] - x, dy = TREES.y[i] - y, d2 = dx * dx + dy * dy; if (d2 < tr * tr && (x0 === null || d2 < (TREES.x[i] - x0) ** 2 + (TREES.y[i] - y0) ** 2 - 1e-6)) return true; }
  }
  return false;
}
function makeCar() {
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color: 0x3f5a3c }), black = new THREE.MeshLambertMaterial({ color: 0x1a1c1d });
  const glass = new THREE.MeshLambertMaterial({ color: 0x28343c }), chrome = new THREE.MeshLambertMaterial({ color: 0xb9bdbf });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff6d8 }), tail = new THREE.MeshBasicMaterial({ color: 0xb3241c });
  g.add(bx(1.84, 0.78, 4.45, paint, 0, 0.86, 0));                 // karoserie
  g.add(bx(1.9, 0.3, 4.5, black, 0, 0.52, 0));                    // spodek a prahy
  g.add(bx(1.7, 0.66, 2.55, glass, 0, 1.58, -0.3));               // okna
  g.add(bx(1.76, 0.12, 2.5, paint, 0, 1.94, -0.33));              // střecha
  g.add(bx(0.12, 0.62, 2.0, paint, 0.82, 1.56, -0.3)); g.add(bx(0.12, 0.62, 2.0, paint, -0.82, 1.56, -0.3));
  g.add(bx(1.5, 0.06, 1.6, black, 0, 2.03, -0.4));                // střešní nosič
  g.add(bx(1.95, 0.22, 0.25, black, 0, 0.62, 2.25)); g.add(bx(1.95, 0.22, 0.25, black, 0, 0.62, -2.25));   // nárazníky
  g.add(bx(0.34, 0.14, 0.05, lamp, 0.62, 1.0, 2.23)); g.add(bx(0.34, 0.14, 0.05, lamp, -0.62, 1.0, 2.23));
  g.add(bx(0.22, 0.16, 0.05, tail, 0.78, 1.02, -2.23)); g.add(bx(0.22, 0.16, 0.05, tail, -0.78, 1.02, -2.23));
  g.add(bx(0.9, 0.18, 0.04, chrome, 0, 0.95, 2.24));
  const wg = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16); wg.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[0.86, 1.4], [-0.86, 1.4], [0.86, -1.35], [-0.86, -1.35]]) { const w = new THREE.Mesh(wg, black); w.position.set(x, 0.4, z); g.add(w); wheels.push(w); }
  g.userData.wheels = wheels;
  g.traverse(o => { o.raycast = () => { }; });
  return g;
}
const surfaceAt = (x, y) => { const sn = nearestRoad(x, y, 8); return sn && sn.d < RCLS[sn.k].w + 1.2 ? sn.k : -1; };
function placeCar(x, y, h, dt = 0) {
  const c = drv.car, f = [Math.sin(h), Math.cos(h)], r = [Math.cos(h), -Math.sin(h)];
  const W = (px, py) => new THREE.Vector3(px - HALF, wy(hAt(px, py)), HALF - py);
  const pf = W(x + f[0] * 1.4, y + f[1] * 1.4), pb = W(x - f[0] * 1.4, y - f[1] * 1.4), pr = W(x + r[0] * 0.9, y + r[1] * 0.9), pl = W(x - r[0] * 0.9, y - r[1] * 0.9);
  const fw = pf.clone().sub(pb).normalize(), sd = pr.clone().sub(pl).normalize();
  sd.y *= 0.35;   // cesty bývají napříč rovné – náklon do strany jen naznačit
  sd.sub(fw.clone().multiplyScalar(sd.dot(fw))).normalize();
  const up = new THREE.Vector3().crossVectors(fw, sd);
  if (up.y < 0) up.negate();
  const xAxis = new THREE.Vector3().crossVectors(up, fw);
  c.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, up, fw));
  const yT = (pf.y + pb.y + pr.y + pl.y) / 4;
  c.position.set(x - HALF, dt ? c.position.y + (yT - c.position.y) * Math.min(1, dt * 12) : yT, HALF - y);
  for (const w of c.userData.wheels) w.rotation.x += drv.v * dt / 0.4;
}
function startDrive({ route: r = null, auto = false, at = null, mode = 'car' } = {}) {
  if (fp.on) exitFP();
  if (!NET) return;
  drv.legs = r?.legs || null; drv.leg = 0; drv.s = 0; drv.auto = auto && !!drv.legs; drv.warp = 1;
  drv.end = r && route ? route.target : null;
  drv.mode = drv.legs ? drv.legs[0].mode : mode;
  let x, y, h = 0;
  if (drv.legs) { const L = drv.legs[0]; [x, y] = L.pts[0]; const q = L.pts[Math.min(L.pts.length - 1, 1)]; h = Math.atan2(q[0] - x, q[1] - y); }
  else {
    const sn = drv.mode === 'car' ? (nearestRoad(at.x, at.y, 300, carOk) || nearestRoad(at.x, at.y, Infinity, carOk)) : null;
    if (sn) { x = sn.x; y = sn.y; const e = NET.E[sn.e], a = pointOn(e, Math.max(0, sn.s - 3)), b = pointOn(e, Math.min(e.len, sn.s + 3)); h = Math.atan2(b[0] - a[0], b[1] - a[1]); }
    else { x = at.x; y = at.y; }
  }
  Object.assign(drv, { on: true, x, y, h, v: 0, steer: 0, look: 0, pitch: -0.04, cam: drv.mode === 'car' ? 'chase' : 'eyes' });
  drv.saved = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov };
  controls.enabled = false; anim = null;
  if (!drv.car) { drv.car = makeCar(); scene.add(drv.car); }
  drv.hasCar = drv.mode === 'car'; drv.car.visible = drv.hasCar; drv.carX = x; drv.carY = y; drv.carH = h;
  if (drv.mode === 'car') placeCar(x, y, h); else drv.car.visible = false;
  camera.near = 0.3; camera.fov = 62; camera.updateProjectionMatrix();
  document.body.classList.add('drvon'); detailOn(false); if (isMobile) closeSheet();
  $('#drvbar').classList.add('on'); $('#drvpad').classList.toggle('on', true);
  drvUI(); drv.camInit = true; if (route) drawRoute(); dirty = true;
}
function exitDrive() {
  if (!drv.on) return;
  drv.on = false; drv.keys.clear(); drv.pad.clear();
  if (drv.car) drv.car.visible = false;
  camera.position.copy(drv.saved.pos); controls.target.copy(drv.saved.tgt); camera.fov = drv.saved.fov; camera.near = 2; camera.updateProjectionMatrix();
  camera.lookAt(controls.target); controls.enabled = true;
  document.body.classList.remove('drvon'); $('#drvbar').classList.remove('on'); $('#drvpad').classList.remove('on');
  if (route) { drawRoute(); renderRoute(); } else if (selected) detailOn(true);
  dirty = true;
}
function drvMsg(t, ms = 2600) { const el = $('#drvmsg'); el.textContent = t; el.classList.add('on'); drv.msgT = performance.now() + ms; }
function drvUI() {
  const car = drv.mode === 'car';
  $('#dvMode').textContent = car ? 'Vystoupit' : (drv.hasCar && Math.hypot(drv.x - drv.carX, drv.y - drv.carY) < 8 ? 'Nastoupit' : 'Přivolat auto');
  $('#dvCam').hidden = !car;
  $('#dvCam').textContent = drv.cam === 'chase' ? 'Z kabiny' : 'Zezadu';
  $('#dvAuto').hidden = !drv.legs;
  $('#dvAuto').textContent = drv.auto ? '⏸ Zastavit' : '▶ Po trase';
  $('#dvWarp').hidden = !drv.auto;
  $('#dvWarp').textContent = '×' + drv.warp;
  $('#padUp').textContent = car ? 'Plyn' : '▲';
  $('#padDn').textContent = car ? 'Brzda' : '▼';
  $('#dvHelp').textContent = car ? 'W/↑ plyn · S/↓ brzda a couvání · A D/← → zatáčení · C kamera · E vystoupit · myší rozhlížení' : 'W/↑ vpřed · S/↓ vzad · A D/← → otáčení · Shift běh · E k autu · myší rozhlížení';
}
function legAt(L, s) {
  let j = 1; while (j < L.pts.length - 1 && L.cum[j] < s) j++;
  const t = Math.max(0, Math.min(1, (s - L.cum[j - 1]) / ((L.cum[j] - L.cum[j - 1]) || 1)));
  return { x: L.pts[j - 1][0] + (L.pts[j][0] - L.pts[j - 1][0]) * t, y: L.pts[j - 1][1] + (L.pts[j][1] - L.pts[j - 1][1]) * t, k: L.pts[j][2] };
}
function nearestS(L, x, y) {
  let best = 0, bd = Infinity;
  for (let j = 1; j < L.pts.length; j++) {
    const [x0, y0] = L.pts[j - 1], [x1, y1] = L.pts[j], dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)), d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
    if (d < bd) { bd = d; best = L.cum[j - 1] + Math.sqrt(L2) * t; }
  }
  return { s: best, d: bd };
}
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
function stepAuto(dt) {
  const L = drv.legs[drv.leg], car = L.mode === 'car';
  const ahead = (d) => legAt(L, Math.min(L.len, drv.s + d));
  // rychlost: podle cesty, zatáček a konce úseku
  const p0 = legAt(L, drv.s), p1 = ahead(12), p2 = ahead(30);
  const turn = Math.abs(angDiff(Math.atan2(p2.x - p1.x, p2.y - p1.y), Math.atan2(p1.x - p0.x, p1.y - p0.y)));
  let vt = car ? (p1.k >= 0 ? RCLS[p1.k].car : OFFROAD_CAR) / 3.6 : (p1.k >= 0 ? 5.2 : 3.6) / 3.6;
  if (car) vt = Math.min(vt, Math.sqrt(2.6 * 18 / Math.max(turn, 0.05)), Math.sqrt(2 * 2.5 * Math.max(0, L.len - drv.s)) + 0.3);
  const a = car ? (vt > drv.v ? 2.2 : 4) : 3;
  drv.v += Math.max(-a * dt, Math.min(a * dt, vt - drv.v));
  drv.s = Math.min(L.len, drv.s + drv.v * dt);
  const p = legAt(L, drv.s), q = ahead(car ? 6 + drv.v * 0.6 : 3);
  drv.x = p.x; drv.y = p.y;
  if (Math.hypot(q.x - p.x, q.y - p.y) > 0.3) { const hd = Math.atan2(q.x - p.x, q.y - p.y); drv.h += angDiff(hd, drv.h) * Math.min(1, dt * (car ? 5 : 3)); }
  if (drv.s >= L.len - 0.05) {
    if (drv.leg < drv.legs.length - 1) {
      drv.leg++; drv.s = 0; drv.v = 0;
      const nx = drv.legs[drv.leg];
      if (car && nx.mode === 'walk') { drv.carX = drv.x; drv.carY = drv.y; drv.carH = drv.h; drv.mode = 'walk'; drv.cam = 'eyes'; drv.look = 0; drv.camInit = true; drvMsg(`Auto zaparkováno, dál pěšky ${fmtKm(nx.len)}.`); drvUI(); }
    } else {
      drv.auto = false; drv.v = 0; drvUI(); arrive();
    }
  }
}
function arrive() {
  const t = drv.end;
  const d = t?.id && devices.get(t.id);
  const el = $('#drvmsg');
  el.innerHTML = ''; el.classList.add('on'); drv.msgT = performance.now() + 15000;
  const s = document.createElement('span'); s.textContent = `Jsi u cíle${t?.name ? ': ' + t.name : ''}.`; el.appendChild(s);
  if (d && TYPES[d.typ]?.dir) { const b = document.createElement('button'); b.className = 'btn small acc'; b.textContent = 'Vylézt nahoru'; b.onclick = () => { exitDrive(); enterFP(d); }; el.appendChild(b); }
}
const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'dn', ArrowDown: 'dn', KeyA: 'lt', ArrowLeft: 'lt', KeyD: 'rt', ArrowRight: 'rt', Space: 'brake', ShiftLeft: 'run', ShiftRight: 'run' };
addEventListener('keydown', e => {
  if (!drv.on || e.target.closest?.('input,textarea,select')) return;
  const k = KEYMAP[e.code];
  if (k) { e.preventDefault(); drv.keys.add(k); if (drv.auto && k !== 'run') { drv.auto = false; drvUI(); } return; }
  if (e.code === 'KeyC' && drv.mode === 'car') $('#dvCam').click();
  if (e.code === 'KeyE') $('#dvMode').click();
});
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) drv.keys.delete(k); });
addEventListener('blur', () => drv.keys.clear());
const inp = k => drv.keys.has(k) || drv.pad.has(k);
function stepDrive(dt) {
  if (drv.auto) {
    const n = Math.max(1, Math.ceil(dt * drv.warp / 0.05)); for (let i = 0; i < n && drv.auto; i++) stepAuto(dt * drv.warp / n);
  } else if (drv.mode === 'car') {
    const surf = surfaceAt(drv.x, drv.y), vmax = (surf >= 0 ? RCLS[surf].car || 10 : OFFROAD_CAR) / 3.6;
    const thr = inp('up') ? 1 : 0, brk = inp('dn') ? 1 : 0, st = (inp('rt') ? 1 : 0) - (inp('lt') ? 1 : 0);
    drv.steer += (st - drv.steer) * Math.min(1, dt * 5);
    let a = 0;
    if (thr) a = drv.v < vmax ? 3.0 * (1 - Math.max(0, drv.v) / (vmax * 1.05)) + 0.4 : -2;
    if (brk) a = drv.v > 0.3 ? -8 : (drv.v > -4 ? -2.2 : 0);
    if (!thr && !brk) a = -Math.sign(drv.v) * Math.min(Math.abs(drv.v) / dt, 1.2 + (surf < 0 ? 1.5 : 0));
    if (inp('brake')) a = -Math.sign(drv.v) * Math.min(Math.abs(drv.v) / dt, 9);
    if (drv.v > vmax + 0.5) a = Math.min(a, -2.5);
    if (drv.v < -4.5) a = Math.max(a, 3);   // couvání jen pomalu
    // sklon (skutečný, bez převýšení)
    const f = [Math.sin(drv.h), Math.cos(drv.h)], sl = (hAt(drv.x + f[0] * 2, drv.y + f[1] * 2) - hAt(drv.x - f[0] * 2, drv.y - f[1] * 2)) / 4;
    a -= 9.81 * sl * 0.7;
    drv.v += a * dt;
    if (Math.abs(drv.v) < 0.05 && !thr && !brk) drv.v = 0;
    const ang = drv.steer * 0.6 / (1 + Math.abs(drv.v) / 9);
    drv.h += drv.v / 2.7 * Math.tan(ang) * dt;
    const nx = drv.x + Math.sin(drv.h) * drv.v * dt, ny = drv.y + Math.cos(drv.h) * drv.v * dt;
    const sg = Math.sign(drv.v || 1), ox = drv.x + Math.sin(drv.h) * sg * 1.6, oy = drv.y + Math.cos(drv.h) * sg * 1.6;
    const fx = nx + Math.sin(drv.h) * sg * 1.6, fy = ny + Math.cos(drv.h) * sg * 1.6;
    if (!inside(nx, ny)) { drv.v = 0; drvMsg('Tady model mapy končí.'); }
    else if (surf < 0 && (hitTree(fx, fy, 0.95, ox, oy) || hitTree(nx, ny, 0.95, drv.x, drv.y))) { if (Math.abs(drv.v) > 1.5) drvMsg('Bum! Mezi stromy autem neprojedeš.'); drv.v = -drv.v * 0.15; }
    else { drv.x = nx; drv.y = ny; }
  } else {
    const run = inp('run'), sp = (run ? 3.6 : 1.5) * (surfaceAt(drv.x, drv.y) >= 0 ? 1 : 0.8);
    const mv = (inp('up') ? 1 : 0) - (inp('dn') ? 0.6 : 0), tr = (inp('rt') ? 1 : 0) - (inp('lt') ? 1 : 0);
    drv.h += tr * 1.6 * dt;
    drv.v += (mv * sp - drv.v) * Math.min(1, dt * 6);
    const nx = drv.x + Math.sin(drv.h + drv.look) * drv.v * dt, ny = drv.y + Math.cos(drv.h + drv.look) * drv.v * dt;
    if (inside(nx, ny) && !hitTree(nx, ny, 0.3, drv.x, drv.y)) { drv.x = nx; drv.y = ny; } else drv.v = 0;
  }
  // kamera; pohled se při jízdě sám vrací dopředu
  if (!drv.drag && (drv.mode === 'car' || drv.auto) && Math.abs(drv.v) > 1.5) drv.look *= Math.exp(-dt * 1.2);
  if (drv.mode === 'car') {
    drv.carX = drv.x; drv.carY = drv.y; drv.carH = drv.h;
    placeCar(drv.x, drv.y, drv.h, dt);
    if (drv.cam === 'chase') {
      const yaw = drv.h + drv.look, back = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
      const want = drv.car.position.clone().addScaledVector(back, 8); want.y += 3.1;
      const l = fromW(want); want.y = Math.max(want.y, wy(hAt(l.x, l.y)) + 1.5);
      if (drv.camInit) { camera.position.copy(want); drv.camInit = false; } else camera.position.lerp(want, 1 - Math.exp(-dt * (drv.auto ? drv.warp : 1) * 6));
      const tgt = drv.car.position.clone().addScaledVector(back, -5); tgt.y += 1.4 - drv.pitch * 8;
      camera.lookAt(tgt);
    } else {
      camera.position.copy(drv.car.localToWorld(new THREE.Vector3(0.38, 1.62, 0.25)));
      const q = drv.car.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(drv.pitch, Math.PI - drv.look, 0, 'YXZ')));
      camera.quaternion.copy(q);
    }
  } else {
    drv.car.visible = !!drv.hasCar;
    const eye = toW(drv.x, drv.y, 1.7);
    drv.yS = drv.camInit ? eye.y : drv.yS + (eye.y - drv.yS) * Math.min(1, dt * 10); drv.camInit = false;
    camera.position.set(eye.x, drv.yS + (Math.abs(drv.v) > 0.3 ? Math.sin(performance.now() / 160) * 0.03 : 0), eye.z);
    camera.rotation.order = 'YXZ'; camera.rotation.set(drv.pitch, -(drv.h + drv.look), 0);
  }
  // ukazatele
  const kmh = Math.abs(drv.v) * 3.6;
  const surf = surfaceAt(drv.x, drv.y);
  $('#dvSpd').textContent = drv.mode === 'car' ? Math.round(kmh) + ' km/h' : (kmh < 0.5 ? 'stojíš' : kmh.toFixed(1).replace('.', ',') + ' km/h');
  let info = surf >= 0 ? RCLS[surf].n : (drv.mode === 'car' ? 'terén' : 'mimo cestu');
  if (drv.legs && drv.auto) { const L = drv.legs[drv.leg], rest = L.len - drv.s + drv.legs.slice(drv.leg + 1).reduce((a, l) => a + l.len, 0); info += ' · do cíle ' + fmtKm(rest); }
  $('#dvInfo').textContent = info;
  if (drv.msgT && performance.now() > drv.msgT) { $('#drvmsg').classList.remove('on'); drv.msgT = 0; }
  dirty = true;
}
function bindDriveUI() {
  $('#dvX').onclick = exitDrive;
  $('#dvCam').onclick = () => { drv.cam = drv.cam === 'chase' ? 'cab' : 'chase'; drv.look = 0; drv.camInit = true; drvUI(); };
  $('#dvMode').onclick = () => {
    if (drv.mode === 'car') {
      if (Math.abs(drv.v) > 1) { drvMsg('Nejdřív zastav.'); return; }
      drv.mode = 'walk'; drv.auto = false; drv.v = 0;
      const r = [Math.cos(drv.h), -Math.sin(drv.h)]; drv.x -= r[0] * 1.6; drv.y -= r[1] * 1.6; drv.look = 0; drv.camInit = true;
    } else {
      const d = Math.hypot(drv.x - drv.carX, drv.y - drv.carY);
      if (d > 8 || !drv.hasCar) {   // přivolat auto na nejbližší cestu
        const sn = nearestRoad(drv.x, drv.y, 300, carOk); if (!sn) { drvMsg('Autem sem nevede žádná cesta.'); return; }
        const e = NET.E[sn.e], a = pointOn(e, Math.max(0, sn.s - 3)), b = pointOn(e, Math.min(e.len, sn.s + 3));
        drv.carX = sn.x; drv.carY = sn.y; drv.carH = Math.atan2(b[0] - a[0], b[1] - a[1]);
        if (sn.d > 15) drvMsg(`Auto stojí na nejbližší cestě, ${Math.round(sn.d)} m odsud.`);
      }
      drv.x = drv.carX; drv.y = drv.carY; drv.h = drv.carH; drv.mode = 'car'; drv.hasCar = true; drv.car.visible = true; drv.cam = 'chase'; drv.v = 0; drv.look = 0; drv.camInit = true; drv.auto = false;
    }
    if (drv.legs) { const i = drv.legs.findIndex(l => l.mode === drv.mode); if (i >= 0) { drv.leg = i; drv.s = nearestS(drv.legs[i], drv.x, drv.y).s; } }
    drvUI();
  };
  $('#dvAuto').onclick = () => {
    if (!drv.legs) return;
    if (drv.auto) { drv.auto = false; drvUI(); return; }
    // navázat na trasu z místa, kde zrovna jsem
    let best = null;
    drv.legs.forEach((L, i) => { if (L.mode !== drv.mode) return; const r = nearestS(L, drv.x, drv.y); if (!best || r.d < best.d) best = { ...r, i }; });
    if (!best || best.d > 25) { drvMsg(drv.mode === 'car' ? 'Vrať se na trasu (modrá čára), pak pokračuj.' : 'Vrať se na trasu (žlutá čára), pak pokračuj.'); return; }
    drv.leg = best.i; drv.s = best.s; drv.v = Math.max(0, drv.v); drv.auto = true; drvUI();
  };
  $('#dvWarp').onclick = () => { drv.warp = drv.warp === 1 ? 4 : drv.warp === 4 ? 16 : 1; drvUI(); };
  for (const b of document.querySelectorAll('#drvpad button')) {
    const k = b.dataset.k;
    const on = e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); drv.pad.add(k); b.classList.add('down'); if (drv.auto) { drv.auto = false; drvUI(); } };
    const off = () => { drv.pad.delete(k); b.classList.remove('down'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
}

// ---------- předpověď větru (MET Norway, zapisuje ji plánovaná úloha do db: nastaveni/vitr) ----------
let windFc = null;                 // { upd, zdroj, h: [[ms, odkud°, m/s, °C, oblačnost %, srážky mm/h]] }
let windSrc = 'auto';              // 'auto' podle předpovědi, 'manual' ručně z růžice
let windAt = null;                 // vybraný čas (ms); null = teď
let windSpd = null;
const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const hhmm = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayLbl = ms => { const d = new Date(ms), t = new Date(); const dd = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); return dd === 0 ? 'dnes' : dd === 1 ? 'zítra' : DAYS[d.getDay()] + ' ' + d.getDate() + '.'; };
function fcAt(ms) {
  const h = windFc?.h; if (!h?.length) return null;
  if (ms < h[0][0] - 2 * 36e5 || ms > h[h.length - 1][0] + 3 * 36e5) return null;
  let i = 0; while (i < h.length - 1 && h[i + 1][0] <= ms) i++;
  const a = h[i], b = h[Math.min(i + 1, h.length - 1)], t = b[0] > a[0] ? Math.max(0, Math.min(1, (ms - a[0]) / (b[0] - a[0]))) : 0;
  const ax = Math.sin(a[1] * Math.PI / 180) * a[2], ay = Math.cos(a[1] * Math.PI / 180) * a[2], bx = Math.sin(b[1] * Math.PI / 180) * b[2], by = Math.cos(b[1] * Math.PI / 180) * b[2];
  const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
  return { dir: (Math.atan2(x, y) * 180 / Math.PI + 360) % 360, spd: a[2] + (b[2] - a[2]) * t, temp: a[3] + (b[3] - a[3]) * t, cloud: a[4], prec: a[5] };
}
function applyWind() {
  if (windSrc === 'auto') { const f = fcAt(windAt ?? Date.now()); wind = f ? Math.round(f.dir) : null; windSpd = f ? f.spd : null; }
  for (const x of $('#windrose').children) x.setAttribute('aria-pressed', windSrc === 'manual' && x.dataset.w !== 'off' && +x.dataset.w === wind);
  renderWind(); compose(); updateWindChip();
  if (route) calcRoute(false); else if (wxOpen) renderWx(); else if (selected && !editing) renderDetail();
  if (lexVisible()) renderLex();
}
const windWord = s => s == null ? '' : s < 1 ? 'bezvětří' : s < 3 ? 'slabý' : s < 6 ? 'mírný' : s < 10 ? 'čerstvý' : 'silný';
const fmtWind = (dir, spd) => `od ${dirOf(dir)}${spd != null ? ` · ${String(spd.toFixed(1)).replace('.', ',')} m/s (${windWord(spd)})` : ''}`;
function windTimeOpts() {
  const h = windFc?.h || [], now = Date.now(), out = [`<option value="">Teď</option>`];
  for (const r of h) if (r[0] > now && r[0] < now + 50 * 36e5) out.push(`<option value="${r[0]}" ${windAt === r[0] ? 'selected' : ''}>${dayLbl(r[0])} ${hhmm(r[0])} · od ${dirOf(r[1])} ${String(r[2].toFixed(1)).replace('.', ',')} m/s</option>`);
  return out.join('');
}
function renderWind() {
  const box = $('#windNow'); if (!box) return;
  const f = fcAt(windAt ?? Date.now()), age = windFc?.upd ? (Date.now() - Date.parse(windFc.upd)) / 36e5 : null;
  let html = '';
  if (windSrc === 'manual') html = `<p class="wnow"><b>${wind != null ? 'Ručně: vítr od ' + esc(DIRNAME[dirOf(wind)]) : 'Bez větru'}</b></p>${windFc ? '<button class="btn small" id="windAuto">Podle předpovědi</button>' : ''}`;
  else if (f) html = `<div class="wnow"><span class="warr" style="transform:rotate(${(f.dir + 180).toFixed(0)}deg)">↑</span><div><b>Vítr od ${esc(DIRNAME[dirOf(f.dir)])}</b><br>${String(f.spd.toFixed(1)).replace('.', ',')} m/s – ${windWord(f.spd)} · ${Math.round(f.temp)} °C${f.prec > 0.05 ? ' · srážky' : ''}<br><small>${windAt ? dayLbl(windAt) + ' ' + hhmm(windAt) : 'teď'}</small></div></div>`;
  else html = `<p class="note">${windFc ? 'Předpověď je stará – vyber směr ručně.' : 'Předpověď zatím není k dispozici – vyber směr ručně.'}</p>`;
  box.innerHTML = html;
  box.querySelector('#windAuto')?.addEventListener('click', () => { windSrc = 'auto'; applyWind(); });
  const sel = $('#windTime'); sel.innerHTML = windTimeOpts(); sel.disabled = !windFc;
  const strip = $('#windStrip'), h = (windFc?.h || []).filter(r => r[0] > Date.now() - 36e5).filter((r, i) => i % 3 === 0).slice(0, 12);
  strip.innerHTML = h.map(r => `<button data-t="${r[0]}" aria-pressed="${windAt === r[0]}" title="${dayLbl(r[0])} ${hhmm(r[0])}: vítr od ${DIRNAME[dirOf(r[1])]}, ${r[2].toFixed(1)} m/s"><small>${hhmm(r[0])}</small><span style="transform:rotate(${(r[1] + 180).toFixed(0)}deg)">↑</span><small>${Math.round(r[2])}</small></button>`).join('');
  $('#windMeta').textContent = windFc ? `Předpověď ${windFc.zdroj || 'MET Norway (yr.no)'} pro střed honitby, aktualizováno ${dayLbl(Date.parse(windFc.upd))} ${hhmm(Date.parse(windFc.upd))}${age > 12 ? ' – může být neaktuální' : ''}. Šipka ukazuje, kam vítr fouká; číslo je rychlost v m/s.` : '';
}
function bindWindUI() {
  $('#windTime').onchange = e => { windAt = e.target.value ? +e.target.value : null; windSrc = 'auto'; applyWind(); };
  $('#windStrip').onclick = e => { const b = e.target.closest('button'); if (!b) return; windAt = +b.dataset.t === windAt ? null : +b.dataset.t; windSrc = 'auto'; applyWind(); };
  setInterval(() => { if (windSrc === 'auto' && windAt == null && windFc) applyWind(); }, 10 * 60e3);
}

// ---------- myslivecké počasí: čekané, měsíc, chování zvěře ----------
let wxOpen = false;
const WX_LL = () => { const c = boundary ? boundary.reduce((a, p) => [a[0] + p[0] / boundary.length, a[1] + p[1] / boundary.length], [0, 0]) : [HALF, HALF]; return toWGS(c[0], c[1]); };
const DIRSHORT = d => dirOf(d);
const num = (v, k = 1) => String(v.toFixed(k)).replace('.', ',');
// světlo měsíce 0–1: osvětlená část × výška nad obzorem × (méně v oblačnosti); jen v noci
function moonLight(ms, cloud, ll) {
  const dt = new Date(ms);
  if (ASTRO.sunAlt(dt, ll.lat, ll.lon) > -0.105) return 0;   // slunce výš než −6° = šero/den
  const a = ASTRO.moonAlt(dt, ll.lat, ll.lon); if (a <= 0) return 0;
  return ASTRO.moonIllum(dt).fraction * Math.min(1, Math.sin(a) * 2.2) * (1 - 0.85 * (cloud ?? 50) / 100);
}
// souhrn předpovědi v intervalu [a, b]
function fcSpan(a, b, ll) {
  const h = windFc?.h; if (!h) return null;
  const rows = h.filter(r => r[0] >= a - 30 * 6e4 && r[0] <= b + 30 * 6e4); if (!rows.length) return null;
  let vx = 0, vy = 0, sp = 0, t = 0, cl = 0, rain = 0, ml = 0;
  for (const r of rows) { const d = r[1] * Math.PI / 180; vx += Math.sin(d) * r[2]; vy += Math.cos(d) * r[2]; sp += r[2]; t += r[3]; cl += r[4]; rain += r[5] || 0; ml += moonLight(r[0], r[4], ll); }
  const n = rows.length, m = Math.hypot(vx, vy) / n, spd = sp / n;
  const pAt = ms => { const r = h.reduce((p, q) => Math.abs(q[0] - ms) < Math.abs(p[0] - ms) ? q : p); return Math.abs(r[0] - ms) < 2 * 36e5 ? r[6] : null; };
  const p1 = pAt(a), p0 = pAt(a - 6 * 36e5);
  const before = h.filter(r => r[0] >= a - 6 * 36e5 && r[0] < a).reduce((s, r) => s + (r[5] || 0), 0);
  return { dir: (Math.atan2(vx, vy) * 180 / Math.PI + 360) % 360, spd, steady: spd > 0.3 ? m / spd : 1, temp: t / n, cloud: cl / n, rain, ml: ml / n,
    press: p1, ptr: p1 != null && p0 != null ? p1 - p0 : null, rainBefore: before, n };
}
// nejbližší čekané: večerní, noční (na černou), ranní – pro dnešek a zítřek
function wxWindows(ll) {
  const out = [], now = Date.now();
  for (let k = -1; k < 3; k++) {
    const day = new Date(); day.setHours(12, 0, 0, 0); day.setDate(day.getDate() + k);
    const s = ASTRO.sunTimes(day, ll.lat, ll.lon), nx = new Date(day); nx.setDate(nx.getDate() + 1);
    const s2 = ASTRO.sunTimes(nx, ll.lat, ll.lon);
    if (!s.rise || !s.set) continue;
    out.push({ k: 'rano', n: 'Ranní čekaná', a: +s.dawn - 30 * 6e4, b: +s.rise + 90 * 6e4, day });
    out.push({ k: 'vecer', n: 'Večerní čekaná', a: +s.set - 90 * 6e4, b: +s.dusk + 20 * 6e4, day });
    out.push({ k: 'noc', n: 'Noční na černou', a: +s.dusk + 20 * 6e4, b: Math.min(+s2.dawn - 30 * 6e4, +s.dusk + 6 * 36e5), day });
  }
  return out.filter(w => w.b > now && w.a < now + 46 * 36e5).sort((p, q) => p.a - q.a).slice(0, 4);
}
// hodnocení 1–5 + důvody (orientační, podle obecné myslivecké praxe)
function wxRate(w, f, ll) {
  let s = 3; const why = [];
  if (f.spd < 0.7) { s -= 0.7; why.push(['-', 'bezvětří – pach stojí a stáčí se podle termiky']); }
  else if (f.spd <= 5) { s += 0.5; why.push(['+', `mírný vítr ${num(f.spd)} m/s – pach se nese jedním směrem`]); }
  else if (f.spd <= 8) { s -= 0.5; why.push(['-', `čerstvý vítr ${num(f.spd)} m/s – zvěř je neklidnější`]); }
  else { s -= 1.5; why.push(['-', `silný vítr ${num(f.spd)} m/s – zvěř zalehne v hustinách`]); }
  if (f.spd >= 0.7 && f.steady < 0.75) { s -= 0.8; why.push(['-', 'vítr se během čekané stáčí']); }
  if (f.rain > 2) { s -= 1; why.push(['-', `déšť ${num(f.rain)} mm`]); }
  else if (f.rain > 0.2) why.push(['±', 'slabý déšť – zvěř chodí a kroky nejsou slyšet']);
  else if (f.rainBefore > 0.5) { s += 0.5; why.push(['+', 'po dešti – zvěř vychází na louky osychat a pást se']); }
  if (f.ptr != null && f.ptr < -2.5) { s += 0.5; why.push(['+', `tlak klesá (${num(f.ptr)} hPa za 6 h) – před frontou se zvěř víc pase`]); }
  else if (f.ptr != null && f.ptr > 3) why.push(['±', `tlak stoupá (+${num(f.ptr)} hPa) – po přechodu fronty bývá zvěř zprvu méně aktivní`]);
  if (f.temp < -10) { s -= 0.5; why.push(['-', `mráz ${Math.round(f.temp)} °C – zvěř šetří síly a chodí krátce`]); }
  if (f.temp > 24) { s -= 0.5; why.push(['-', `horko ${Math.round(f.temp)} °C – zvěř se drží v chládku`]); }
  if (w.k === 'noc') {
    if (f.ml > 0.35) { s += 1; why.push(['+', 'měsíc dobře svítí – na černou je vidět']); }
    else if (f.ml > 0.12) why.push(['±', 'měsíc svítí jen slabě nebo za mraky']);
    else { s -= 1; why.push(['-', 'tma bez měsíce – jen s povolenou noční technikou']); }
  } else {
    // jasná noc před ranní čekanou / jasná noc po večerní: zvěř se pase hlavně v noci
    const nightMid = w.k === 'rano' ? w.a - 5 * 36e5 : w.b + 4 * 36e5, r = fcAt(nightMid), mlN = moonLight(nightMid, r?.cloud, ll);
    if (mlN > 0.4) { s -= 0.5; why.push(['-', w.k === 'rano' ? 'po jasné měsíční noci je zvěř napasená a ráno se stahuje dřív' : 'jasná měsíční noc – zvěř vychází spíš až za tmy']); }
    else if (mlN < 0.1) { s += 0.3; why.push(['+', w.k === 'rano' ? 'tmavá noc – zvěř se ráno pase déle' : 'tmavá noc – zvěř vychází už za soumraku']); }
  }
  return { s: Math.max(1, Math.min(5, Math.round(s * 2) / 2)), why };
}
const RATEW = s => s >= 4.5 ? 'výborné' : s >= 3.5 ? 'dobré' : s >= 2.5 ? 'průměrné' : 'slabé';
function wxTips(f, ll) {
  const tips = [], tNight = (() => { const d = new Date(); d.setHours(23, 30, 0, 0); if (Date.now() > +d + 5 * 36e5) d.setDate(d.getDate() + 1); return +d; })();
  const r = fcAt(tNight), ml = moonLight(tNight, r?.cloud, ll), mi = ASTRO.moonIllum(new Date(tNight));
  if (ml > 0.35) tips.push('<b>Jasný měsíc:</b> černá i jelení zvěř se pase hlavně v noci a déle. Na večerní čekanou vychází často až za tmy, ráno se stahuje dřív. Na noční čekanou na černou je to nejlepší doba – seď ve stínu, sleduj okraje luk osvětlené měsícem a počítej s tím, že je zvěř opatrnější.');
  else if (mi.fraction < 0.25 || (r && r.cloud > 80)) tips.push('<b>Tmavá noc:</b> bez měsíce chodí zvěř na pastvu dřív, už za soumraku – večerní čekaná má větší šanci. Noční čekaná na černou je bez světla obtížná.');
  if (f) {
    if (f.spd < 1) tips.push('<b>Bezvětří:</b> rozhoduje termika – večer chladný vzduch a s ním pach stéká svahem dolů do údolí, ráno po východu slunce stoupá nahoru. Kazatelnu volte tak, aby pod ní (večer) nebo nad ní (ráno) nebyla místa, kam zvěř chodí.');
    else if (f.spd > 8) tips.push('<b>Silný vítr:</b> zvěř zalehne v závětří v hustinách a málo chodí, navíc špatně slyší, a proto je plašší. Lepší jsou čekané u krytých míst v závětří.');
    if (f.ptr != null && f.ptr < -2.5) tips.push('<b>Klesá tlak:</b> před příchodem fronty bývá zvěř neklidná a víc se pase – dobrá příležitost.');
    if (f.rainBefore > 0.5 && f.rain < 0.3) tips.push('<b>Po dešti:</b> zvěř vychází z mokrého lesa na louky a paseky osychat a pást se.');
    if (f.temp < -5) tips.push('<b>Mráz:</b> zvěř šetří síly, chodí kratší dobu a často za tepla kolem poledne. Na sněhu se dobře obeznávají stopy.');
    if (f.temp > 22) tips.push('<b>Teplo:</b> zvěř se drží v chládku a u vody, aktivní je hlavně za šera a v noci.');
  }
  tips.push('Šoulačka: nejlépe za slabého deště nebo po něm, kdy jsou kroky tiché – vždy proti větru.');
  return tips;
}
function openWx() {
  if (route) { route = null; drawRoute(); }
  selected = null; editing = null; viewshed = null; wxOpen = true;
  renderWx(); detailOn(true); if (narrow()) setSheet('half'); compose(); dirty = true;
}
function renderWx() {
  const el = $('#detail'), ll = WX_LL(), now = Date.now(), f = fcAt(now);
  const arr = d => `<span class="warr sm" style="transform:rotate(${(d + 180).toFixed(0)}deg)">↑</span>`;
  const h = windFc?.h || [];
  const pNow = h.length ? h.reduce((p, q) => Math.abs(q[0] - now) < Math.abs(p[0] - now) ? q : p) : null;
  const p3 = h.find(r => Math.abs(r[0] - (now + 3 * 36e5)) < 36e5);
  const ptr = pNow?.[6] && p3?.[6] ? p3[6] - pNow[6] : null;
  const sum = f ? `Vítr od ${DIRNAME[dirOf(f.dir)]} ${num(f.spd)} m/s · ${Math.round(f.temp)} °C${pNow?.[6] ? ` · ${Math.round(pNow[6])} hPa${ptr != null ? (ptr < -1 ? ' ↘' : ptr > 1 ? ' ↗' : ' →') : ''}` : ''}` : 'Předpověď zatím není k dispozici';
  let cards = '';
  if (windFc) for (const w of wxWindows(ll)) {
    const fs = fcSpan(w.a, w.b, ll); if (!fs) continue;
    const r = wxRate(w, fs, ll), stars = '★'.repeat(Math.floor(r.s)) + (r.s % 1 ? '½' : '') ;
    cards += `<div class="wxc r${Math.round(r.s)}"><div class="wxh"><b>${w.n}</b><span>${dayLbl(w.a)} ${hhmm(w.a)}–${hhmm(w.b)}</span></div>
     <div class="wxm">${arr(fs.dir)}<span>od ${dirOf(fs.dir)} ${num(fs.spd)} m/s · ${Math.round(fs.temp)} °C · ☁ ${Math.round(fs.cloud)} %${fs.rain > 0.1 ? ` · ☂ ${num(fs.rain)} mm` : ''}${w.k === 'noc' ? ` · 🌙 ${Math.round(fs.ml * 100)} %` : ''}</span></div>
     <div class="wxr"><span class="st">${stars}</span> ${RATEW(r.s)}</div>
     <ul>${r.why.map(([k, t]) => `<li class="${k === '+' ? 'p' : k === '-' ? 'm' : 'z'}">${esc(t)}</li>`).join('')}</ul></div>`;
  }
  // měsíc dnes v noci
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const mt = ASTRO.moonTimes(d0, ll.lat, ll.lon), d1 = new Date(+d0 + 864e5), mt1 = ASTRO.moonTimes(d1, ll.lat, ll.lon);
  const mi = ASTRO.moonIllum(new Date(+d0 + 22 * 36e5)), st = ASTRO.sunTimes(new Date(+d0 + 12 * 36e5), ll.lat, ll.lon);
  let bars = '';
  for (let t = +st.set; t <= +st.set + 15 * 36e5; t += 36e5) { const r = fcAt(t), v = moonLight(t, r?.cloud, ll); bars += `<i title="${hhmm(t)}: ${Math.round(v * 100)} %" style="height:${Math.max(2, Math.round(v * 34))}px"></i>`; }
  const moon = `<div class="wxmoon"><div><b>${Math.round(mi.fraction * 100)} %</b> · ${moonName(mi.phase)}<br><small>východ ${hm(mt.rise || mt1.rise)} · západ ${hm(mt.set || mt1.set)} · soumrak ${hm(st.dusk)}</small></div>
    <div class="mbars" aria-label="Světlo měsíce po hodinách od západu slunce">${bars}</div><small class="note">Světlo měsíce po hodinách od západu slunce do rána (se započtením oblačnosti).</small></div>`;
  // hodinový pruh
  const rows = h.filter(r => r[0] > now - 36e5).filter((r, i) => i % 2 === 0).slice(0, 20);
  const tbl = rows.length ? `<div class="wxtab">${rows.map(r => `<div><small class="dl">${new Date(r[0]).getHours() < 2 || r === rows[0] ? dayLbl(r[0]) : '&nbsp;'}</small><small>${hhmm(r[0])}</small>${arr(r[1])}<b>${Math.round(r[2])}</b><small>${Math.round(r[3])}°</small><small>${r[5] > 0.1 ? '☂' : r[4] > 70 ? '☁' : r[4] > 30 ? '⛅' : '☀'}</small><small>${moonLight(r[0], r[4], ll) > 0.01 ? '🌙 ' + Math.round(moonLight(r[0], r[4], ll) * 100) : '&nbsp;'}</small></div>`).join('')}</div>` : '';
  const fNow = windFc ? fcSpan(now, now + 6 * 36e5, ll) : null;
  el.innerHTML = `<header style="--hc:#22344f"><h2>Myslivecké počasí</h2><p></p><button class="x" aria-label="Zavřít">×</button></header>
  <div class="body">
   <div class="acts" style="margin:0 0 10px"><button class="btn acc" id="wxWind">${L.vitr ? 'Skrýt vítr na mapě' : 'Ukázat vítr na mapě'}</button></div>
   ${cards ? `<h3 class="wxt">Nejbližší čekané</h3>${cards}` : '<p class="note">Předpověď zatím není k dispozici – načte se při další aktualizaci.</p>'}
   <h3 class="wxt">Měsíc dnes v noci</h3>${moon}
   ${tbl ? `<h3 class="wxt">Po hodinách</h3>${tbl}<p class="note">Šipka ukazuje, kam vítr fouká, číslo je rychlost v m/s. 🌙 = kolik světla dává měsíc.</p>` : ''}
   <h3 class="wxt">Vítr u země</h3>
   <p class="note" style="margin:0 0 6px">Předpověď udává vítr <b>10 m nad zemí</b> jako průměr pro oblast asi 9 × 9 km. Kde se pohybujete vy, je vítr slabší a mění se podle místa. Mapa ho přepočítává podle porostu a terénu – u zařízení v detailu („Vítr tady“), na štítku nahoře pro střed mapy a rychlostí šipek ve vrstvě větru.</p>
   <dl class="kv wxgw">${(() => { if (windSpd == null) return ''; const u = windSpd, r = (k, f) => `<dt>${k}</dt><dd>~${num(u * f)} m/s</dd>`; return r('Louka, 2 m nad zemí', logProf(2, Z0_LOUKA)) + r('Kazatelna 4 m na louce (oči 5,5 m)', logProf(5.5, Z0_LOUKA)) + r('V lese u země', 0.3) + r('Louka těsně za stěnou lesa', logProf(2, Z0_LOUKA) * 0.4) + r('Hřbet / vrchol', logProf(2, Z0_LOUKA) * 1.25) + r('Údolí', logProf(2, Z0_LOUKA) * 0.7); })()}</dl>
   <p class="note">V údolích se vítr u země navíc stáčí podél údolí a při bezvětří převládá termika (večer dolů, ráno nahoru). Nárazy bývají asi o polovinu silnější než průměr.</p>
   <h3 class="wxt">Co dělá zvěř</h3><ul class="wxtips">${wxTips(fNow, ll).map(t => `<li>${t}</li>`).join('')}</ul>
   <p class="note">Hodnocení je orientační podle obecné myslivecké praxe. Předpověď ${esc(windFc?.zdroj || 'MET Norway (yr.no)')} pro střed honitby${windFc?.upd ? `, aktualizováno ${dayLbl(Date.parse(windFc.upd))} ${hhmm(Date.parse(windFc.upd))}` : ''}.</p>
  </div>`;
  el.querySelector('header p').textContent = sum;
  el.querySelector('.x').onclick = closeDetail;
  el.querySelector('#wxWind').onclick = () => { setWindLayer(!L.vitr); if (L.vitr && narrow()) setSheet('peek'); renderWx(); };
}

// ---------- vítr na mapě: proudnice nad terénem ----------
let windFx = null;
function setWindLayer(v) {
  L.vitr = v; store.set('layers', L);
  const cb = $('#ly-vitr'); if (cb) cb.checked = v;
  $('#windBtn')?.setAttribute('aria-pressed', v);
  if (!v && windFx) windFx.obj.visible = false;
  updateWindChip(); dirty = true;
}
function updateWindChip() {
  const c = $('#windChip'); if (!c) return;
  const on = L.vitr && !drv.on;
  c.hidden = !on;
  if (!on) return;
  const tg = fromW(fp.on ? camera.position : controls.target), g = wind != null && windSpd != null && tg.x > 0 && tg.y > 0 && tg.x < SIZE && tg.y < SIZE ? gwTxt(tg.x, tg.y, 2) : null;
  c.innerHTML = wind == null ? 'Vítr: neznám směr' : `<span class="warr sm" style="transform:rotate(${(wind + 180).toFixed(0)}deg)">↑</span> od ${dirOf(wind)}${windSpd != null ? ' · ' + num(windSpd) + ' m/s ve 10 m' : ''}${g ? ` · <b>u země ~${num(g.spd)} m/s</b>` : ''}${windSrc === 'manual' ? ' · ručně' : windAt ? ' · ' + dayLbl(windAt) + ' ' + hhmm(windAt) : ''}`;
}
function buildWindFx() {
  const N = LQ ? 260 : 520;
  const geo = new LineSegmentsGeometry(); geo.setPositions(new Float32Array(N * 18));
  const mat = new LineMaterial({ color: 0xffffff, linewidth: LQ ? 2.2 : 2.6, transparent: true, opacity: 0.8, depthTest: true });
  lineMats.push(mat);
  const obj = new LineSegments2(geo, mat); obj.frustumCulled = false; obj.renderOrder = 8; obj.raycast = () => { }; scene.add(obj);
  const P = Array.from({ length: N }, () => ({ x: 0, y: 0, age: 0, life: 1, j: 0 }));
  windFx = { obj, geo, P, N, pos: new Float32Array(N * 18), t: 0, R: 0 };
}
function respawnP(p, cx, cy, R, first) {
  const a = Math.random() * 6.2832, r = R * Math.sqrt(Math.random());
  p.x = Math.max(20, Math.min(SIZE - 20, cx + Math.cos(a) * r)); p.y = Math.max(20, Math.min(SIZE - 20, cy + Math.sin(a) * r));   // jen nad modelem
  p.life = 2.5 + Math.random() * 2.5; p.age = first ? Math.random() * p.life : 0; p.j = (Math.random() - 0.5) * 0.25;
}
function stepWindFx(dt) {
  if (!L.vitr || wind == null || drv.on) { if (windFx) windFx.obj.visible = false; return false; }
  if (!windFx) buildWindFx();
  const w = windFx; w.obj.visible = true;
  const c = fromW(fp.on ? camera.position : controls.target);
  const dist = fp.on ? 400 : camera.position.distanceTo(controls.target);
  const R = Math.max(120, Math.min(3600, dist * 1.1)), first = Math.abs(R - w.R) > w.R * 0.4 || Math.hypot(c.x - (w.cx ?? 1e9), c.y - (w.cy ?? 1e9)) > R * 0.6;
  w.R = R; w.cx = c.x; w.cy = c.y;
  const to = (wind + 180) * Math.PI / 180, spd = windSpd ?? 3;
  const v = R / 9 * (0.45 + Math.min(spd, 12) / 5), len = R / 22 * (0.6 + Math.min(spd, 12) / 8), lift = fp.on ? 6 : Math.max(8, R / 60);
  for (let i = 0; i < w.N; i++) {
    const p = w.P[i];
    if (first || p.age >= p.life || Math.hypot(p.x - c.x, p.y - c.y) > R * 1.15 || p.x < 0 || p.y < 0 || p.x > SIZE || p.y > SIZE) respawnP(p, c.x, c.y, R, first);
    p.age += dt;
    const a = to + p.j, dx = Math.sin(a), dy = Math.cos(a), gf = gwAt(p.x, p.y);   // vítr u země v tomto místě
    p.x += dx * v * gf * dt; p.y += dy * v * gf * dt;
    const fade = Math.min(1, p.age / 0.6, (p.life - p.age) / 0.6), l = len * Math.max(0.05, fade) * (0.35 + 0.65 * Math.min(1.3, gf));
    const x0 = p.x - dx * l, y0 = p.y - dy * l;
    const g0 = wy(hAt(x0, y0) + Math.max(cAt(x0, y0), 0)) + lift, g1 = wy(hAt(p.x, p.y) + Math.max(cAt(p.x, p.y), 0)) + lift;
    // čárka + hrot šipky ve směru větru
    const o = i * 18, hx = p.x - HALF, hz = HALF - p.y, hl = l * 0.32, set = (k, ax, ay, az, bx, by, bz) => { w.pos.set([ax, ay, az, bx, by, bz], o + k * 6); };
    set(0, x0 - HALF, g0, HALF - y0, hx, g1, hz);
    for (const [k, s] of [[1, 0.5], [2, -0.5]]) { const b = a + Math.PI + s; set(k, hx, g1, hz, hx + Math.sin(b) * hl, g1, hz - Math.cos(b) * hl); }
  }
  w.geo.setPositions(w.pos);
  w.chipT = (w.chipT || 0) + dt; if (w.chipT > 0.5) { w.chipT = 0; updateWindChip(); }
  return true;
}

// ---------- vítr u země: přepočet předpovědi (10 m nad zemí, průměr pro ~9 km) na konkrétní místo ----------
// Činitele: povrch (louka – logaritmický profil, les – vítr pod korunami), závětří za porostem,
// poloha v terénu (hřbet / údolí) a závětří za kopcem proti větru. Orientační odhad.
const Z0_LOUKA = 0.05, Z0_KROVI = 0.3;
const logProf = (z, z0) => Math.log(Math.max(z, z0 * 2) / z0) / Math.log(10 / z0);
function groundWind(x, y, zag = 2, dirFrom = wind, cOver = null) {
  if (dirFrom == null) return null;
  const to = (dirFrom + 180) * Math.PI / 180, ux = Math.sin(to), uy = Math.cos(to);   // kam fouká
  const c = Math.max(0, cOver ?? cAt(x, y)), h0 = hAt(x, y), why = [];
  let f;
  if (c > 6) {   // v porostu: pod korunami zbývá zlomek, nad korunami (vysoká kazatelna) víc
    f = zag >= c ? logProf(zag - c * 0.7 + 1, 1) : 0.25 + 0.35 * Math.min(1, zag / c);
    why.push(zag >= c ? 'nad korunami porostu' : `v porostu (stromy ${Math.round(c)} m) – vítr brzdí koruny`);
  } else {
    f = logProf(zag, c > 1.5 ? Z0_KROVI : Z0_LOUKA);
    why.push(`${c > 1.5 ? 'nízký porost/křoví' : 'volná plocha'}, ${num(zag, 0)} m nad zemí`);
    // závětří za stěnou lesa proti větru: vliv asi do 10× výšky stromů
    let sh = 1;
    for (let d = 10; d <= 260; d += 10) { const H = cAt(x - ux * d, y - uy * d); if (H > 8 && d < 10 * H) { sh = Math.min(sh, 0.3 + 0.7 * d / (10 * H)); break; } }
    if (sh < 0.95) { f *= sh; why.push('závětří za porostem'); }
  }
  // poloha v terénu: hřbet zrychluje, údolí brzdí
  let s = 0; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; s += hAt(x + Math.cos(a) * 250, y + Math.sin(a) * 250); }
  const tpi = h0 - s / 8, tf = Math.max(0.6, Math.min(1.35, 1 + tpi / 80));
  if (tf > 1.08) why.push('vyvýšené místo / hřbet'); else if (tf < 0.92) why.push('údolí nebo terénní deprese');
  // závětří za terénem proti větru
  let ang = 0; for (let d = 40; d <= 500; d += 40) ang = Math.max(ang, Math.atan((hAt(x - ux * d, y - uy * d) - h0) / d));
  const lf = ang > 0.08 ? Math.max(0.45, 1 - (ang - 0.08) * 3) : 1;
  if (lf < 0.95) why.push('závětří za kopcem');
  return { f: Math.max(0.08, Math.min(1.5, f * tf * lf)), why };
}
// mřížka činitelů pro vrstvu větru (počítá se znovu při změně směru)
let gwGrid = null;
function gwAt(x, y) {
  if (wind == null) return 1;
  const key = Math.round(wind / 5);
  if (!gwGrid || gwGrid.key !== key) {
    const S = 40, n = Math.ceil(SIZE / S), a = new Float32Array(n * n).fill(-1);
    gwGrid = { key, S, n, a };
  }
  const g = gwGrid, i = Math.max(0, Math.min(g.n - 1, Math.floor(x / g.S))), j = Math.max(0, Math.min(g.n - 1, Math.floor(y / g.S))), k = j * g.n + i;
  if (g.a[k] < 0) g.a[k] = groundWind((i + 0.5) * g.S, (j + 0.5) * g.S, 2).f;   // líně, jen kde je potřeba
  return g.a[k];
}
const gwTxt = (x, y, zag, cOver = null) => { const g = groundWind(x, y, zag, wind, cOver); if (!g || windSpd == null) return null; return { spd: windSpd * g.f, ...g }; };

// ---------- lexikon: tipy na míru honitbě podle období, času a větru ----------
let lexTopic = null;
const pip = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
let lexLoukyTxt = null;
function lexMeadows() {
  if (lexLoukyTxt) return lexLoukyTxt;
  const names = (VEC.nazvy || []).filter(n => n.k !== 'voda');
  const out = [];
  for (const p of VEC.louka || []) {
    const r = p.c?.[0]; if (!r || r.length < 3) continue;
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f; }
    a /= 2; if (Math.abs(a) < 3e4) continue; cx /= 6 * a; cy /= 6 * a;
    if (boundary && !pip(cx, cy, boundary)) continue;
    let best = null, bd = 1600; for (const n of names) { const d = Math.hypot(n.c[0] - cx, n.c[1] - cy); if (d < bd) { bd = d; best = n; } }
    out.push({ ha: Math.abs(a) / 1e4, n: best?.n });
  }
  out.sort((p, q) => q.ha - p.ha);
  const seen = new Set(), top = [];
  for (const m of out) { const k = m.n || '?'; if (seen.has(k)) continue; seen.add(k); top.push(m); if (top.length >= 4) break; }
  lexLoukyTxt = top.length ? top.map(m => `${m.n || 'louka'} (${Math.round(m.ha)} ha)`).join(', ') : 'louky a paseky v honitbě';
  return lexLoukyTxt;
}
function lexFill(t) {
  const ll = WX_LL(), now = new Date(), st = ASTRO.sunTimes(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), ll.lat, ll.lon), mi = ASTRO.moonIllum(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 22));
  const devs = [...devices.values()];
  const kaz = devs.filter(d => ['kazatelna', 'posed', 'zebrik'].includes(d.typ)), krm = devs.filter(d => ['krmelec', 'zasypnik', 'slaniste', 'vnadiste', 'kaliste', 'napajedlo'].includes(d.typ));
  const nm = a => a.slice(0, 5).map(d => d.nazev || TYPES[d.typ]?.n).join(', ') + (a.length > 5 ? ' …' : '');
  return t.replace(/\{louky\}/g, lexMeadows())
    .replace(/\{kazatelny\}/g, kaz.length ? `${kaz.length} v mapě: ${nm(kaz)}` : 'zatím žádné v mapě')
    .replace(/\{krmeni\}/g, krm.length ? nm(krm) : 'krmelce, slaniště a vnadiště – přidejte je do mapy')
    .replace(/\{vychod\}/g, hm(st.rise)).replace(/\{zapad\}/g, hm(st.set)).replace(/\{soumrak\}/g, hm(st.dusk)).replace(/\{svitani\}/g, hm(st.dawn))
    .replace(/\{mesic\}/g, `${Math.round(mi.fraction * 100)} % (${moonName(mi.phase)})`);
}
const mmdd = d => String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fmtMD = s => { const [m, d] = s.split('-').map(Number); return `${d}. ${m}.`; };
function dobaOpen(od, do_, d = new Date()) { const t = mmdd(d); return od <= do_ ? t >= od && t <= do_ : t >= od || t <= do_; }
// rada ke kazatelně pro daný čas: vítr u země vůči směru výhledu, za bezvětří termika
function standAdvice(d, ms, kind) {
  const t = TYPES[d.typ]; if (!t?.dir || d.typ === 'fotopast' || d.smer == null || d.smer === '') return null;
  const f = windSrc === 'manual' ? (wind != null ? { dir: wind, spd: 3 } : null) : fcAt(ms); if (!f) return null;
  const sm = +d.smer * Math.PI / 180, x = d.loc.x, y = d.loc.y, zag = (+(d.vyska || t.h) || 0) + 1.5;
  const cO = Math.min(...[0, 10, 20, 30].map(r => cAt(x + Math.sin(sm) * r, y + Math.cos(sm) * r)));
  const g = groundWind(x, y, zag, f.dir, cO), spd = f.spd * (g?.f ?? 0.6);
  if (spd < 0.8) {
    const dh = hAt(x + Math.sin(sm) * 90, y + Math.cos(sm) * 90) - hAt(x, y), up = kind === 'rano';
    if (Math.abs(dh) < 3) return { r: 1, t: `skoro bezvětří (~${num(spd)} m/s), rovina – pach se drží u kazatelny` };
    const bad = up ? dh > 0 : dh < 0;   // ráno pach stoupá do svahu, večer a v noci stéká dolů
    return bad ? { r: 0, t: `bezvětří – termika ${up ? 'nese pach do svahu' : 'stéká dolů'} do výhledu` } : { r: 2, t: `bezvětří – termika nese pach ${up ? 'do svahu' : 'dolů'} mimo výhled` };
  }
  const df = Math.abs(angDiff(f.dir * Math.PI / 180, sm)) * 180 / Math.PI;
  const w = `vítr od ${dirOf(f.dir)} ~${num(spd)} m/s`;
  return df <= 60 ? { r: 2, t: `${w} – fouká od výhledu k vám` } : df >= 120 ? { r: 0, t: `${w} – nese pach do výhledu` } : { r: 1, t: `${w} – boční vítr` };
}
function renderLex() {
  const el = $('#lex'); if (!el || !META) return;
  if (lexTopic) {
    const T = TEMATA.find(x => x.id === lexTopic);
    el.innerHTML = `<button class="btn lexback" id="lexBack">‹ Lexikon</button><h2 class="lexh">${T.ico} ${esc(T.n)}</h2>`
      + T.sec.map(s => `<div class="lexcard"><h3>${esc(s.h)}</h3><div class="lexb">${lexFill(s.b)}</div></div>`).join('')
      + `<p class="note">Obecné rady podle myslivecké praxe, upravené pro honitbu Jedlice. Doby lovu vždy ověřte v platné vyhlášce a v plánu mysliveckého hospodaření.</p>`;
    el.querySelector('#lexBack').onclick = () => { lexTopic = null; renderLex(); el.closest('.pane').scrollTop = 0; };
    return;
  }
  const now = new Date(), m = now.getMonth(), ll = WX_LL();
  const chips = DOBY.map(([k, n, , od, dd]) => { const o = dobaOpen(od, dd, now); return `<span class="lchip ${o ? 'on' : ''}">${o ? '✓' : '✗'} ${esc(n)} <small>${od === '01-01' && dd === '12-31' ? 'celoročně' : o ? 'do ' + fmtMD(dd) : 'od ' + fmtMD(od)}</small></span>`; }).join('');
  // nejbližší čekaná a doporučení kazatelen
  let sit = '';
  const w = windFc || windSrc === 'manual' ? wxWindows(ll).find(x => x.b > Date.now()) : null;
  const stands = [...devices.values()].filter(d => TYPES[d.typ]?.dir && d.typ !== 'fotopast');
  if (!stands.length) sit = '<p class="note">Přidejte do mapy kazatelny a posedy se směrem výhledu – tady se pak ukáže, kam se podle větru hodí sednout.</p>';
  else if (!w) sit = '<p class="note">Předpověď větru zatím není – nastavte vítr ručně v Nástrojích → Vítr.</p>';
  else {
    const mid = (w.a + w.b) / 2, rows = stands.map(d => ({ d, a: standAdvice(d, mid, w.k) })).filter(x => x.a).sort((p, q) => q.a.r - p.a.r || (p.d.nazev || '').localeCompare(q.d.nazev || '', 'cs'));
    const noDir = stands.length - rows.length;
    sit = `<p class="lexwhen"><b>${w.n}</b> ${dayLbl(w.a)} ${hhmm(w.a)}–${hhmm(w.b)}</p>`
      + `<div class="lexst">${rows.slice(0, 12).map(({ d, a }) => `<button data-id="${esc(d.id)}" class="r${a.r}"><span class="dot">${a.r === 2 ? '✓' : a.r === 1 ? '~' : '✗'}</span><span><b>${esc(d.nazev || TYPES[d.typ].n)}</b><small>${esc(a.t)}</small></span></button>`).join('')}</div>`
      + (noDir ? `<p class="note">${noDir} ${noDir === 1 ? 'zařízení nemá' : 'zařízení nemají'} vyplněný směr výhledu – doplňte ho v úpravě zařízení.</p>` : '');
  }
  el.innerHTML = `<div class="lexcard"><h3>Kam dnes sednout</h3>${sit}</div>
   <div class="lexcard today"><h3>${now.getDate()}. ${now.getMonth() + 1}. · ${MESICE[m].n}</h3><p>${esc(MESICE[m].t)}</p><div class="lchips">${chips}</div><small class="note">Doby lovu podle vyhl. 245/2002 Sb. – ověřte platné znění.</small></div>
   <h3 class="lext">Témata</h3>
   <div class="lexgrid">${TEMATA.map(T => `<button data-t="${T.id}"><span class="i">${T.ico}</span>${esc(T.n)}</button>`).join('')}<button data-wx="1"><span class="i">🌦️</span>Počasí na čekanou</button></div>
   <details class="lexcal"><summary>Roční kalendář myslivce</summary>${MESICE.map((x, i) => `<div class="${i === m ? 'cur' : ''}"><b>${x.n}</b><p>${esc(x.t)}</p></div>`).join('')}</details>`;
  el.querySelectorAll('.lexgrid button[data-t]').forEach(b => b.onclick = () => { lexTopic = b.dataset.t; renderLex(); el.closest('.pane').scrollTop = 0; });
  el.querySelector('.lexgrid button[data-wx]').onclick = () => { closeSheet(); openWx(); };
  el.querySelectorAll('.lexst button').forEach(b => b.onclick = () => { closeSheet(); select(b.dataset.id, true); });
}
const lexVisible = () => $('#p-lex')?.classList.contains('on');

// ---------- příchod po větru a chůze mimo cesty ----------
// pen(x, y) ≥ 1: jak moc je místo nevhodné pro příchod k cíli – vítr odsud nese pach do prostoru, který se z kazatelny sleduje,
// nebo jde člověk přímo přes výhled před kazatelnou
function makeWindPen(t) {
  if (wind == null) return null;
  const to = (wind + 180) * Math.PI / 180, wx = Math.sin(to), wyy = Math.cos(to);
  const d = t.id && devices.get(t.id);
  const sm = d && TYPES[d.typ]?.dir && d.smer != null && d.smer !== '' ? (+d.smer) * Math.PI / 180 : null;
  const Q = sm != null ? { x: t.x + Math.sin(sm) * 90, y: t.y + Math.cos(sm) * 90 } : { x: t.x, y: t.y };
  const k = windSpd == null ? 1 : Math.max(0.4, Math.min(1.3, windSpd / 3));   // za bezvětří pach stojí, při větru letí daleko
  const pen = (x, y) => {
    const dT = Math.hypot(x - t.x, y - t.y); if (dT > 550) return 1;
    const qx = Q.x - x, qy = Q.y - y, qd = Math.hypot(qx, qy);
    let p = 1;
    if (qd > 5) { const c = (qx * wx + qy * wyy) / qd; if (c > 0.3) p += 6 * k * (c - 0.3) / 0.7 * (1 - dT / 550); }
    if (sm != null && dT > 12 && dT < 200) { const a = Math.atan2(x - t.x, y - t.y); if (Math.abs(angDiff(a, sm)) < 0.75) p += 4 * (1 - dT / 200); }
    return p;
  };
  pen.Q = Q; pen.sm = sm; pen.wx = wx; pen.wy = wyy;
  return pen;
}
let PEN = null;
const QUIET_R = 200;   // m – při tichém příchodu nechat auto aspoň tak daleko   // Map: úsek → násobek času pěšky
function edgePen(pen, t) {
  if (!pen) return null;
  const m = new Map();
  NET.E.forEach((e, i) => {
    let near = false; for (const p of e.pts) if (Math.abs(p[0] - t.x) < 600 && Math.abs(p[1] - t.y) < 600) { near = true; break; }
    if (!near) return;
    let s = 0, n = 0;
    for (let d = 0; d <= e.len; d += 10) { const [x, y] = pointOn(e, d); s += pen(x, y); n++; }
    const f = s / n; if (f > 1.01) m.set(i, f);
  });
  return m;
}
// mřížka 10 m kolem cíle: čas pěšky k cíli i lesem a loukou (sklon, hustota porostu, vítr)
function offroadGrid(t, pen) {
  const R = 900, CS = 10, n = Math.ceil(2 * R / CS) + 1, x0 = t.x - R, y0 = t.y - R, N = n * n;
  const cost = new Float32Array(N), hh = new Float32Array(N), road = new Int8Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = x0 + i * CS, y = y0 + j * CS;
    if (!inside(x, y)) { cost[k] = Infinity; continue; }
    hh[k] = hAt(x, y);
    const sn = nearestRoad(x, y, 4), c = cAt(x, y);
    road[k] = sn && sn.d < RCLS[sn.k].w + 1 ? sn.k : -1;
    const v = road[k] >= 0 ? 5 : c < 1 ? 3.6 : c < 7 ? 1.6 : 3.0;   // km/h po rovině: cesta, louka, mlází, vzrostlý les
    cost[k] = 3.6 / v * (pen ? pen(x, y) : 1);
  }
  const dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), hp = new Heap();
  const ti = Math.round((t.x - x0) / CS), tj = Math.round((t.y - y0) / CS), tk = tj * n + ti;
  dist[tk] = 0; hp.push(0, tk);
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  while (hp.size) {
    const [d, u] = hp.pop(); if (d > dist[u]) continue;
    const ui = u % n, uj = (u - ui) / n;
    for (const [di, dj, f] of NB) {
      const vi = ui + di, vj = uj + dj; if (vi < 0 || vj < 0 || vi >= n || vj >= n) continue;
      const v = vj * n + vi; if (cost[v] === Infinity) continue;
      const L = CS * f, sl = (hh[u] - hh[v]) / L;   // jdu z v do u
      const c = d + L * (cost[u] + cost[v]) / 2 / (Math.exp(-3.5 * Math.abs(sl + 0.05)) / Math.exp(-0.175));
      if (c < dist[v]) { dist[v] = c; prev[v] = u; hp.push(c, v); }
    }
  }
  const cell = (x, y) => { const i = Math.round((x - x0) / CS), j = Math.round((y - y0) / CS); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  return {
    at: (x, y) => { const k = cell(x, y); return k < 0 ? Infinity : dist[k]; },
    path(x, y) {
      let k = cell(x, y); const pts = [[x, y, -1]];
      for (let g = 0; k >= 0 && k !== tk && g < 20000; g++) { k = prev[k]; if (k < 0) break; const i = k % n; pts.push([x0 + i * CS, y0 + (k - i) / n * CS, road[k]]); }
      pts.push([t.x, t.y, -1]);
      // vyhlazení schodů mřížky
      let p = pts;
      for (let it = 0; it < 2; it++) { const q = [p[0]]; for (let j = 0; j < p.length - 1; j++) { const a = p[j], b = p[j + 1]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, b[2]], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, b[2]]); } q.push(p[p.length - 1]); p = q; }
      return p;
    },
    R, x0, y0,
  };
}
// jak dobrý je příchod: podíl posledních 400 m, kdy vítr nese pach do sledovaného prostoru
function windReport(legs, t, pen) {
  if (!pen || wind == null) return null;
  const L = legs[legs.length - 1]; if (L.mode !== 'walk') return null;
  let bad = 0, tot = 0, front = 0;
  for (let j = 1; j < L.pts.length; j++) {
    const [x, y] = L.pts[j], d = L.cum[j] - L.cum[j - 1], dT = Math.hypot(x - t.x, y - t.y);
    if (dT > 400 || dT < 15) continue;
    tot += d;
    const qx = pen.Q.x - x, qy = pen.Q.y - y, qd = Math.hypot(qx, qy) || 1;
    if ((qx * pen.wx + qy * pen.wy) / qd > 0.5) bad += d;
    if (pen.sm != null && dT < 200 && Math.abs(angDiff(Math.atan2(x - t.x, y - t.y), pen.sm)) < 0.75) front += d;
  }
  // fouká od kazatelny do prostoru, který sleduje? (pak se pach odtud nese zvěři pod nos, ať se přijde odkudkoli)
  let standBad = false;
  if (pen.sm != null) standBad = Math.sin(pen.sm) * pen.wx + Math.cos(pen.sm) * pen.wy > 0.6;
  return { bad, tot, front, standBad };
}

// ---------- výhled (viditelnost z místa) ----------
function computeViewshed(d) {
  const R = 600, l = d.loc, eye = (TYPES[d.typ]?.dir ? (+d.vyska || TYPES[d.typ].h) + 1.5 : 1.7);
  const oz = hAt(l.x, l.y) + eye, N = Math.round(2 * R / STEP);
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), im = ctx.createImageData(N, N);
  let vis = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const tx = l.x - R + (i + 0.5) * STEP, ty = l.y + R - (j + 0.5) * STEP;
    const dx = tx - l.x, dy = ty - l.y, D = Math.hypot(dx, dy);
    if (D > R || !inside(tx, ty)) continue;
    const tz = hAt(tx, ty) + 1.0;
    const slope = (tz - oz) / D;
    let ok = true, under = 0;
    const st = STEP * 0.75;
    for (let s = 3; s < D - 2; s += st) {
      const x = l.x + dx * s / D, y = l.y + dy * s / D;
      const g = hAt(x, y), c = s < 9 ? 0 : cAt(x, y), z = oz + slope * s;
      if (z < g) { ok = false; break; }
      if (c > 2.5) {
        const base = c < 9 ? g : g + 0.45 * c;   // mladý porost je hustý až k zemi
        if (z > base && z < g + c) { ok = false; break; }
        if (z <= base && (under += st) > 90) { ok = false; break; }
      }
    }
    const k = (j * N + i) * 4;
    if (ok) { im.data[k] = 255; im.data[k + 1] = 120; im.data[k + 2] = 30; im.data[k + 3] = 115; vis++; }
    else { im.data[k + 3] = 40; }
  }
  ctx.putImageData(im, 0, 0);
  return { id: d.id, cv, x: l.x, y: l.y, R, ha: vis * STEP * STEP / 1e4 };
}

// ---------- databáze ----------
let db = null, assets = null, user = null, canWrite = true, names = {}, SA = null, SAc = null;
const status = (cls, txt) => { const s = $('#status'); s.className = cls; s.querySelector('span').textContent = txt; };
async function initDB() {
  const timer = setTimeout(() => status('off', 'Sdílená data zatím nedostupná'), 10000);
  try {
    if (window.claude) {
      db = await window.claude?.use?.('db');
      user = await window.claude?.use?.('user');
      assets = await window.claude?.use?.('assets');
    } else if (FIREBASE) {   // samostatná verze (GitHub Pages + Firebase)
      status('', 'Přihlašuji…');
      SA = await import('./standalone.js'); SAc = await SA.connect(FIREBASE);
      db = SAc.db; user = SAc.user; assets = SAc.assets;
      wxDirect();
    }
  } catch (e) { console.error(e); db = null; }
  if (!db) { clearTimeout(timer); status('off', 'Bez připojení – zařízení se neukládají'); return; }
  try { const c = await user?.can?.('data.write'); if (c === false) canWrite = false; } catch { }
  refreshWriteUI(); accountUI();
  db.collection('zarizeni').onSnapshot(snap => {
    if (!snap.metadata.fromCache) clearTimeout(timer);
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') removeDevice(ch.doc.id);
      else upsertDevice(ch.doc.id, ch.doc.data());
    }
    status('on', `Sdíleno · ${devices.size} ${devices.size === 1 ? 'zařízení' : 'zařízení'}`);
    if (treeQueue.length) { refreshTreesNear(treeQueue); treeQueue = []; }
    renderList(); compose(); dirty = true; if (lexVisible()) renderLex();
    if (selected && devices.get(selected) && !editing && !route) renderDetail();
    restoreSelection();
  }, err => { clearTimeout(timer); status('off', 'Sdílená data nejsou dostupná'); });
  db.doc('nastaveni/vitr').onSnapshot(s => {
    const d = s.exists ? s.data() : null;
    if (d && Array.isArray(d.h) && d.h.length && (!windFc || String(d.upd) >= String(windFc.upd))) windFc = d;
    applyWind();
  }, () => { });
  db.collection('zavory').onSnapshot(snap => {
    for (const ch of snap.docChanges()) { if (ch.type === 'removed') removeBarrier(ch.doc.id); else upsertBarrier(ch.doc.id, ch.doc.data()); }
    updateBlocked();
  }, () => { });
  db.doc('nastaveni/hranice').onSnapshot(s => {
    const d = s.exists ? s.data() : null;
    ownBoundary = d && Array.isArray(d.pts) ? (d.crs ? d.pts.map(([x, y]) => [x - META.x0, y - META.y0]) : d.pts) : null;
    pickBoundary(); boundaryInfo(); compose();
  }, () => { });
}
function refreshWriteUI() {
  for (const el of [$('#addBtn'), $('#mAdd'), $('#bDraw')]) el.hidden = !canWrite || !db;
  if (!canWrite) status('on', 'Jen pro čtení');
}
// ---------- samostatná verze: počasí přímo z MET Norway, účet, členové, záloha ----------
async function wxDirect() {
  const take = d => { if (d?.h?.length && (!windFc || String(d.upd) >= String(windFc.upd))) { windFc = d; applyWind(); } };
  take(store.get('wxfc', null));
  const get = async () => {
    try {
      const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=48.748&lon=14.795&altitude=700`);
      if (!r.ok) return;
      const pr = (await r.json()).properties, rows = [];
      for (const t of pr.timeseries) {
        const i = t.data.instant.details, n1 = t.data.next_1_hours?.details || {};
        if (i.wind_speed == null || i.wind_from_direction == null) continue;
        rows.push([Date.parse(t.time), Math.round(i.wind_from_direction), +i.wind_speed.toFixed(1), +(i.air_temperature ?? 0).toFixed(1), Math.round(i.cloud_area_fraction ?? 0), n1.precipitation_amount ?? null, +(i.air_pressure_at_sea_level ?? 0).toFixed(1), Math.round(i.relative_humidity ?? 0)]);
      }
      const d = { upd: pr.meta.updated_at, zdroj: 'MET Norway (yr.no)', h: rows.filter(x => x[0] - rows[0][0] <= 60 * 36e5) };
      store.set('wxfc', d); take(d);
    } catch { }
  };
  get(); setInterval(get, 45 * 6e4);
}
async function backupExport() {
  const out = { verze: 1, t: Date.now(), zarizeni: {}, denik: {}, zavory: {}, hranice: null, fotky: {} };
  for (const c of ['zarizeni', 'denik', 'zavory']) { const s = await db.collection(c).get(); for (const d of s.docs) out[c][d.id] = d.data(); }
  try { const h = await db.doc('nastaveni/hranice').get(); out.hranice = h.exists ? h.data() : null; } catch { }
  for (const z of Object.values(out.zarizeni)) for (const pid of z.fotky || []) {
    try {
      if (SA) out.fotky[pid] = await SA.photoUrl(pid);
      else { const b = await (await fetch('/_blob/' + pid)).blob(); out.fotky[pid] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); }
    } catch { }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
  a.download = `honitba-jedlice-zaloha-${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
}
async function backupImport(file) {
  const d = JSON.parse(await file.text()); let n = 0;
  const idMap = {};
  for (const [pid, url] of Object.entries(d.fotky || {})) { if (!url) continue; const r = await db.collection('fotky').add({ d: url, t: Date.now() }); idMap[pid] = r.id; }
  for (const [id, z] of Object.entries(d.zarizeni || {})) { await db.doc('zarizeni/' + id).set({ ...z, fotky: (z.fotky || []).map(p => idMap[p]).filter(Boolean) }); n++; }
  for (const [id, x] of Object.entries(d.denik || {})) await db.doc('denik/' + id).set(x);
  for (const [id, x] of Object.entries(d.zavory || {})) await db.doc('zavory/' + id).set(x);
  if (d.hranice) await db.doc('nastaveni/hranice').set(d.hranice);
  return n;
}
function accountUI() {
  const el = $('#acct'); if (!el) return;
  const admin = SAc?.role === 'admin', ROLE = { admin: 'správce', edit: 'může upravovat', read: 'jen prohlíží' };
  el.innerHTML = (SAc ? `<div class="kv"><span>Účet</span><b>${esc(SAc.email)}</b><span>Oprávnění</span><b>${ROLE[SAc.role] || SAc.role}</b></div>
    <div class="row" style="margin-top:8px"><button class="btn small" id="aOut">Odhlásit</button></div>` : '')
    + `<div class="row" style="margin-top:8px"><button class="btn small" id="aExp">Stáhnout zálohu dat</button>${admin ? '<label class="btn small" style="display:inline-flex;align-items:center">Nahrát zálohu<input type="file" id="aImp" accept=".json,application/json" hidden></label>' : ''}</div>`
    + (admin ? `<div id="rqBox"></div><div class="sec">Členové</div><div id="mList" class="note">Načítám…</div>
      <div class="row" style="margin-top:8px"><input type="text" id="mMail" style="flex:1 1 100%" placeholder="e-mail nového člena" inputmode="email" autocapitalize="off"><select id="mRole" style="flex:1;width:auto"><option value="edit">upravuje</option><option value="read">jen prohlíží</option><option value="admin">správce</option></select><button class="btn" id="mAddM">Přidat</button></div>
      <p class="note">Člen si v aplikaci založí účet se stejným e-mailem a hned uvidí mapu.</p>` : '')
    + `<p class="note" style="opacity:.6;margin-top:10px">Displej: ${esc(JSON.stringify(window.__disp || {}))}</p>`;
  el.querySelector('#aOut')?.addEventListener('click', () => SAc.signOut());
  el.querySelector('#aExp').onclick = async e => { const b = e.target; b.disabled = true; b.textContent = 'Připravuji…'; try { await backupExport(); } catch (err) { alertMsg(err); } b.disabled = false; b.textContent = 'Stáhnout zálohu dat'; };
  el.querySelector('#aImp')?.addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = await backupImport(f); modal(`<p>Nahráno ${n} zařízení i s deníkem, závorami a hranicí.</p><button class="btn" data-close>OK</button>`); } catch (err) { alertMsg(err); }
  });
  if (!admin) return;
  SA.members.requests().then(rq => { if (rq.length) modal(`<p><b>${rq.length === 1 ? 'Jeden člověk čeká' : rq.length + ' lidé čekají'} na schválení přístupu k mapě.</b></p><div class="row"><button class="btn acc" id="rqGo">Zobrazit</button><button class="btn" data-close>Později</button></div>`, m => m.querySelector('#rqGo').onclick = () => { closeModal(); showPane('p-nas'); $('#side').classList.add('open'); navState(); setTimeout(() => $('#rqBox').scrollIntoView({ block: 'start' }), 350); }); }).catch(() => { });
  const draw = async () => {
    const rq = await SA.members.requests().catch(() => []);
    $('#rqBox').innerHTML = rq.length ? `<div class="sec">Čekají na schválení (${rq.length})</div><ul style="list-style:none;margin:0;padding:0">${rq.map(r => `<li class="lay" style="grid-template-columns:1fr auto auto"><span><b>${esc(r.name || '')}</b><br><small class="note">${esc(r.email)}</small></span><button class="btn small" data-ok="${esc(r.email)}">Schválit</button><button class="btn small danger" data-no="${esc(r.email)}">Zamítnout</button></li>`).join('')}</ul><p class="note">Schválený člen může upravovat. Oprávnění změníš níž v seznamu členů.</p>` : '';
    for (const b of $('#rqBox').querySelectorAll('[data-ok]')) b.onclick = async () => { await SA.members.approve(b.dataset.ok, 'edit').catch(alertMsg); draw(); };
    for (const b of $('#rqBox').querySelectorAll('[data-no]')) b.onclick = async () => { await SA.members.reject(b.dataset.no).catch(alertMsg); draw(); };
    const ms = await SA.members.list().catch(() => []);
    $('#mList').innerHTML = `<ul id="mUl" style="list-style:none;margin:0;padding:0">${ms.map(m => `<li class="lay" style="grid-template-columns:1fr auto auto"><span style="overflow-wrap:anywhere;font-size:15px">${esc(m.email)}</span>${m.email === SAc.email ? `<small class="note">${ROLE[m.role]}</small><span></span>` : `<select data-role="${esc(m.email)}" style="width:auto;min-height:36px;font-size:14px">${Object.entries(ROLE).map(([k, n]) => `<option value="${k}" ${k === m.role ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn small danger" data-rm="${esc(m.email)}">Odebrat</button>`}</li>`).join('')}</ul>`;
    for (const sl of $('#mList').querySelectorAll('[data-role]')) sl.onchange = async () => { await SA.members.set(sl.dataset.role, sl.value).catch(alertMsg); draw(); };
    for (const b of $('#mList').querySelectorAll('[data-rm]')) b.onclick = async () => { await SA.members.remove(b.dataset.rm).catch(alertMsg); draw(); };
  };
  el.querySelector('#mAddM').onclick = async () => {
    const m = $('#mMail').value.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(m)) return;
    try { await SA.members.set(m, $('#mRole').value); $('#mMail').value = ''; draw(); } catch (err) { alertMsg(err); }
  };
  draw();
}
async function nameOf(ids) {
  const need = ids.filter(i => i && !(i in names));
  if (need.length && user?.profiles) { try { const ps = await user.profiles(need); for (const i of need) names[i] = ps?.[i]?.name || ''; } catch { } }
  return names;
}

// ---------- seznam ----------
let filt = new Set(store.get('filt', [])), query = '';
function renderFilters() {
  const used = new Set([...devices.values()].map(d => d.typ));
  $('#filters').innerHTML = Object.entries(TYPES).filter(([k]) => used.has(k)).map(([k, t]) =>
    `<button class="chip" data-k="${k}" aria-pressed="${filt.has(k)}"><span class="dot" style="background:${t.c}"></span>${t.n}</button>`).join('');
}
$('#filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const k = b.dataset.k; filt.has(k) ? filt.delete(k) : filt.add(k); store.set('filt', [...filt]); renderList();
});
$('#q').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); renderList(); });
function visibleDevices() {
  return [...devices.values()].filter(d => (!filt.size || filt.has(d.typ)) && (!query || `${d.nazev} ${d.pozn} ${TYPES[d.typ]?.n}`.toLowerCase().includes(query)))
    .sort((a, b) => (Object.keys(TYPES).indexOf(a.typ) - Object.keys(TYPES).indexOf(b.typ)) || String(a.nazev).localeCompare(String(b.nazev), 'cs'));
}
function renderList() {
  renderFilters();
  const arr = visibleDevices();
  for (const d of devices.values()) d.obj.visible = !filt.size || filt.has(d.typ);
  const norm = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = norm($('#q').value.trim());
  const places = q.length >= 2 ? (VEC.nazvy || []).filter(n => norm(n.n).includes(q)).slice(0, 8) : [];
  const placeHtml = places.length ? `<li class="lhead">Místa na mapě</li>` + places.map(n => `<li><button data-place="${n.c[0]},${n.c[1]}"><span class="dot" style="background:#7d8a80;width:16px;height:16px"></span><span><span class="t">${esc(n.n)}</span><br><span class="s">${esc(PLACE_KIND[n.k] || 'místo')}</span></span></button></li>`).join('') : '';
  if (!devices.size) {
    if (placeHtml) { $('#list').innerHTML = placeHtml; return; }
    $('#list').innerHTML = `<li class="empty">${db ? (canWrite ? 'Zatím tu nic není. Přidej první kazatelnu nebo fotopast tlačítkem výše – pak klikni do mapy, kde stojí.' : 'Zatím tu nejsou žádná zařízení.') : 'Zařízení se načítají ze sdílené databáze…'}</li>`;
    return;
  }
  $('#list').innerHTML = arr.map(d => {
    const t = TYPES[d.typ] || TYPES.jine, st = d.stav && d.stav !== 'ok' ? `<span class="badge ${STATE_CLS[d.stav] || ''}">${esc(STATES[d.stav] || d.stav)}</span>` : '';
    return `<li><button data-id="${esc(d.id)}"><span class="dot" style="background:${t.c};width:16px;height:16px"></span><span><span class="t">${esc(d.nazev || t.n)}</span><br><span class="s">${esc(t.n)}${d.kontrola ? ' · kontrola ' + esc(fmtDate(d.kontrola)) : ''}</span></span>${st}</button></li>`;
  }).join('') + placeHtml || '<li class="empty">Nic neodpovídá filtru.</li>';
}
const PLACE_KIND = { obec: 'obec, osada', voda: 'vodní tok, rybník', teren: 'terénní tvar', misto: 'pomístní název', cesta: 'cesta', sakral: 'kříž, kaple' };
$('#list').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]'); if (b) { select(b.dataset.id, true); if (isMobile) closeSheet(); return; }
  const p = e.target.closest('button[data-place]');
  if (p) { const [x, y] = p.dataset.place.split(',').map(Number); closeDetail(); flyTo(x, y, 650, 0.95); if (isMobile) closeSheet(); }
});
$('#copyCsv').onclick = async () => {
  const rows = [['Typ', 'Název', 'Stav', 'Výška (m)', 'Směr (°)', 'Šířka', 'Délka', 'Poslední kontrola', 'Poznámka']];
  for (const d of visibleDevices()) { const ll = toWGS(d.loc.x, d.loc.y); rows.push([TYPES[d.typ]?.n, d.nazev, STATES[d.stav] || '', d.vyska ?? '', d.smer ?? '', ll.lat.toFixed(6), ll.lon.toFixed(6), d.kontrola || '', (d.pozn || '').replace(/\s+/g, ' ')]); }
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
  try { await navigator.clipboard.writeText(csv); $('#copyCsv').textContent = 'Zkopírováno ✓'; } catch { $('#copyCsv').textContent = 'Kopírování nepovoleno'; }
  setTimeout(() => $('#copyCsv').textContent = 'Kopírovat seznam (CSV)', 2000);
};
addEventListener('claude:export', e => e.detail?.setRows?.('#list', visibleDevices().map(d => { const ll = toWGS(d.loc.x, d.loc.y); return { Typ: TYPES[d.typ]?.n, Název: d.nazev || '', Stav: STATES[d.stav] || '', 'Výška (m)': String(d.vyska ?? ''), Souřadnice: fmtLL(ll), 'Poslední kontrola': d.kontrola || '', Poznámka: d.pozn || '' }; })));

// ---------- detail ----------
let editing = null, logUnsub = null, logs = [];
function select(id, fly) {
  if (route) { route = null; drawRoute(); }
  selected = id; editing = null; wxOpen = false; if (sheet === 'peek') setSheet('half');
  const d = devices.get(id); if (!d) return;
  if (viewshed && viewshed.id !== id) viewshed = null;
  if (fly) flyTo(d.loc.x, d.loc.y, 260, 1.05);
  subscribeLog(id);
  renderDetail(); compose(); dirty = true;
}
function closeDetail() {
  if (route) { route = null; drawRoute(); }
  wxOpen = false; selected = null; editing = null; viewshed = null; detailOn(false);
  logUnsub?.(); logUnsub = null; compose(); dirty = true;
}
function subscribeLog(id) {
  logUnsub?.(); logUnsub = null; logs = [];
  if (!db) return;
  logUnsub = db.collection('denik').where('zid', '==', id).onSnapshot(s => {
    logs = s.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => b.t - a.t).slice(0, 50);
    if (selected === id && !editing) renderLog();
  }, () => { });
}
function renderDetail() {
  if (route) return renderRoute();
  if (wxOpen) return renderWx();
  const d = devices.get(selected); if (!d) return closeDetail();
  if (editing) return renderForm();
  const t = TYPES[d.typ] || TYPES.jine, ll = toWGS(d.loc.x, d.loc.y), alt = hAt(d.loc.x, d.loc.y), por = cAt(d.loc.x, d.loc.y);
  const el = $('#detail');
  el.innerHTML = `<header style="--hc:${t.c}"><h2></h2><p>${esc(t.n)} · ${Math.round(alt)} m n. m.</p><button class="x" aria-label="Zavřít">×</button></header>
  <div class="body">
   <dl class="kv">
    <dt>Stav</dt><dd>${esc(STATES[d.stav] || 'neuveden')}</dd>
    ${t.dir || d.vyska ? `<dt>Výška</dt><dd>${esc(d.vyska || t.h)} m</dd>` : ''}
    ${d.smer !== '' && d.smer != null ? `<dt>Směr</dt><dd>${esc(d.smer)}° (${dirOf(+d.smer)})</dd>` : ''}
    ${d.postaveno ? `<dt>Postaveno</dt><dd>${esc(fmtDate(d.postaveno))}</dd>` : ''}
    ${d.kontrola ? `<dt>Kontrola</dt><dd>${esc(fmtDate(d.kontrola))}</dd>` : ''}
    <dt>Poloha</dt><dd>${esc(fmtLL(ll))}</dd>
    <dt>Porost</dt><dd>${por > 2 ? 'v porostu, stromy kolem ' + Math.round(por) + ' m' : 'volná plocha'}</dd>
    ${(() => { const zag = (+(d.vyska || (t.dir ? t.h : 0)) || 0) + 1.5, sm = t.dir && d.smer != null && d.smer !== '' ? +d.smer * Math.PI / 180 : null, cO = sm != null ? Math.min(...[0, 10, 20, 30].map(r => cAt(d.loc.x + Math.sin(sm) * r, d.loc.y + Math.cos(sm) * r))) : null, g = gwTxt(d.loc.x, d.loc.y, zag, cO); if (!g) return ''; return `<dt>Vítr tady</dt><dd><b>~${num(g.spd)} m/s</b> v ${num(zag, 1)} m nad zemí (${Math.round(g.f * 100)} % předpovědi pro 10 m)<br><small class="note">${esc(g.why.join(', '))}</small></dd>`; })()}
   </dl>
   ${d.pozn ? `<p style="white-space:pre-wrap;margin:6px 0 10px" id="dpozn"></p>` : ''}
   <div class="photos" id="dph"></div>
   <div class="acts">
    <button class="btn small" id="aVs" aria-pressed="${viewshed?.id === d.id}">Výhled odsud</button>
    <button class="btn small" id="aFp">Pohled z místa</button>
    <button class="btn small" id="aRt">Cesta sem</button>
    <a class="btn small" style="text-decoration:none;display:grid;place-items:center" target="_blank" rel="noopener" href="https://mapy.cz/turisticka?source=coor&id=${ll.lon.toFixed(6)}%2C${ll.lat.toFixed(6)}&x=${ll.lon.toFixed(6)}&y=${ll.lat.toFixed(6)}&z=17">Navigovat (Mapy.cz)</a>
    <button class="btn small" id="aCp">Kopírovat GPS</button>
   </div>
   <div id="vsinfo"></div>
   ${wind != null ? `<p class="note">Vítr od ${DIRNAME[dirOf(wind)]}: pach se odsud nese na ${dirOf(wind + 180)} (fialová výseč). Zvěř na té straně tě může navětřit – přicházej proti větru.</p>` : ''}
   ${canWrite && db ? `<div class="row" style="margin:6px 0 4px"><button class="btn small" id="aEd">Upravit</button><button class="btn small" id="aMv">Přesunout</button><button class="btn small" id="aOk">Zkontrolováno dnes</button></div>` : ''}
   <div class="sec">Deník</div>
   ${canWrite && db ? `<div class="row"><input type="text" id="logIn" placeholder="Záznam – oprava, pozorování, úlovek…" aria-label="Nový záznam"><button class="btn small" id="logAdd">Přidat</button></div>` : ''}
   <ul class="log" id="logList"></ul>
   ${canWrite && db ? `<button class="btn small ghost danger" id="aDel" style="margin-top:10px">Smazat zařízení</button>` : ''}
  </div>`;
  el.querySelector('h2').textContent = d.nazev || t.n;
  if (d.pozn) el.querySelector('#dpozn').textContent = d.pozn;
  detailOn(true);
  el.querySelector('.x').onclick = closeDetail;
  const ph = el.querySelector('#dph');
  for (const pid of (d.fotky || []).slice(0, 12)) {
    if (!/^[\w-]+$/.test(pid)) continue;
    const im = document.createElement('img'); setPhoto(im, pid); im.alt = 'Fotka zařízení'; im.loading = 'lazy';
    im.onclick = () => modal(`<img alt="Fotka"><div class="row" style="margin-top:10px"><button class="btn" data-close>Zavřít</button></div>`, m => setPhoto(m.querySelector('img'), pid));
    ph.appendChild(im);
  }
  el.querySelector('#aVs').onclick = () => {
    if (viewshed?.id === d.id) viewshed = null; else viewshed = computeViewshed(d);
    renderDetail(); compose();
  };
  if (viewshed?.id === d.id) el.querySelector('#vsinfo').textContent = `Z výšky ${String((TYPES[d.typ]?.dir ? (+d.vyska || t.h) : 0) + 1.5).replace('.', ',')} m je do 600 m vidět na ${viewshed.ha.toFixed(1).replace('.', ',')} ha (oranžově). Výhled zastaví terén, koruny stromů a mladé husté porosty; pod korunami vzrostlého lesa je vidět asi 90 m mezi kmeny.`;
  el.querySelector('#aFp').onclick = () => enterFP(d);
  el.querySelector('#aRt').onclick = () => openRoute({ x: d.loc.x, y: d.loc.y, name: d.nazev || t.n, id: d.id });
  el.querySelector('#aCp').onclick = async e => { try { await navigator.clipboard.writeText(fmtLL(ll)); e.target.textContent = 'Zkopírováno ✓'; } catch { e.target.textContent = fmtLL(ll); } };
  if (canWrite && db) {
    el.querySelector('#aEd').onclick = () => { editing = { ...stripDev(d) }; renderForm(); };
    el.querySelector('#aMv').onclick = () => startMode('move', d.id);
    el.querySelector('#aOk').onclick = async () => { await saveDev(d.id, { ...stripDev(d), kontrola: today() }); };
    el.querySelector('#aDel').onclick = () => modal(`<h2 style="font-size:24px">Smazat „${esc(d.nazev || t.n)}“?</h2><p>Zmizí pro všechny členy. Záznamy v deníku zůstanou uložené.</p><div class="row"><button class="btn danger" id="mYes">Smazat</button><button class="btn" data-close>Zrušit</button></div>`, m => {
      m.querySelector('#mYes').onclick = async () => { try { await db.doc('zarizeni/' + d.id).delete(); } catch (e) { alertMsg(e); } closeModal(); };
    });
    const li = el.querySelector('#logIn');
    const addLog = async () => {
      const text = li.value.trim(); if (!text) return;
      li.disabled = true;
      try { await db.collection('denik').add({ zid: d.id, t: Date.now(), datum: today(), text: text.slice(0, 2000), autor: await myId() }); li.value = ''; } catch (e) { alertMsg(e); }
      li.disabled = false; li.focus();
    };
    el.querySelector('#logAdd').onclick = addLog;
    li.addEventListener('keydown', e => { if (e.key === 'Enter') addLog(); });
  }
  renderLog();
}
async function renderLog() {
  const ul = $('#logList'); if (!ul) return;
  await nameOf(logs.map(l => l.autor));
  ul.innerHTML = '';
  if (!logs.length) { ul.innerHTML = '<li class="note" style="border:0;padding-left:0">Zatím žádné záznamy.</li>'; return; }
  for (const l of logs) {
    const li = document.createElement('li');
    const sm = document.createElement('small'); sm.textContent = `${fmtDate(l.datum)}${names[l.autor] ? ' · ' + names[l.autor] : ''}`;
    const p = document.createElement('div'); p.textContent = l.text;
    li.append(sm, p); ul.appendChild(li);
  }
}
let _me;
function setPhoto(img, pid) { if (SA) SA.photoUrl(pid).then(u => { img.src = u; }); else img.src = '/_blob/' + pid; }
async function myId() { if (_me === undefined) { try { _me = await user?.id?.() ?? null; } catch { _me = null; } } return _me; }
function stripDev(d) { const { id, loc, obj, pin, _w, _c, ...rest } = d; return rest; }
async function saveDev(id, data) {
  data.upraveno = Date.now(); data.upravil = await myId();
  try {
    if (id) await db.doc('zarizeni/' + id).set(data);
    else { const r = await db.collection('zarizeni').add(data); return r.id; }
  } catch (e) { alertMsg(e); throw e; }
  return id;
}
function alertMsg(e) {
  if (e?.code === 'permission-denied') e = { code: 'invalid_argument' };
  const m = e?.code === 'quota_exceeded' ? 'Databáze je plná – smaž staré fotky nebo zařízení.' : e?.code === 'invalid_argument' ? 'Nemáš oprávnění k úpravám. Požádej správce mapy, ať tě pozve jako editora.' : 'Uložení se nepovedlo, zkus to znovu.';
  modal(`<p>${esc(m)}</p><button class="btn" data-close>OK</button>`);
  if (e?.code === 'invalid_argument') { canWrite = false; refreshWriteUI(); }
}

// formulář
function renderForm() {
  const f = editing, el = $('#detail'), isNew = !f._id && !selected;
  const t = TYPES[f.typ] || TYPES.jine;
  el.innerHTML = `<header style="--hc:${t.c}"><h2>${isNew ? 'Nové zařízení' : 'Upravit'}</h2><p>${esc(fmtLL(toWGS(f._x, f._y)))}</p><button class="x" aria-label="Zavřít">×</button></header>
  <form class="body" id="frm">
   <label class="f">Typ<select id="fTyp">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === f.typ ? 'selected' : ''}>${v.n}</option>`).join('')}</select></label>
   <label class="f">Název<input type="text" id="fNaz" maxlength="80" placeholder="např. Kazatelna U Černého kříže"></label>
   <div class="row" style="flex-wrap:nowrap">
    <label class="f" style="flex:1">Výška (m)<input type="number" id="fVys" min="0" max="20" step="0.5"></label>
    <label class="f" style="flex:1" ${t.dir ? '' : 'hidden'}>Směr výhledu (°)<input type="number" id="fSm" min="0" max="359" step="5" placeholder="0 = sever"></label>
   </div>
   <label class="f">Stav<select id="fSt">${Object.entries(STATES).map(([k, v]) => `<option value="${k}" ${k === (f.stav || 'ok') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
   <div class="row" style="flex-wrap:nowrap">
    <label class="f" style="flex:1">Postaveno<input type="date" id="fPos"></label>
    <label class="f" style="flex:1">Poslední kontrola<input type="date" id="fKon"></label>
   </div>
   <label class="f">Poznámka<textarea id="fPoz" maxlength="3000" placeholder="Stav žebříku, odkud přicházet, co je vidět…"></textarea></label>
   ${assets ? `<label class="f">Fotky<input type="file" id="fFot" accept="image/*" multiple></label><div class="photos" id="fPh"></div>` : ''}
   <div class="row" style="margin-top:14px"><button class="btn acc" type="submit" id="fSave">Uložit</button><button class="btn" type="button" id="fCancel">Zrušit</button></div>
  </form>`;
  detailOn(true);
  const v = (id, val) => { const i = el.querySelector(id); if (i && val != null) i.value = val; };
  v('#fNaz', f.nazev); v('#fVys', f.vyska ?? TYPES[f.typ]?.h ?? ''); v('#fSm', f.smer ?? ''); v('#fPos', f.postaveno); v('#fKon', f.kontrola); v('#fPoz', f.pozn);
  const sync = () => {
    f.typ = el.querySelector('#fTyp').value; f.nazev = el.querySelector('#fNaz').value.trim();
    const vy = el.querySelector('#fVys').value; f.vyska = vy === '' ? null : +vy;
    const sm = el.querySelector('#fSm').value; f.smer = sm === '' ? null : ((+sm % 360) + 360) % 360;
    f.stav = el.querySelector('#fSt').value; f.postaveno = el.querySelector('#fPos').value || null; f.kontrola = el.querySelector('#fKon').value || null;
    f.pozn = el.querySelector('#fPoz').value;
    updatePreview();
  };
  const typAtRender = f.typ;
  el.querySelector('#fTyp').onchange = () => { sync(); if (f.vyska == null || f.vyska === TYPES[typAtRender]?.h) f.vyska = TYPES[f.typ].h; renderForm(); };
  el.querySelector('#frm').addEventListener('input', sync);
  const drawPh = () => {
    const box = el.querySelector('#fPh'); if (!box) return; box.innerHTML = '';
    (f.fotky || []).forEach((pid, i) => {
      const w = document.createElement('div'); w.style.position = 'relative';
      const im = document.createElement('img'); setPhoto(im, pid); im.alt = 'Fotka';
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.className = 'btn small'; x.style.cssText = 'position:absolute;right:2px;top:2px;min-height:28px;padding:0 8px';
      x.onclick = () => { f.fotky.splice(i, 1); drawPh(); };
      w.append(im, x); box.appendChild(w);
    });
  };
  drawPh();
  el.querySelector('#fFot')?.addEventListener('change', async e => {
    const files = [...e.target.files].slice(0, 6);
    for (const file of files) {
      try { const blob = await shrink(file); const r = await assets.upload(blob); (f.fotky ||= []).push(r.id); drawPh(); }
      catch (err) { modal(`<p>Fotku se nepodařilo nahrát: ${esc(err?.message || '')}</p><button class="btn" data-close>OK</button>`); }
    }
    e.target.value = '';
  });
  el.querySelector('.x').onclick = cancelForm;
  el.querySelector('#fCancel').onclick = cancelForm;
  el.querySelector('#frm').addEventListener('submit', async e => {
    e.preventDefault(); sync();
    const btn = el.querySelector('#fSave'); btn.disabled = true; btn.textContent = 'Ukládám…';
    const ll = toWGS(f._x, f._y);
    const data = { typ: f.typ, nazev: f.nazev || '', vyska: f.vyska, smer: TYPES[f.typ].dir ? f.smer : null, stav: f.stav || 'ok', postaveno: f.postaveno || null, kontrola: f.kontrola || null, pozn: f.pozn || '', fotky: f.fotky || [], sx: +(f._x + META.x0).toFixed(2), sy: +(f._y + META.y0).toFixed(2), lat: +ll.lat.toFixed(7), lon: +ll.lon.toFixed(7) };
    if (f.vytvoril) { data.vytvoril = f.vytvoril; data.vytvoreno = f.vytvoreno; } else { data.vytvoril = await myId(); data.vytvoreno = Date.now(); }
    try {
      const id = await saveDev(selected, data);
      editing = null; removePreview(); selected = id; subscribeLog(id);
      if (devices.has(id)) renderDetail(); else detailOn(false);
    } catch { btn.disabled = false; btn.textContent = 'Uložit'; }
  });
  updatePreview();
}
function cancelForm() { editing = null; removePreview(); if (selected && devices.get(selected)) renderDetail(); else closeDetail(); }
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84));
}
let preview = null;
function updatePreview() {
  if (!editing) return;
  removePreview();
  const f = editing, d = { typ: f.typ, vyska: f.vyska, smer: f.smer, loc: { x: f._x, y: f._y } };
  preview = makeModel(d); d.obj = preview; placeDevice(d); scene.add(preview);
  // původní model skrýt při úpravě
  if (selected && devices.get(selected)) devices.get(selected).obj.visible = false;
  dirty = true;
}
function removePreview() {
  if (preview) { scene.remove(preview); preview = null; }
  for (const d of devices.values()) d.obj.visible = !filt.size || filt.has(d.typ);
  dirty = true;
}

// ---------- režimy klikání ----------
let mode = null, modeArg = null, gotoMark = null;
function startMode(m, arg) {
  mode = m; modeArg = arg;
  const hint = $('#hint'), txt = $('#hintTxt'), btns = $('#hintBtns');
  btns.innerHTML = '';
  const add = (label, fn, acc) => { const b = document.createElement('button'); b.className = 'btn' + (acc ? ' acc' : ''); b.textContent = label; b.onclick = fn; btns.appendChild(b); };
  if (m === 'add') { txt.textContent = 'Klikni do mapy, kde zařízení stojí.'; add('Zrušit', endMode); }
  if (m === 'move') { txt.textContent = 'Klikni na nové místo.'; add('Zrušit', endMode); }
  if (m === 'routeFrom') { txt.textContent = 'Klikni, odkud vyrážíš.'; add('Zrušit', () => { endMode(); renderRoute(); }); }
  if (m === 'drivePick') { txt.textContent = arg === 'car' ? 'Klikni, kde chceš nasednout – auto se postaví na nejbližší cestu.' : 'Klikni, odkud chceš jít.'; add('Zrušit', endMode); }
  if (m === 'barrier') { txt.textContent = 'Klikni na cestu, kde je závora nebo neprůjezdný úsek.'; add('Hotovo', endMode); }
  if (m === 'measure') { draftPoly = { kind: 'measure', pts: [] }; txt.textContent = 'Klikej body trasy.'; add('Zpět', undoPt); add('Hotovo', endMode, true); }
  if (m === 'boundary') { draftPoly = { kind: 'boundary', pts: boundary ? boundary.map(p => [...p]) : [] }; txt.textContent = 'Klikej body hranice po obvodu.'; add('Zpět', undoPt); add('Uložit', saveBoundary, true); add('Zrušit', endMode); }
  hint.classList.add('on'); document.body.classList.add('hinton'); if (isMobile) closeSheet();
  measureText(); compose();
}
function endMode() { mode = null; draftPoly = null; $('#hint').classList.remove('on'); document.body.classList.remove('hinton'); compose(); }
function undoPt() { draftPoly?.pts.pop(); measureText(); compose(); }
function measureText() {
  if (!draftPoly) return;
  const p = draftPoly.pts;
  if (draftPoly.kind === 'measure') {
    let len = 0, up = 0, down = 0;
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
      let prev = hAt(a[0], a[1]);
      for (let k = 1; k <= n; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n, h = hAt(x, y);
        len += Math.hypot((b[0] - a[0]) / n, (b[1] - a[1]) / n, h - prev); h > prev ? up += h - prev : down += prev - h; prev = h;
      }
    }
    $('#hintTxt').textContent = p.length < 2 ? 'Klikej body trasy.' : `${len >= 1000 ? (len / 1000).toFixed(2) + ' km' : Math.round(len) + ' m'} · stoupání ${Math.round(up)} m · klesání ${Math.round(down)} m`;
  } else {
    $('#hintTxt').textContent = p.length < 3 ? `Klikej body hranice po obvodu (${p.length}).` : `Plocha ${(polyArea(p) / 1e4).toFixed(1)} ha · ${p.length} bodů`;
  }
}
const polyArea = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
async function saveBoundary() {
  const pts = draftPoly.pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  if (pts.length < 3) return;
  try { await db.doc('nastaveni/hranice').set({ pts: pts.map(([x, y]) => [+(x + META.x0).toFixed(1), +(y + META.y0).toFixed(1)]), crs: 'EPSG:5514', upraveno: Date.now(), upravil: await myId() }); ownBoundary = pts; pickBoundary(); endMode(); boundaryInfo(); compose(); } catch (e) { alertMsg(e); }
}
// ---------- slunce a měsíc (vzorce podle SunCalc, V. Agafonkin, BSD) ----------
const ASTRO = (() => {
  const PI = Math.PI, rad = PI / 180, dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397, J0 = 0.0009;
  const toDays = d => d.valueOf() / dayMs - 0.5 + J1970 - J2000, fromJ = j => new Date((j + 0.5 - J1970) * dayMs);
  const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = (l, b) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const alt = (H, phi, d) => Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H));
  const sid = (d, lw) => rad * (280.16 + 360.9856235 * d) - lw;
  const M_ = d => rad * (357.5291 + 0.98560028 * d);
  const eclL = M => M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + PI;
  const sunC = d => { const L = eclL(M_(d)); return { dec: dec(L, 0), ra: ra(L, 0) }; };
  const transit = (ds, M, L) => J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  function sunTimes(date, lat, lng) {
    const lw = rad * -lng, phi = rad * lat, d = toDays(date), n = Math.round(d - J0 - lw / (2 * PI));
    const ds = J0 + lw / (2 * PI) + n, M = M_(ds), L = eclL(M), dc = dec(L, 0), Jn = transit(ds, M, L);
    const at = h => { const w = Math.acos((Math.sin(h * rad) - Math.sin(phi) * Math.sin(dc)) / (Math.cos(phi) * Math.cos(dc)));
      if (isNaN(w)) return [null, null]; const Js = transit(J0 + (w + lw) / (2 * PI) + n, M, L); return [fromJ(Jn - (Js - Jn)), fromJ(Js)]; };
    const [rise, set] = at(-0.833), [dawn, dusk] = at(-6);
    return { rise, set, dawn, dusk, noon: fromJ(Jn) };
  }
  const moonC = d => {
    const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
    const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F);
    return { ra: ra(l, b), dec: dec(l, b), dist: 385001 - 20905 * Math.cos(M) };
  };
  function moonIllum(date) {
    const d = toDays(date), s = sunC(d), m = moonC(d), sd = 149598000;
    const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    const inc = Math.atan2(sd * Math.sin(phi), m.dist - sd * Math.cos(phi));
    const ang = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return { fraction: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (ang < 0 ? -1 : 1) / PI };
  }
  function moonAlt(date, lat, lng) {
    const lw = rad * -lng, phi = rad * lat, d = toDays(date), c = moonC(d);
    let h = alt(sid(d, lw) - c.ra, phi, c.dec); h += rad * 0.017 / Math.tan(h + rad * 10.26 / (h + rad * 5.10)); return h;
  }
  function moonTimes(day0, lat, lng) {   // day0 = místní půlnoc
    const hc = 0.133 * rad, at = hrs => moonAlt(new Date(day0.valueOf() + hrs * 36e5), lat, lng) - hc;
    let h0 = at(0), rise, set;
    for (let i = 1; i <= 24; i += 2) {
      const h1 = at(i), h2 = at(i + 1), a = (h0 + h2) / 2 - h1, b = (h2 - h0) / 2, xe = -b / (2 * a), ye = (a * xe + b) * xe + h1, D = b * b - 4 * a * h1;
      let roots = 0, x1 = 0, x2 = 0;
      if (D >= 0) { const dx = Math.sqrt(D) / (Math.abs(a) * 2); x1 = xe - dx; x2 = xe + dx; if (Math.abs(x1) <= 1) roots++; if (Math.abs(x2) <= 1) roots++; if (x1 < -1) x1 = x2; }
      if (roots === 1) { if (h0 < 0) rise = i + x1; else set = i + x1; }
      else if (roots === 2) { rise = i + (ye < 0 ? x2 : x1); set = i + (ye < 0 ? x1 : x2); }
      if (rise != null && set != null) break;
      h0 = h2;
    }
    const t = x => x == null ? null : new Date(day0.valueOf() + x * 36e5);
    return { rise: t(rise), set: t(set) };
  }
  function sunAlt(date, lat, lng) { const lw = rad * -lng, phi = rad * lat, d = toDays(date), c = sunC(d); return alt(sid(d, lw) - c.ra, phi, c.dec); }
  return { sunTimes, moonIllum, moonTimes, moonAlt, sunAlt };
})();
const hm = d => d ? d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }) : '–';
function moonName(p) {
  if (p < 0.03 || p > 0.97) return 'nov'; if (p < 0.22) return 'dorůstající srpek'; if (p < 0.28) return 'první čtvrť';
  if (p < 0.47) return 'dorůstá'; if (p < 0.53) return 'úplněk'; if (p < 0.72) return 'ubývá'; if (p < 0.78) return 'poslední čtvrť'; return 'ubývající srpek';
}
function astroFor(dateStr) {
  const [Y, Mo, D] = dateStr.split('-').map(Number);
  const c = boundary ? boundary.reduce((a, p) => [a[0] + p[0] / boundary.length, a[1] + p[1] / boundary.length], [0, 0]) : [HALF, HALF];
  const { lat, lon } = toWGS(c[0], c[1]);
  const noon = new Date(Y, Mo - 1, D, 12), mid = new Date(Y, Mo - 1, D, 0);
  const s = ASTRO.sunTimes(noon, lat, lon), mi = ASTRO.moonIllum(new Date(Y, Mo - 1, D, 22)), mt = ASTRO.moonTimes(mid, lat, lon);
  return { s, mi, mt };
}
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function renderSun() {
  if (!META) return;
  const inp = $('#sunDate'); if (!inp.value) inp.value = isoDay(new Date());
  const { s, mi, mt } = astroFor(inp.value), pct = Math.round(mi.fraction * 100);
  const row = (k, v) => `<span>${k}</span><b>${v}</b>`;
  $('#sunBox').innerHTML = row('Svítání', hm(s.dawn)) + row('Východ slunce', hm(s.rise)) + row('Poledne', hm(s.noon)) + row('Západ slunce', hm(s.set)) + row('Soumrak', hm(s.dusk))
    + row('Měsíc', `${pct} % · ${moonName(mi.phase)}`) + row('Východ / západ měsíce', `${hm(mt.rise)} / ${hm(mt.set)}`);
  const t = astroFor(isoDay(new Date()));
  $('#sunLine').innerHTML = `Dnes: slunce <b>${hm(t.s.rise)}–${hm(t.s.set)}</b> · soumrak <b>${hm(t.s.dusk)}</b> · měsíc <b>${Math.round(t.mi.fraction * 100)} %</b> ${moonName(t.mi.phase)}`;
}
$('#sunDate').onchange = renderSun;
$('#sunToday').onclick = () => { $('#sunDate').value = isoDay(new Date()); renderSun(); };

function boundaryInfo() {
  const h = VEC.honitba, st = h?.stat, f = (v, u) => `${String(v).replace('.', ',')} ${u}`;
  $('#hStat').innerHTML = st && !ownBoundary ? [['Plocha podle hranice', f(Math.round(st.plocha), 'ha')], ['Les', `${f(Math.round(st.les), 'ha')} (${Math.round(st.les / st.plocha * 100)} %)`],
    ['Louky a bezlesí', f(Math.round(st.bezlesi), 'ha')], ['Nadmořská výška', `${st.vys_min}–${st.vys_max} m`], ['Obvod hranice', f(st.obvod.toFixed(1), 'km')],
    ['Lesní cesty', `${f(st.cesty_udr, 'km')} zpevněné, ${f(st.cesty_ost, 'km')} ostatní`], ['Potoky', f(st.toky, 'km')]].map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('') : '';
  $('#bInfo').textContent = ownBoundary ? `Hranice upravená členy: ${(polyArea(ownBoundary) / 1e4).toFixed(0)} ha.${h ? ` Oficiální (${h.zdroj}) se dá obnovit.` : ''}`
    : h ? `${h.nazev} (${h.kod}) · výměra ${h.vymera} ha · zdroj ${h.zdroj}. Hranice není právně závazná – kde nesedí, uprav ji.`
    : 'Hranice zatím není zakreslená. Obkresli ji podle mapy honitby.';
  $('#bDraw').textContent = boundary ? 'Upravit hranici' : 'Zakreslit hranici';
  $('#bDel').textContent = h ? 'Obnovit oficiální' : 'Smazat';
  $('#bDel').hidden = !ownBoundary || !canWrite || !db;
}
$('#bDraw').onclick = () => startMode('boundary');
$('#bDel').onclick = () => modal(`<p>${officialBoundary() ? 'Zahodit upravenou hranici a vrátit oficiální hranici z ÚHÚL pro všechny?' : 'Smazat zakreslenou hranici honitby pro všechny?'}</p><div class="row"><button class="btn danger" id="mYes">${officialBoundary() ? 'Obnovit' : 'Smazat'}</button><button class="btn" data-close>Zrušit</button></div>`, m => {
  m.querySelector('#mYes').onclick = async () => { try { await db.doc('nastaveni/hranice').delete(); ownBoundary = null; pickBoundary(); boundaryInfo(); compose(); } catch (e) { alertMsg(e); } closeModal(); };
});
$('#measureBtn').onclick = () => startMode('measure');
$('#bCar').onclick = () => { if (fp.on) exitFP(); closeDetail(); startMode('drivePick', 'car'); };
$('#bWalk').onclick = () => { if (fp.on) exitFP(); closeDetail(); startMode('drivePick', 'walk'); };
$('#bBar').onclick = () => { if (!db || !canWrite) { alertMsg(new Error('Bez připojení ke sdíleným datům nejde ukládat.')); return; } closeDetail(); startMode('barrier'); };
const addFlow = () => { if (fp.on) exitFP(); closeDetail(); startMode('add'); };
$('#addBtn').onclick = addFlow; $('#mAdd').onclick = addFlow;
addEventListener('keydown', e => { if (e.key === 'Escape') { if (drv.on) exitDrive(); else if (fp.on) exitFP(); else if (mode) endMode(); else if (editing) cancelForm(); else if (selected) closeDetail(); } });

function onMapClick(cx, cy) {
  if (fp.on || drv.on) return;
  if (mode === 'routeFrom') { const g = pickGround(cx, cy); if (!g) return; endMode(); route.from = { kind: 'mapa', pt: g }; calcRoute(); return; }
  if (mode === 'drivePick') { const g = pickGround(cx, cy); if (!g) return; const m = modeArg; endMode(); startDrive({ at: g, mode: m }); return; }
  if (mode === 'barrier') {
    const g = pickGround(cx, cy); if (!g) return;
    const sn = nearestRoad(g.x, g.y, 25);
    if (!sn) { $('#hintTxt').textContent = 'Tady žádná cesta není – klikni přímo na cestu.'; return; }
    barrierDialog(null, { x: sn.x, y: sn.y }); return;
  }
  if (!mode && !editing && canWrite && db) { const b = pickBarrier(cx, cy); if (b) { barrierDialog(b); return; } }
  if (mode === 'add' || mode === 'move') {
    const g = pickGround(cx, cy); if (!g) return;
    if (mode === 'add') {
      endMode(); selected = null;
      editing = { typ: 'kazatelna', vyska: 4, stav: 'ok', fotky: [], _x: g.x, _y: g.y };
      renderForm();
    } else {
      const d = devices.get(modeArg); endMode(); if (!d) return;
      const ll = toWGS(g.x, g.y);
      saveDev(d.id, { ...stripDev(d), sx: +(g.x + META.x0).toFixed(2), sy: +(g.y + META.y0).toFixed(2), lat: +ll.lat.toFixed(7), lon: +ll.lon.toFixed(7) });
    }
    return;
  }
  if (mode === 'measure' || mode === 'boundary') {
    const g = pickGround(cx, cy); if (!g) return;
    draftPoly.pts.push([g.x, g.y]); measureText(); compose(); return;
  }
  if (editing) { // při úpravě kliknutí přesune polohu
    const g = pickGround(cx, cy); if (!g) return;
    editing._x = g.x; editing._y = g.y; updatePreview();
    $('#detail header p').textContent = fmtLL(toWGS(g.x, g.y));
    return;
  }
  const id = pickDevice(cx, cy);
  if (id) select(id, false); else if (selected) closeDetail();
}

// ---------- ukazatel a klikání ----------
let down = null, lastTap = null;
canvas.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (fp.on) { canvas.setPointerCapture(e.pointerId); fp.drag = { x: e.clientX, y: e.clientY }; }
  if (drv.on) { canvas.setPointerCapture(e.pointerId); drv.drag = { x: e.clientX, y: e.clientY }; }
});
canvas.addEventListener('pointermove', e => {
  if (drv.on && drv.drag) {
    drv.look += (e.clientX - drv.drag.x) * 0.005; drv.pitch = Math.max(-1.1, Math.min(0.9, drv.pitch - (e.clientY - drv.drag.y) * 0.004));
    drv.drag = { x: e.clientX, y: e.clientY }; return;
  }
  if (fp.on && fp.drag) {
    const k = fp.fov / 60 * 0.005;
    fp.yaw -= (e.clientX - fp.drag.x) * k; fp.pitch = Math.max(-1.2, Math.min(1.2, fp.pitch - (e.clientY - fp.drag.y) * k));
    fp.drag = { x: e.clientX, y: e.clientY }; applyFP(); return;
  }
  if (!isMobile && !down) hoverCoord(e.clientX, e.clientY);
});
canvas.addEventListener('pointerup', e => {
  fp.drag = null; drv.drag = null;
  const now = performance.now();
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < (e.pointerType === 'touch' ? 12 : 6) && now - down.t < 600) {
    // dvojí klepnutí = přiblížit na místo
    if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40 && !mode && !editing && !fp.on && !drv.on) {
      lastTap = null; const g = pickGround(e.clientX, e.clientY);
      if (g) flyTo(g.x, g.y, Math.max(60, camera.position.distanceTo(controls.target) * 0.45), is2D ? 0.0001 : controls.getPolarAngle());
    } else { lastTap = { t: now, x: e.clientX, y: e.clientY }; onMapClick(e.clientX, e.clientY); }
  }
  down = null;
});
canvas.addEventListener('wheel', e => { if (fp.on) { e.preventDefault(); fp.fov = Math.max(8, Math.min(75, fp.fov * (e.deltaY > 0 ? 1.1 : 0.9))); applyFP(); } }, { passive: false });
let hoverT = 0;
function hoverCoord(cx, cy) {
  const now = performance.now(); if (now - hoverT < 60) return; hoverT = now;
  const g = pickGround(cx, cy), el = $('#coord');
  if (!g || !inside(g.x, g.y)) { el.hidden = true; return; }
  const ll = toWGS(g.x, g.y), c = cAt(g.x, g.y);
  el.hidden = false; el.textContent = `${fmtLL(ll)} · ${Math.round(hAt(g.x, g.y))} m n. m.${c > 2 ? ' · porost ' + Math.round(c) + ' m' : ''}`;
}

// ---------- ovládací prvky ----------
$('#zIn').onclick = () => { const v = camera.position.clone().sub(controls.target).multiplyScalar(0.6); camera.position.copy(controls.target).add(v); dirty = true; };
$('#zOut').onclick = () => { const v = camera.position.clone().sub(controls.target).multiplyScalar(1.6); if (v.length() < 11000) camera.position.copy(controls.target).add(v); dirty = true; };
$('#north').onclick = () => { const l = fromW(controls.target); flyTo(l.x, l.y, camera.position.distanceTo(controls.target), controls.getPolarAngle(), 0); };
$('#dim').onclick = () => set2D(!is2D);
$('#home').onclick = homeView;
$('#wxBtn').onclick = () => wxOpen ? closeDetail() : openWx();
$('#windBtn').onclick = () => setWindLayer(!L.vitr);
$('#windChip').onclick = openWx;
$('#sunLine').onclick = openWx;
$('#windBtn').setAttribute('aria-pressed', !!L.vitr);

for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => showPane(b.dataset.p);
function showPane(id) {
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.p === id);
  for (const p of document.querySelectorAll('.pane')) p.classList.toggle('on', p.id === id);
  $('#stitle').textContent = $('#tabs button[data-p="' + id + '"]')?.textContent || '';
  if (id === 'p-lex') renderLex();
  navState();
}
function navState() {
  const open = $('#side').classList.contains('open');
  document.body.classList.toggle('sopen', open && narrow());
  for (const b of document.querySelectorAll('#mnav button[data-p]')) b.setAttribute('aria-current', open && $('#' + b.dataset.p).classList.contains('on'));
}
for (const b of document.querySelectorAll('#mnav button[data-p]')) b.onclick = () => {
  const s = $('#side'), open = s.classList.contains('open') && $('#' + b.dataset.p).classList.contains('on');
  s.classList.toggle('open', !open); showPane(b.dataset.p);
  if (!open) { detailOn(false); $('#' + b.dataset.p).scrollTop = 0; }
};
function closeSheet() { $('#side').classList.remove('open'); navState(); }
$('#sClose').onclick = closeSheet;
{ // list se dá stáhnout dolů prstem
  const sd = $('#side'), hd = $('#shead'); let y0 = null, dy = 0;
  hd.addEventListener('pointerdown', e => { if (!narrow() || e.target.closest('button')) return; y0 = e.clientY; dy = 0; sd.classList.add('drag'); try { hd.setPointerCapture(e.pointerId); } catch {} });
  hd.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sd.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (y0 == null) return; y0 = null; sd.classList.remove('drag'); sd.style.transform = ''; if (dy > 70) closeSheet(); };
  hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
}

$('#layers').innerHTML = LAYERS.map(([k, n]) => `<label class="lay"><span>${n}</span><input type="checkbox" class="sw" role="switch" id="ly-${k}" ${L[k] ? 'checked' : ''}></label>`).join('');
$('#layers').addEventListener('change', e => {
  const k = e.target.id.slice(3); L[k] = e.target.checked; store.set('layers', L);
  if (buildGroup) buildGroup.visible = L.budovy;
  if (fence) fence.visible = L.honitba;
  if (k === 'honitba') colorTrees();
  if (k === 'vitr') setWindLayer(L.vitr);
  compose(); dirty = true;
});
function setBaseBtns() { for (const b of document.querySelectorAll('#baseSeg button')) b.setAttribute('aria-pressed', b.dataset.b === base); }
$('#baseSeg').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  base = b.dataset.b; store.set('base', base); setBaseBtns();
  if (!baseImgs[base]) {
    b.textContent = 'Načítám…';
    try { baseImgs[base] = await blobToImage(await fetchBytes('data/' + base + SFX + '.jpg', '', 1)); } catch { base = 'map'; }
    b.textContent = 'Letecký snímek'; setBaseBtns();
  }
  compose();
});
function setExBtns() { for (const b of document.querySelectorAll('#exSeg button')) b.setAttribute('aria-pressed', +b.dataset.e === EX); }
$('#exSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const old = EX; EX = +b.dataset.e; store.set('ex', EX); setExBtns();
  const k = EX / old;
  // kamera a cíl zachovají polohu vůči terénu
  const t = fromW(controls.target); const ty = wy(hAt(t.x, t.y)); const dy = ty - controls.target.y; controls.target.y += dy; camera.position.y += dy;
  updateTerrainHeights(); placeTrees(); buildBuildings(); buildFence();
  for (const d of devices.values()) placeDevice(d);
  for (const ch of treeChunks) ch.center = toW(ch.cx, ch.cy);
  compose(); dirty = true;
});
$('#windrose').innerHTML = ['SZ', 'S', 'SV', 'Z', '', 'V', 'JZ', 'J', 'JV'].map(d => d ? `<button data-w="${DIRS.indexOf(d) * 45}" aria-pressed="false" title="Vítr od ${DIRNAME[d]}">${d}</button>` : '<button data-w="off" aria-pressed="false" title="Bez větru">—</button>').join('');
$('#windrose').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  wind = b.dataset.w === 'off' || (windSrc === 'manual' && +b.dataset.w === wind) ? null : +b.dataset.w;
  windSrc = 'manual'; windSpd = null;
  applyWind();
});
function parseCoord(s) {
  s = s.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const dms = [...s.matchAll(/(\d+(?:\.\d+)?)°\s*(?:(\d+(?:\.\d+)?)['′]\s*)?(?:(\d+(?:\.\d+)?)["″]\s*)?([NSEWnsewSVZJ])?/g)];
  if (dms.length >= 2) {
    const v = m => +m[1] + (+m[2] || 0) / 60 + (+m[3] || 0) / 3600;
    return { lat: v(dms[0]), lon: v(dms[1]) };
  }
  const n = s.match(/-?\d+(?:\.\d+)?/g); if (!n || n.length < 2) return null;
  let a = +n[0], b = +n[1]; if (a < b) [a, b] = [b, a]; // v ČR je šířka > délka
  return { lat: a, lon: b };
}
$('#gotoBtn').onclick = () => {
  const c = parseCoord($('#gotoIn').value); if (!c) { $('#gotoIn').setCustomValidity('Nerozumím souřadnicím'); $('#gotoIn').reportValidity(); return; }
  $('#gotoIn').setCustomValidity('');
  const l = fromWGS(c.lat, c.lon);
  if (!inside(l.x, l.y)) { modal('<p>Tyto souřadnice leží mimo 3D model (6,5 × 6,5 km kolem honitby Jedlice).</p><button class="btn" data-close>OK</button>'); return; }
  gotoMark = l; compose(); flyTo(l.x, l.y, 350, 1.0); if (isMobile) closeSheet();
  if (canWrite && db) {
    startMode('goto');
    $('#hintTxt').textContent = 'Bod najdeš v oranžovém kroužku.';
    const b1 = document.createElement('button'); b1.className = 'btn acc'; b1.textContent = 'Přidat sem zařízení';
    b1.onclick = () => { endMode(); editing = { typ: 'kazatelna', vyska: 4, stav: 'ok', fotky: [], _x: l.x, _y: l.y }; selected = null; gotoMark = null; renderForm(); };
    const b2 = document.createElement('button'); b2.className = 'btn'; b2.textContent = 'Skrýt'; b2.onclick = () => { gotoMark = null; endMode(); };
    $('#hintBtns').innerHTML = ''; $('#hintBtns').append(b1, b2);
  }
};

// ---------- modální okno ----------
function modal(html, fn) { const m = $('#modal'); $('#mbox').innerHTML = html; m.classList.add('on'); m.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModal); fn?.(m); }
function closeModal() { $('#modal').classList.remove('on'); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

// ---------- zachování stavu při nové verzi ----------
function hotState() {
  return { cam: camera.position.toArray(), tgt: controls.target.toArray(), sel: selected, draft: editing, is2D };
}
let restored = null;
function restoreSelection() {
  if (restored?.sel && devices.has(restored.sel) && !selected) { select(restored.sel, false); restored.sel = null; }
}

// ---------- start ----------
async function start(hot) {
  try {
    META = await (await fetch('data/meta.json')).json();
    SIZE = META.size; HALF = SIZE / 2; G = META.grid.n; STEP = META.grid.step; Z0 = META.zmin - 5;
    const tb = await blobToImage(await fetchBytes('data/terrain.png', 'Načítám terén…', 9));
    const cv = document.createElement('canvas'); cv.width = cv.height = G;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(tb, 0, 0);
    const px = cx.getImageData(0, 0, G, G).data;
    H = new Float32Array(G * G); C = new Float32Array(G * G);
    for (let i = 0; i < G * G; i++) { H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) * META.grid.scale + META.grid.base; C[i] = px[i * 4 + 2] * META.grid.chmScale; }
    VEC = await (await fetchBytes('data/vectors.json', 'Načítám cesty a názvy…', 9)).text().then(JSON.parse);
    buildNet();
    pickBoundary();
    baseImgs.map = await blobToImage(await fetchBytes('data/map' + SFX + '.jpg', 'Načítám mapu…', LQ ? 3 : 9));
    if (base === 'orto') { try { baseImgs.orto = await blobToImage(await fetchBytes('data/orto' + SFX + '.jpg', 'Načítám letecký snímek…', LQ ? 4 : 14)); } catch { base = 'map'; } }
    setBaseBtns(); setExBtns();
    TEX = Math.min(LQ ? 2048 : 4096, renderer.capabilities.maxTextureSize); S = TEX / SIZE;
    texCanvas = document.createElement('canvas'); texCanvas.width = texCanvas.height = TEX; tctx = texCanvas.getContext('2d');
    tex = new THREE.CanvasTexture(texCanvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    buildTerrain(); buildBuildings(); buildNames();
    doCompose();
    if (hot?.cam) { camera.position.fromArray(hot.cam); controls.target.fromArray(hot.tgt); if (hot.is2D) { is2D = true; controls.maxPolarAngle = 0.0001; $('#dim').textContent = '3D'; } restored = hot; }
    else { const v = viewPos(...HOME()); camera.position.copy(v.pos); controls.target.copy(v.target); }
    controls.update();
    $('#loader').style.display = 'none';
    pickBoundary(); renderList(); boundaryInfo(); renderSun(); bindDriveUI(); bindWindUI(); renderWind();
    requestAnimationFrame(loop);
    initDB();
    // stromy až po zobrazení
    const timg = await blobToImage(await fetchBytes('data/trees.png', '', 30));
    const tc = document.createElement('canvas'); tc.width = timg.width; tc.height = timg.height;
    const tcx = tc.getContext('2d', { willReadFrequently: true }); tcx.drawImage(timg, 0, 0);
    const tpx = tcx.getImageData(0, 0, timg.width, timg.height).data, nT = META.trees, trb = new Uint8Array(nT * 8);
    for (let i = 0, p = 0; i < nT; i++) for (let k = 0; k < 9; k++, p++) { if (k < 8) trb[i * 8 + k] = tpx[(p / 3 | 0) * 4 + p % 3]; }
    buildTrees(trb.buffer); treeQueue = []; dirty = true;
    if (hot?.draft) { editing = hot.draft; renderForm(); }
  } catch (err) {
    console.error(err);
    ltxt.textContent = 'Mapu se nepodařilo načíst. Obnov stránku.';
  }
}
let lastCam = '', windT = 0;
let lastT = 0;
// rozlišení podle výkonu: když se snímky vlečou, ubrat pixely (a při rezervě zase přidat)
let lastRender = 0, frameT = [];
function adaptRes(now) {
  if (lastRender) frameT.push(now - lastRender);
  lastRender = now;
  if (frameT.length < 24) return;
  frameT.sort((a, b) => a - b); const med = frameT[12]; frameT = [];
  let pr = prCur;
  if (med > 38 && prCur > 0.6) pr = Math.max(0.6, prCur - 0.25);
  else if (med < 20 && prCur < PR_MAX) pr = Math.min(PR_MAX, prCur + 0.25);
  if (pr !== prCur) { prCur = pr; renderer.setPixelRatio(pr); resize(); }
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0.001, (now - (lastT || now)) / 1000)); lastT = now;
  stepAnim(now);
  if (drv.on) stepDrive(dt);
  else if (!fp.on) { controls.update(); keepAboveGround(); }
  if (L.vitr && wind != null && !drv.on) { windT += dt; if (windT >= (LQ ? 0.06 : 0.033)) { if (stepWindFx(windT)) dirty = true; windT = 0; } }
  else if (windFx?.obj.visible) { windFx.obj.visible = false; dirty = true; }
  const key = camera.position.toArray().map(v => v.toFixed(2)).join() + camera.rotation.toArray().slice(0, 3).map(v => (+v).toFixed(4)).join() + camera.fov;
  if (key !== lastCam) { lastCam = key; dirty = true; }
  if (!dirty) { lastRender = 0; return; }
  dirty = false;
  adaptRes(now);
  updateTreeLOD();
  { const c = renderer.domElement; for (const m of lineMats) m.resolution.set(c.clientWidth, c.clientHeight); for (const m of routeMats) m.resolution.set(c.clientWidth, c.clientHeight); }
  renderer.render(scene, camera);
  updateLabels();
}
window.claude?.hot?.snapshot?.(hotState);
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});

