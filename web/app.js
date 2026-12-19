// 3D mapa honitby Jedlice – terén, stromy, cesty a myslivecká zařízení
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isMobile = matchMedia('(max-width:760px)').matches || matchMedia('(pointer:coarse)').matches;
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
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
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
  $('#detail').classList.toggle('on', v); document.body.classList.toggle('dopen', v); applyOffset();
}
function applyOffset() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const open = document.body.classList.contains('dopen') && !fp.on && w && h;
  if (open && isMobile) camera.setViewOffset(w, h, 0, h * 0.24, w, h);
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
  const s = isMobile ? 2 : 1, n = Math.floor((G - 1) / s) + 1;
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
  const trunk = (top, r0, col, segY = 3) => shade(prep(new THREE.CylinderGeometry(r0 * 0.5, r0, top, 7, segY, true).translate(0, top / 2, 0)),
    typeof col === 'function' ? (x, y) => col(y / top) : (x, y) => { const v = 0.75 + 0.35 * y / top; return col.map(c => c * v); });
  // smrk: patra větví s nepravidelným, svěšeným okrajem
  function spruce(yb, tiers, seg, rim) {
    const parts = [], tr = trunk(yb + (1 - yb) * 0.6, 0.07, [0.36, 0.27, 0.21]);
    for (let k = 0; k < tiers; k++) {
      const f = k / tiers, y0 = yb + (1 - yb) * f * 0.86, hgt = (1 - yb) * (k === tiers - 1 ? 1 - f * 0.86 : 0.36);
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
  const farCone = yb => shade(prep(new THREE.ConeGeometry(0.85, 1 - yb, 7, 1, true).translate(0, yb + (1 - yb) / 2, 0)), (x, y) => { const v = 0.55 + 0.5 * (y - yb) / (1 - yb); return [v, v, v * 0.95]; });
  const farBlob = yb => { const cy = yb + (1 - yb) * 0.52, ry = (1 - yb) * 0.5, g = prep(new THREE.IcosahedronGeometry(1, 0)), p = g.attributes.position, n = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * 0.95, cy + y * ry, z * 0.95); const v = new THREE.Vector3(x, y, z).normalize(); n.set([v.x, v.y, v.z], i * 3); }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    return shade(g, (x, y) => { const v = 0.5 + 0.55 * (y - cy + ry) / (2 * ry); return [v, v, v * 0.93]; }); };
  // borovice: dlouhý holý kmen (nahoře oranžový), koruna z plochých nepravidelných chomáčů
  function pine(yb) {
    const tr = trunk(0.93, 0.06, t => t < 0.45 ? [0.42, 0.35, 0.3].map(c => c * (0.8 + t * 0.4)) : [0.78, 0.47, 0.27].map(c => c * (0.85 + (t - 0.45) * 0.3)), 4);
    const parts = [], cl = [[0, 0.95, 0, 0.5, 0.07], [0.32, 0.86, 0.1, 0.55, 0.08], [-0.28, 0.8, -0.2, 0.6, 0.09], [0.05, 0.74, 0.36, 0.5, 0.08], [-0.2, 0.9, 0.3, 0.45, 0.07]];
    for (const [bx, by0, bz, sr, sy] of cl) {
      const by = yb + (1 - yb) * (by0 - 0.62) / 0.38;
      const g = prep(new THREE.IcosahedronGeometry(1, 1)), p = g.attributes.position, n = new Float32Array(p.count * 3);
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
    const [crown] = broadleaf(yb, 3, 1);
    crown.scale(0.72, 1, 0.72);
    return [crown, tr];
  }
  const farPine = yb => { const g = farBlob(yb); g.scale(0.9, 0.55, 0.9); g.translate(0, (1 - yb) * 0.3 + yb * 0.45, 0); return g; };
  const farBirch = yb => { const g = farBlob(yb); g.scale(0.72, 1, 0.72); return g; };
  // pořadí: druh (smrk, listnáč, borovice, bříza) + 4 × vzrostlý; [koruna zblízka, koruna zdálky, kmen]
  return [
    [...spruce(0.12, 6, 9), farCone(0.16)],
    [...broadleaf(0.28, 4, 1), farBlob(0.28)],
    [...pine(0.5), farPine(0.5)],
    [...birch(0.3), farBirch(0.3)],
    [...spruce(0.38, 6, 9), farCone(0.4)],
    [...broadleaf(0.42, 5, 1), farBlob(0.42)],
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
  const NC = Math.ceil(SIZE / CH), buckets = new Map();
  for (let i = 0; i < n; i++) {
    const tall = TREES.h[i] > 14 && !edge(TREES.x[i], TREES.y[i]);
    const k = (Math.min(NC - 1, Math.floor(TREES.y[i] / CH)) * NC + Math.min(NC - 1, Math.floor(TREES.x[i] / CH))) * 8 + TREES.sp[i] + (tall ? 4 : 0);
    let b = buckets.get(k); if (!b) buckets.set(k, b = []); b.push(i);
  }
  for (const [k, ids] of buckets) {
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
      if (ch.sp === 0) col.setHSL(0.37 + jit * 0.04, (0.30 + jit * 0.08) * sat, (0.17 + v * 0.05 + jit * 0.03) * lit);        // smrk – tmavý, do modra
      else if (ch.sp === 2) col.setHSL(0.27 + jit * 0.03, (0.33 + jit * 0.08) * sat, (0.24 + v * 0.05 + jit * 0.04) * lit);   // borovice
      else if (ch.sp === 3) col.setHSL(0.21 + jit * 0.04, (0.50 + jit * 0.1) * sat, (0.33 + v * 0.06 + jit * 0.05) * lit);    // bříza – světlá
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
      const k = [0.8, 1, 0.95, 0.8][ch.sp];   // smrky a břízy štíhlejší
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
  const nearD = fp.on ? (isMobile ? 1500 : 2500) : (isMobile ? 700 : 950);
  for (const ch of treeChunks) {
    const d = camera.position.distanceTo(ch.center) - CH * 0.7;
    const isNear = d < nearD;
    ch.near.visible = ch.trunk.visible = isNear; ch.far.visible = !isNear;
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
  green: new THREE.MeshLambertMaterial({ color: 0x3e6a52 }),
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
      // jako typická kazatelna v okolí: rozkročené nohy se zavětrováním, zelená kabina, průzor, pultová střecha
      const H2 = h || 4, wb = 1.25, wt = 0.72;
      const beam = (x0, y0, z0, x1, y1, z1, t = 0.12) => { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), m = bx(t, a.distanceTo(b), t, MAT.wood);
        m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(m); };
      const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sz] of C) beam(sx * wb, 0, sz * wb, sx * wt, H2, sz * wt, 0.14);
      for (let i = 0; i < 4; i++) { const [ax, az] = C[i], [bx2, bz] = C[(i + 1) % 4], f = 0.35;   // kříže a vodorovná
        const lo = (sx, sz) => [sx * (wb - (wb - wt) * f), H2 * f, sz * (wb - (wb - wt) * f)];
        beam(ax * wb, 0.05, az * wb, bx2 * wt, H2 * 0.95, bz * wt, 0.07); beam(bx2 * wb, 0.05, bz * wb, ax * wt, H2 * 0.95, az * wt, 0.07);
        beam(...lo(ax, az), ...lo(bx2, bz), 0.08); }
      g.add(bx(1.9, 0.1, 1.9, MAT.dark, 0, H2, 0));
      g.add(bx(1.7, 1.0, 1.7, MAT.green, 0, H2 + 0.55, 0));
      g.add(bx(1.72, 0.22, 1.72, MAT.glass, 0, H2 + 1.18, 0));   // průzor dokola
      g.add(bx(1.7, 0.3, 1.7, MAT.green, 0, H2 + 1.44, 0));
      const r = bx(2.1, 0.08, 2.2, MAT.roof, 0, H2 + 1.68, 0); r.rotation.x = -0.12; g.add(r);
      ladder(g, H2, 2.2, 0.9); top = H2 + 2.1; break;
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
  const maxD = { obec: 14000, voda: 3200, teren: 5000, misto: 3000, cesta: 2500, sakral: 2200, chu: 0, ku: 9000 };
  for (const n of nameEls) {
    const on = L.nazvy && !fp.on && (n.k !== 'ku' || L.ku);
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
let db = null, assets = null, user = null, canWrite = true, names = {};
const status = (cls, txt) => { const s = $('#status'); s.className = cls; s.querySelector('span').textContent = txt; };
async function initDB() {
  const timer = setTimeout(() => status('off', 'Sdílená data zatím nedostupná'), 10000);
  try {
    db = await window.claude?.use?.('db');
    user = await window.claude?.use?.('user');
    assets = await window.claude?.use?.('assets');
  } catch { db = null; }
  if (!db) { clearTimeout(timer); status('off', 'Bez připojení – zařízení se neukládají'); return; }
  try { const c = await user?.can?.('data.write'); if (c === false) canWrite = false; } catch { }
  refreshWriteUI();
  db.collection('zarizeni').onSnapshot(snap => {
    if (!snap.metadata.fromCache) clearTimeout(timer);
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') removeDevice(ch.doc.id);
      else upsertDevice(ch.doc.id, ch.doc.data());
    }
    status('on', `Sdíleno · ${devices.size} ${devices.size === 1 ? 'zařízení' : 'zařízení'}`);
    if (treeQueue.length) { refreshTreesNear(treeQueue); treeQueue = []; }
    renderList(); compose(); dirty = true;
    if (selected && devices.get(selected) && !editing) renderDetail();
    restoreSelection();
  }, err => { clearTimeout(timer); status('off', 'Sdílená data nejsou dostupná'); });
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
  selected = id; editing = null;
  const d = devices.get(id); if (!d) return;
  if (viewshed && viewshed.id !== id) viewshed = null;
  if (fly) flyTo(d.loc.x, d.loc.y, 260, 1.05);
  subscribeLog(id);
  renderDetail(); compose(); dirty = true;
}
function closeDetail() {
  selected = null; editing = null; viewshed = null; detailOn(false);
  logUnsub?.(); logUnsub = null; compose(); dirty = true;
}
function subscribeLog(id) {
  logUnsub?.(); logUnsub = null; logs = [];
  if (!db) return;
  logUnsub = db.collection('denik').where('zid', '==', id).orderBy('t', 'desc').limit(50).onSnapshot(s => {
    logs = s.docs.map(x => ({ id: x.id, ...x.data() }));
    if (selected === id && !editing) renderLog();
  }, () => { });
}
function renderDetail() {
  const d = devices.get(selected); if (!d) return closeDetail();
  if (editing) return renderForm();
  const t = TYPES[d.typ] || TYPES.jine, ll = toWGS(d.loc.x, d.loc.y), alt = hAt(d.loc.x, d.loc.y), por = cAt(d.loc.x, d.loc.y);
  const el = $('#detail');
  el.innerHTML = `<header style="background:${t.c}"><h2></h2><p>${esc(t.n)} · ${Math.round(alt)} m n. m.</p><button class="x" aria-label="Zavřít">×</button></header>
  <div class="body">
   <dl class="kv">
    <dt>Stav</dt><dd>${esc(STATES[d.stav] || 'neuveden')}</dd>
    ${t.dir || d.vyska ? `<dt>Výška</dt><dd>${esc(d.vyska || t.h)} m</dd>` : ''}
    ${d.smer !== '' && d.smer != null ? `<dt>Směr</dt><dd>${esc(d.smer)}° (${dirOf(+d.smer)})</dd>` : ''}
    ${d.postaveno ? `<dt>Postaveno</dt><dd>${esc(fmtDate(d.postaveno))}</dd>` : ''}
    ${d.kontrola ? `<dt>Kontrola</dt><dd>${esc(fmtDate(d.kontrola))}</dd>` : ''}
    <dt>Poloha</dt><dd>${esc(fmtLL(ll))}</dd>
    <dt>Porost</dt><dd>${por > 2 ? 'v porostu, stromy kolem ' + Math.round(por) + ' m' : 'volná plocha'}</dd>
   </dl>
   ${d.pozn ? `<p style="white-space:pre-wrap;margin:6px 0 10px" id="dpozn"></p>` : ''}
   <div class="photos" id="dph"></div>
   <div class="acts">
    <button class="btn small" id="aVs" aria-pressed="${viewshed?.id === d.id}">Výhled odsud</button>
    <button class="btn small" id="aFp">Pohled z místa</button>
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
    const im = document.createElement('img'); im.src = '/_blob/' + pid; im.alt = 'Fotka zařízení'; im.loading = 'lazy';
    im.onclick = () => modal(`<img src="/_blob/${pid}" alt="Fotka"><div class="row" style="margin-top:10px"><button class="btn" data-close>Zavřít</button></div>`);
    ph.appendChild(im);
  }
  el.querySelector('#aVs').onclick = () => {
    if (viewshed?.id === d.id) viewshed = null; else viewshed = computeViewshed(d);
    renderDetail(); compose();
  };
  if (viewshed?.id === d.id) el.querySelector('#vsinfo').textContent = `Z výšky ${String((TYPES[d.typ]?.dir ? (+d.vyska || t.h) : 0) + 1.5).replace('.', ',')} m je do 600 m vidět na ${viewshed.ha.toFixed(1).replace('.', ',')} ha (oranžově). Výhled zastaví terén, koruny stromů a mladé husté porosty; pod korunami vzrostlého lesa je vidět asi 90 m mezi kmeny.`;
  el.querySelector('#aFp').onclick = () => enterFP(d);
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
  const m = e?.code === 'quota_exceeded' ? 'Databáze je plná – smaž staré fotky nebo zařízení.' : e?.code === 'invalid_argument' ? 'Nemáš oprávnění k úpravám. Požádej správce mapy, ať tě pozve jako editora.' : 'Uložení se nepovedlo, zkus to znovu.';
  modal(`<p>${esc(m)}</p><button class="btn" data-close>OK</button>`);
  if (e?.code === 'invalid_argument') { canWrite = false; refreshWriteUI(); }
}

// formulář
function renderForm() {
  const f = editing, el = $('#detail'), isNew = !f._id && !selected;
  const t = TYPES[f.typ] || TYPES.jine;
  el.innerHTML = `<header style="background:${t.c}"><h2>${isNew ? 'Nové zařízení' : 'Upravit'}</h2><p>${esc(fmtLL(toWGS(f._x, f._y)))}</p><button class="x" aria-label="Zavřít">×</button></header>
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
      const im = document.createElement('img'); im.src = '/_blob/' + pid; im.alt = 'Fotka';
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
  if (m === 'measure') { draftPoly = { kind: 'measure', pts: [] }; txt.textContent = 'Klikej body trasy.'; add('Zpět', undoPt); add('Hotovo', endMode, true); }
  if (m === 'boundary') { draftPoly = { kind: 'boundary', pts: boundary ? boundary.map(p => [...p]) : [] }; txt.textContent = 'Klikej body hranice po obvodu.'; add('Zpět', undoPt); add('Uložit', saveBoundary, true); add('Zrušit', endMode); }
  hint.classList.add('on'); if (isMobile) closeSheet();
  measureText(); compose();
}
function endMode() { mode = null; draftPoly = null; $('#hint').classList.remove('on'); compose(); }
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
  return { sunTimes, moonIllum, moonTimes };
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
const addFlow = () => { if (fp.on) exitFP(); closeDetail(); startMode('add'); };
$('#addBtn').onclick = addFlow; $('#mAdd').onclick = addFlow;
addEventListener('keydown', e => { if (e.key === 'Escape') { if (fp.on) exitFP(); else if (mode) endMode(); else if (editing) cancelForm(); else if (selected) closeDetail(); } });

function onMapClick(cx, cy) {
  if (fp.on) return;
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
let down = null;
canvas.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (fp.on) { canvas.setPointerCapture(e.pointerId); fp.drag = { x: e.clientX, y: e.clientY }; }
});
canvas.addEventListener('pointermove', e => {
  if (fp.on && fp.drag) {
    const k = fp.fov / 60 * 0.005;
    fp.yaw -= (e.clientX - fp.drag.x) * k; fp.pitch = Math.max(-1.2, Math.min(1.2, fp.pitch - (e.clientY - fp.drag.y) * k));
    fp.drag = { x: e.clientX, y: e.clientY }; applyFP(); return;
  }
  if (!isMobile && !down) hoverCoord(e.clientX, e.clientY);
});
canvas.addEventListener('pointerup', e => {
  fp.drag = null;
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 600) onMapClick(e.clientX, e.clientY);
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

for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => showPane(b.dataset.p);
function showPane(id) {
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.p === id);
  for (const p of document.querySelectorAll('.pane')) p.classList.toggle('on', p.id === id);
}
for (const b of document.querySelectorAll('#mnav button[data-p]')) b.onclick = () => {
  const s = $('#side'), open = s.classList.contains('open') && $('#' + b.dataset.p).classList.contains('on');
  showPane(b.dataset.p); s.classList.toggle('open', !open);
  if (!open) detailOn(false);
};
function closeSheet() { $('#side').classList.remove('open'); }

$('#layers').innerHTML = LAYERS.map(([k, n]) => `<label class="lay"><span>${n}</span><input type="checkbox" id="ly-${k}" ${L[k] ? 'checked' : ''}></label>`).join('');
$('#layers').addEventListener('change', e => {
  const k = e.target.id.slice(3); L[k] = e.target.checked; store.set('layers', L);
  if (buildGroup) buildGroup.visible = L.budovy;
  if (fence) fence.visible = L.honitba;
  if (k === 'honitba') colorTrees();
  compose(); dirty = true;
});
function setBaseBtns() { for (const b of document.querySelectorAll('#baseSeg button')) b.setAttribute('aria-pressed', b.dataset.b === base); }
$('#baseSeg').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  base = b.dataset.b; store.set('base', base); setBaseBtns();
  if (!baseImgs[base]) {
    b.textContent = 'Načítám…';
    try { baseImgs[base] = await blobToImage(await fetchBytes('data/' + base + '.jpg', '', 1)); } catch { base = 'map'; }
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
  wind = b.dataset.w === 'off' || +b.dataset.w === wind ? null : +b.dataset.w;
  for (const x of $('#windrose').children) x.setAttribute('aria-pressed', x.dataset.w !== 'off' && +x.dataset.w === wind);
  if (selected) renderDetail();
  compose();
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
    pickBoundary();
    baseImgs.map = await blobToImage(await fetchBytes('data/map.jpg', 'Načítám mapu…', 9));
    if (base === 'orto') { try { baseImgs.orto = await blobToImage(await fetchBytes('data/orto.jpg', 'Načítám letecký snímek…', 14)); } catch { base = 'map'; } }
    setBaseBtns(); setExBtns();
    TEX = Math.min(4096, renderer.capabilities.maxTextureSize); S = TEX / SIZE;
    texCanvas = document.createElement('canvas'); texCanvas.width = texCanvas.height = TEX; tctx = texCanvas.getContext('2d');
    tex = new THREE.CanvasTexture(texCanvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    buildTerrain(); buildBuildings(); buildNames();
    doCompose();
    if (hot?.cam) { camera.position.fromArray(hot.cam); controls.target.fromArray(hot.tgt); if (hot.is2D) { is2D = true; controls.maxPolarAngle = 0.0001; $('#dim').textContent = '3D'; } restored = hot; }
    else { const v = viewPos(...HOME()); camera.position.copy(v.pos); controls.target.copy(v.target); }
    controls.update();
    $('#loader').style.display = 'none';
    pickBoundary(); renderList(); boundaryInfo(); renderSun();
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
let lastCam = '';
function loop(now) {
  requestAnimationFrame(loop);
  stepAnim(now);
  if (!fp.on) { controls.update(); keepAboveGround(); }
  const key = camera.position.toArray().map(v => v.toFixed(2)).join() + camera.rotation.toArray().slice(0, 3).map(v => (+v).toFixed(4)).join() + camera.fov;
  if (key !== lastCam) { lastCam = key; dirty = true; }
  if (!dirty) return;
  dirty = false;
  updateTreeLOD();
  if (lineMats.length) { const c = renderer.domElement; for (const m of lineMats) m.resolution.set(c.clientWidth, c.clientHeight); }
  renderer.render(scene, camera);
  updateLabels();
}
window.claude?.hot?.snapshot?.(hotState);
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
