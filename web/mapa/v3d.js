// 3D pohled na leč: terén z info.png (4 m), povrch z mapových dlaždic, stromy podle růstových fází 2022.
// Otevírá ho index.html: V3D.open(kontext, číslo leče, stanoviště).
window.V3D = (() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/';
  const load = s => new Promise((ok, bad) => { const e = document.createElement('script'); e.src = s; e.onload = ok; e.onerror = () => bad(new Error(s)); document.head.appendChild(e) });
  const img = s => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s });
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let S = null, gen = 0;
  const box = () => document.getElementById('v3');
  const $ = s => box().querySelector(s);

  async function open(C, i, st) {
    const my = ++gen; close(true);
    box().hidden = false;
    $('.vt').textContent = C.H.lece[i].n; $('.vm').hidden = false; $('.vm').textContent = 'Skládám terén…'; $('.vi').innerHTML = ''; $('.vs').innerHTML = '';
    try {
      if (!window.THREE) await load(CDN + 'build/three.min.js');
      if (!THREE.OrbitControls) await load(CDN + 'examples/js/controls/OrbitControls.js');
      if (my !== gen) return;
      await build(C, i, my); if (my !== gen) return;
      $('.vm').hidden = true; look(st || '');
    } catch (e) { console.error(e); $('.vm').hidden = false; $('.vm').textContent = '3D pohled se nepodařilo spustit. Zkontrolujte připojení, nebo použijte mapu.' }
  }

  async function build(C, i, my) {
    const l = C.H.lece[i], pts = [...l.poly, ...(l.lin || []), ...l.st.map(s => [s.x, s.y])], pad = 320;
    const x0 = Math.min(...pts.map(p => p[0])) - pad, x1 = Math.max(...pts.map(p => p[0])) + pad, y0 = Math.min(...pts.map(p => p[1])) - pad, y1 = Math.max(...pts.map(p => p[1])) + pad;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, W = x1 - x0, Hh = y1 - y0;
    // výšky: vyhlazené a interpolované
    const nx = Math.ceil(W / 4) + 3, ny = Math.ceil(Hh / 4) + 3, raw = new Float32Array(nx * ny), Z = new Float32Array(nx * ny);
    let last = 600;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const q = C.info(x0 + (c - 1) * 4, y0 + (r - 1) * 4); if (q) last = q.h; raw[r * nx + c] = last }
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { let s = 0, w = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const R = r + a, K = c + b; if (R < 0 || K < 0 || R >= ny || K >= nx) continue; const k = a || b ? 1 : 3; s += raw[R * nx + K] * k; w += k } Z[r * nx + c] = s / w }
    const h = (x, y) => { const u = Math.max(0, Math.min(nx - 1.001, (x - x0) / 4 + 1)), v = Math.max(0, Math.min(ny - 1.001, (y - y0) / 4 + 1)), c = u | 0, r = v | 0, a = u - c, b = v - r; return (Z[r * nx + c] * (1 - a) + Z[r * nx + c + 1] * a) * (1 - b) + (Z[(r + 1) * nx + c] * (1 - a) + Z[(r + 1) * nx + c + 1] * a) * b };
    const base = h(cx, cy), V = (x, y, up = 0) => new THREE.Vector3(x - cx, h(x, y) - base + up, cy - y);
    // honitba jako ořez, za hranicí výšky nemáme
    const hon = C.D.hon, inside = (x, y, p = hon) => { let o = false; for (let a = 0, b = p.length - 1; a < p.length; b = a++) { const [X, Y] = p[a], [U, T] = p[b]; if ((Y > y) !== (T > y) && x < (U - X) * (y - Y) / (T - Y) + X) o = !o } return o };
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.autoClear = false; $('.vc').innerHTML = ''; $('.vc').appendChild(renderer.domElement);
    renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', '3D pohled na leč ' + l.n);
    const scene = new THREE.Scene(); scene.fog = new THREE.Fog('#cddde2', 900, 3200);
    scene.add(new THREE.HemisphereLight('#ffffff', '#6b6a4a', .85)); const sun = new THREE.DirectionalLight('#fff3d9', .75); sun.position.set(-500, 700, -350); scene.add(sun);
    { const q = new THREE.SphereGeometry(4600, 24, 16), c = [], lo = new THREE.Color('#dde6e4'), hi = new THREE.Color('#7fa9c4'), t = new THREE.Color(), p = q.attributes.position; for (let n = 0; n < p.count; n++) { t.copy(lo).lerp(hi, Math.pow(Math.max(0, p.getY(n) / 4600), .55)); c.push(t.r, t.g, t.b) } q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); scene.add(new THREE.Mesh(q, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))) }
    const people = new THREE.Scene(), top = new THREE.Scene(); people.add(new THREE.HemisphereLight('#ffffff', '#8a8468', .8)); { const q = new THREE.DirectionalLight('#fff3d9', .7); q.position.set(-500, 700, 350); people.add(q) }
    const cam = new THREE.PerspectiveCamera(50, 1, .3, 6000), ctl = new THREE.OrbitControls(cam, renderer.domElement); ctl.enableDamping = false; ctl.screenSpacePanning = false;
    const g = new THREE.PlaneGeometry(W, Hh, Math.ceil(W / 4), Math.ceil(Hh / 4)); g.rotateX(-Math.PI / 2);
    const P = g.attributes.position; for (let k = 0; k < P.count; k++) P.setY(k, h(P.getX(k) + cx, cy - P.getZ(k)) - base);
    const k = Math.min(2, 2048 / Math.max(W, Hh)), cw = Math.round(W * k), ch = Math.round(Hh * k), tx = {};
    async function tex(b, near) {
      const key = b + (near ? '1' : ''); if (tx[key]) return tx[key];
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const c = cv.getContext('2d'), [bx, by, ex, ey] = C.D.b, tw = (ex - bx) / 4, th = (ey - by) / 6, X = x => (x - x0) * k, Y = y => (y1 - y) * k;
      const path = (a, cl) => { c.beginPath(); a.forEach((p, n) => c[n ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); if (cl) c.closePath() };
      c.save(); path(hon, 1); c.clip(); c.fillStyle = '#b9c79a'; c.fillRect(0, 0, cw, ch);
      const job = []; for (let r = 0; r < 6; r++) for (let q = 0; q < 4; q++) { const tX = bx + q * tw, tY = ey - r * th; if (tX > x1 || tX + tw < x0 || tY < y0 || tY - th > y1 || !C.D.idx.includes(r + '_' + q)) continue; job.push(img(`b/${b}_${r}_${q}.jpg`).then(m => m && c.drawImage(m, X(tX), Y(tY), tw * k + 1, th * k + 1))) }
      await Promise.all(job); c.lineJoin = c.lineCap = 'round';
      const ln = (A, col, w, d) => { c.strokeStyle = col; c.lineWidth = w * k; c.setLineDash((d || []).map(v => v * k)); for (const a of A) { path(a); c.stroke() } c.setLineDash([]) };
      ln(C.D.tok, '#1d6fc0', 2); ln(C.D.neu, '#4a2f14', 1.6, [7, 5]); ln(C.D.udr, '#4a2f14', 6); ln(C.D.udr, '#fff6dc', 4);
      if (!near && l.poly.length) { path(l.poly, 1); c.globalAlpha = .16; c.fillStyle = l.c; c.fill(); c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 8 * k; c.stroke(); c.strokeStyle = l.c; c.lineWidth = 5 * k; c.stroke() }
      if (!near && l.lin) ln([l.lin], l.c, 5, [3, 10]);
      c.restore(); path(hon, 1); c.strokeStyle = '#8f0e20'; c.lineWidth = 5 * k; c.stroke();
      const t = new THREE.CanvasTexture(cv); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return tx[key] = t;
    }
    const mat = new THREE.MeshBasicMaterial({ map: await tex('por'), alphaTest: .5, side: THREE.DoubleSide }); if (my !== gen) { renderer.dispose(); return }
    const uN = { value: 0 }; mat.onBeforeCompile = q => { q.uniforms.uN = uN;
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vG; uniform float uN; float hs(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.7);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{ float d=distance(cameraPosition,vG),k=exp(-d/90.); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.30,.36,.17),vec3(.40,.31,.19),smoothstep(.35,.7,ns(vG.xz*.16))),uN*.68*step(.5,diffuseColor.a)); float n=ns(vG.xz*.45)*.5+ns(vG.xz*2.1+7.)*.3*exp(-d/45.)+ns(vG.xz*8.)*.3*exp(-d/14.); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*(.62+.75*n),k); }`);
    };
    scene.add(new THREE.Mesh(g, mat));
    // stromy: hustota a výška podle růstové fáze, rozmístění je náhodné
    const forest = new THREE.Group(); scene.add(forest); {
      let seed = 7 + i; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const road = new Set(), mark = (a, w) => { for (let n = 1; n < a.length; n++) { const [ax, ay] = a[n - 1], [ux, uy] = a[n], L = Math.hypot(ux - ax, uy - ay), m = Math.ceil(L / 2) || 1; for (let j = 0; j <= m; j++) { const X = ax + (ux - ax) * j / m, Y = ay + (uy - ay) * j / m; for (let p = -w; p <= w; p++) for (let q = -w; q <= w; q++) road.add(Math.round(X / 3) + p + '_' + (Math.round(Y / 3) + q)) } } };
      C.D.udr.forEach(a => mark(a, 1)); C.D.neu.forEach(a => mark(a, 0)); if (l.post) for (let u = 0; u < NH; u++) { const a = []; for (let t = 0; t <= 1.001; t += .05) a.push(way(l, (u + .5) / NH, t)); mark(a, 1) }
      const HT = [0, [1.2, 2.8], [3.5, 5.5], [8, 14], [16, 21], [22, 28]], SP = [0, 9, 6, 6.5, 8.5, 10], con = [], dec = [];
      for (let f = 1; f < 6; f++) { const s = SP[f]; for (let y = y0; y < y1; y += s) for (let x = x0; x < x1; x += s) {
        const X = x + (rnd() - .5) * s * .9, Y = y + (rnd() - .5) * s * .9, q = C.info(X, Y); if (!q || q.f !== f || q.z === 1 && rnd() < .5 || q.z === 4) continue;
        if (road.has(Math.round(X / 3) + '_' + Math.round(Y / 3)) || !inside(X, Y) || l.st.some(t => Math.hypot(t.x - X, t.y - Y) < 13)) continue;
        (q.d === 2 || q.d === 4 || q.d === 5 ? dec : con).push([X, Y, HT[f][0] + rnd() * (HT[f][1] - HT[f][0]), q.d, rnd()]) } }
      const put = (A, geo, w, col, lift) => { if (!A.length) return; const M = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#fff', vertexColors: !!geo.attributes.color }), A.length), o = new THREE.Object3D(), c = new THREE.Color(); A.forEach(([x, y, H, d, r, thick], n) => { o.position.copy(V(x, y, -.3)); const R = thick || Math.max(.7, H * w); if (lift) { const b = H > 15 ? H * .38 : H > 7 ? H * .12 : 0; o.position.y += b; H -= b } o.scale.set(R, H, R); o.rotation.y = r * 6; o.updateMatrix(); M.setMatrixAt(n, o.matrix); M.setColorAt(n, c.set(col(d)).offsetHSL(0, 0, (r - .5) * .07)) }); M.frustumCulled = false; forest.add(M) };
      const shade = q => { const p = q.attributes.position, c = []; for (let n = 0; n < p.count; n++) { const v = .62 + .7 * Math.max(0, Math.min(1, p.getY(n))); c.push(v, v, v) } q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)) };
      const cone = new THREE.ConeGeometry(1, 1, 7); cone.translate(0, .5, 0); shade(cone); put(con, cone, .15, d => d === 3 ? '#4d7a6a' : '#2f6240', 1);
      const stem = new THREE.CylinderGeometry(.6, 1, 1, 5, 1, true); stem.translate(0, .5, 0); const st = (A, u, w, c) => put(A.filter(t => t[2] > 7).map(t => [t[0], t[1], t[2] * u, t[3], t[4], t[2] * w]), stem, 0, () => c);
      st(con, .5, .011, '#6b5442'); st(dec, .6, .013, '#8a8478');
      const ball = new THREE.IcosahedronGeometry(1, 0); ball.scale(1, .36, 1); ball.translate(0, .62, 0); shade(ball); put(dec, ball, .24, d => d === 2 ? '#b8793a' : '#a58d4e');
    }
    // obrys leče jako průsvitná stěna
    if (l.poly.length) { const a = [], ix = [], E = []; l.poly.forEach((p, n) => { const q = l.poly[(n + 1) % l.poly.length], m = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 8)); for (let j = 0; j < m; j++) E.push([p[0] + (q[0] - p[0]) * j / m, p[1] + (q[1] - p[1]) * j / m]) }); E.push(E[0]);
      E.forEach((p, n) => { const v = V(...p); a.push(v.x, v.y - 1, v.z, v.x, v.y + 34, v.z); if (n) { const o = n * 2; ix.push(o - 2, o - 1, o, o - 1, o + 1, o) } });
      const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); w.setIndex(ix); const M = new THREE.Mesh(w, new THREE.MeshBasicMaterial({ color: l.c, transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false })); scene.add(M);
      const e = new THREE.Line(new THREE.BufferGeometry().setFromPoints(E.map(p => V(...p, 34))), new THREE.LineBasicMaterial({ color: l.c })); scene.add(e); S = { wall: [M, e] } } else S = { wall: [] };
    // šipky nad terénem
    const over = new THREE.Group(), wh = new THREE.Group(); scene.add(over); over.add(wh);
    const arrow = (x, y, deg, len, w, up, col, par) => { const a = (deg + C.NA) * Math.PI / 180, d = [Math.sin(a), Math.cos(a)], n = [Math.cos(a), -Math.sin(a)], q = (s, t) => V(x + d[0] * s + n[0] * t, y + d[1] * s + n[1] * t, up), v = [q(0, -w / 2), q(0, w / 2), q(len * .62, w / 2), q(len * .62, -w / 2), q(len * .62, w * 1.4), q(len, 0), q(len * .62, -w * 1.4)], b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap(t => [t.x, t.y, t.z]), 3)); b.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6]); const M = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: .95 })); M.renderOrder = 5; par.add(M) };
    for (const a of C.tlak(l)) if (a.length === 2) arrow(a[0][0] + 90 * Math.sin((l.tlak + C.NA) * Math.PI / 180), a[0][1] + 90 * Math.cos((l.tlak + C.NA) * Math.PI / 180), l.tlak, 110, 9, 12, '#ffffff', wh);
    const tags = {}, near = new THREE.Group(); scene.add(near);
    for (const s of l.st) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.beginPath(); c.arc(64, 64, 56, 0, 7); c.fillStyle = s.s == null ? '#fff' : l.c; c.fill(); c.lineWidth = s.s == null ? 14 : 8; c.strokeStyle = s.s == null ? l.c : '#fff'; c.stroke(); c.fillStyle = s.s == null ? '#1b2a21' : '#fff'; c.font = '700 54px Barlow,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.n, 64, 68);
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), sizeAttenuation: false, depthTest: false, transparent: true })); m.position.copy(V(s.x, s.y, 38)); m.renderOrder = 9; m.userData = s.n; m.center.set(.5, 0); top.add(m); tags[s.n] = m;
if (s.s != null) arrow(s.x + 14 * Math.sin((s.s + C.NA) * Math.PI / 180), s.y + 14 * Math.cos((s.s + C.NA) * Math.PI / 180), s.s, 62, 8, 10, l.c, over);
    }
    // lidé a psi: v dálce zvětšení, aby byli vidět
    const crew = [];
    for (const s of l.st) { const f = person(s.s == null ? 'zast' : 'strel', l.c), dir = ((s.s == null ? l.tlak + 180 : s.s) + C.NA) * Math.PI / 180, hi = /Kazatelna/.test(s.m) ? seat(f) : null; const m = hi || f; m.rotation.y = -dir; m.position.copy(V(s.x, s.y)); people.add(m); crew.push({ m, f, hi, n: s.n, k: 1 }) }
    const beat = []; if (l.post) { for (let u = 0; u < NH; u++) { const m = person('honec', l.c); people.add(m); const c = { m, f: m, u: (u + .5) / NH, k: 1, ph: u * 1.7 }; beat.push(c); crew.push(c) } for (let u = 0; u < ND; u++) { const m = dog(); people.add(m); const c = { m, f: m, u: ND < 2 ? .5 : .2 + .6 * u / (ND - 1), k: 1.35, ph: u * 2.1, pes: 1 }; beat.push(c); crew.push(c) } }
    const ghost = new THREE.MeshBasicMaterial({ color: '#ff8a1f', transparent: true, opacity: .72, depthTest: false, depthWrite: false });
    const line = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.BackSide, depthTest: true }), off = { value: .05 };
    line.onBeforeCompile = q => { q.uniforms.off = off; q.vertexShader = 'uniform float off;\n' + q.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 nn = projectionMatrix * vec4(normalMatrix * normal, 0.); gl_Position.xy += normalize(nn.xy + 1e-5) * off * gl_Position.w;') };
    if (beat.length) { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 84; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(42, 4); c.lineTo(258, 4); c.arc(258, 42, 38, -Math.PI / 2, Math.PI / 2); c.lineTo(42, 80); c.arc(42, 42, 38, Math.PI / 2, Math.PI * 1.5); c.fill(); c.fillStyle = '#b03a06'; c.font = '700 48px Barlow,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Honci', 150, 45); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), sizeAttenuation: false, depthTest: false, transparent: true })); m.center.set(.5, 0); top.add(m); tags['@honci'] = m }
    const RG = []; people.traverse(o => { if (o.userData.ring) RG.push(o) }); const rings = v => RG.forEach(o => o.visible = v && !S.at);
    const pose = () => { rings(1); wh.visible = S.t < .15;
      const T = S.t, k = S.at ? .034 : .056, v = new THREE.Vector3();
      for (const c of beat) { let p = way(l, c.u, T), d = way(l, c.u, Math.min(1, T + .02)), o = way(l, c.u, Math.max(0, T - .02)), a = Math.atan2(d[0] - o[0], d[1] - o[1]);
        if (c.pes) { const z = S.at === '@honci' ? 3.5 : 7, w = Math.sin(T * 55 + c.ph), g = (c.s || 1) * 1.5 + 9 + 5 * Math.sin(T * 38 + c.ph); p = [p[0] + Math.sin(a) * g + Math.cos(a) * w * z, p[1] + Math.cos(a) * g - Math.sin(a) * w * z]; a += Math.cos(T * 55 + c.ph) * .8 }
        c.m.position.copy(V(p[0], p[1])); c.m.rotation.y = -a; const w = S.play ? Math.sin(performance.now() / (c.pes ? 75 : 170) + c.ph) * (c.pes ? .7 : .5) : c.pes ? .15 : .28; c.f.userData.leg.forEach((q, n) => q.rotation.x = (n % 3 ? -w : w)) }
      for (const c of crew) { const d = cam.position.distanceTo(c.m.position), s = Math.max(1, d * k / 1.8) * (d * k > 1.8 ? c.k : 1); c.s = s; c.m.scale.setScalar(s); if (c.hi) { const N = !!S.at && s < 6, u = c.hi.userData; u.legs.visible = N; u.up.position.y = N ? 3.8 / Math.max(1, s * .6) : 0; u.legs.scale.y = u.up.position.y / 3.8 || 1; u.up.children.forEach(q => q.visible = N || q === c.f) } c.m.visible = c.n !== S.at || !c.n;
        const g = c.n && tags[c.n]; if (g) { v.copy(c.m.position); v.y += (c.hi ? c.hi.userData.up.position.y + 2.7 : 2.05) * s; g.position.copy(v) } }
      const g = tags['@honci']; if (g) { const c = beat[NH >> 1]; g.position.copy(c.m.position); g.position.y += 2.1 * c.s }
    };
    let q = 0; const draw = () => { q = 0; if (!S || S.my !== my) return; pose(); renderer.clear(); renderer.render(scene, cam); if (S.at) { people.overrideMaterial = ghost; renderer.render(people, cam) } else { renderer.clearDepth(); off.value = .0042; people.overrideMaterial = line; rings(0); renderer.render(people, cam); rings(1); renderer.clearDepth() } people.overrideMaterial = null; renderer.render(people, cam); renderer.render(top, cam) }, ask = () => { if (!q) q = requestAnimationFrame(draw) };
    const size = () => { const r = $('.vc').getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); const f = .05 * (cam.fov / 50) * Math.min(1, 700 / r.height); for (const n in tags) tags[n].scale.set(n[0] === '@' ? f * 3 : f, n[0] === '@' ? f * .84 : f, 1); ask() };
    const ro = new ResizeObserver(size); ro.observe($('.vc')); ctl.addEventListener('change', ask);
    Object.assign(S, { t: .05, uN, play: 0, people, top, beat, crew, my, C, i, l, renderer, scene, cam, ctl, V, h, base, cx, cy, W, Hh, tags, forest, over, near, arrow, mat, tex, ask, size, ro, ground: 'por', at: '' });
    // klepnutí na značku
    let dn = null; const el = renderer.domElement; el.addEventListener('pointerdown', e => dn = [e.clientX, e.clientY]); el.addEventListener('pointerup', e => { if (!dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 7) return; const r = el.getBoundingClientRect(); let b = null, bd = 34; for (const n in tags) { if (!tags[n].visible) continue; const v = tags[n].position.clone().project(cam); if (v.z > 1) continue; const d = Math.hypot((v.x + 1) / 2 * r.width - (e.clientX - r.left), (1 - v.y) / 2 * r.height - 14 - (e.clientY - r.top)); if (d < bd) { bd = d; b = n } } if (b) look(b) });
    size();
  }

  function fly(pos, tar, fin) {
    const { cam, ctl } = S, my = S.my, a = cam.position.clone(), b = ctl.target.clone(), t0 = performance.now(); ctl.enabled = false; ctl.minDistance = 0; ctl.maxDistance = Infinity; ctl.minPolarAngle = 0; ctl.maxPolarAngle = Math.PI;
    const D = calm || !S.ready ? 0 : 900; S.ready = true;
    const step = now => { if (!S || S.my !== my) return; let t = D ? Math.min(1, (now - t0) / D) : 1; t = t * t * (3 - 2 * t); cam.position.lerpVectors(a, pos, t); ctl.target.lerpVectors(b, tar, t); cam.lookAt(ctl.target); S.ask(); if (t < 1) requestAnimationFrame(step); else { fin(); ctl.enabled = true; ctl.update(); S.ask() } };
    step(t0);
  }

  async function ground() { const t = S, g = S.ground, n = !!S.at, m = await S.tex(g, n); if (S !== t || S.ground !== g || !!S.at !== n) return; S.mat.map = m; S.uN.value = n ? 1 : 0; S.ask() }

  function look(n) {
    if (!S) return; const { l, C, V, ctl } = S, s = l.st.find(q => q.n === n), hon = n === '@honci' && l.post; S.at = s || hon ? n : ''; S.back = 0; ground();
    S.wall.forEach(m => m.visible = !s && !hon); S.over.visible = !s && !hon; S.near.clear();
for (const k in S.tags) S.tags[k].visible = k !== n;
    if (s) {
      const high = /Kazatelna/.test(s.m) ? 5.5 : 1.7, dir = ((s.s == null ? l.tlak + 180 : s.s) + C.NA) * Math.PI / 180, e = V(s.x, s.y, high), d = new THREE.Vector3(Math.sin(dir), 0, -Math.cos(dir)), f = V(s.x + d.x * 60, s.y - d.z * 60, high);
      const v = f.sub(e).normalize(); if (s.s != null) { S.arrow(s.x + d.x * 5, s.y - d.z * 5, s.s, 16, 1.2, .35, l.c, S.near); for (const R of [50, 100]) ring(s, R, dir) }
      S.cam.fov = 62; S.size(); S.eye = [e, v]; fly(e, e.clone().add(v), () => { ctl.minDistance = ctl.maxDistance = 1; ctl.enablePan = ctl.enableZoom = false; ctl.rotateSpeed = -.35; ctl.minPolarAngle = .9; ctl.maxPolarAngle = 2.1 });
    } else if (hon) {
      const p = way(l, .5, S.t), d = way(l, .5, Math.min(1, S.t + .03)), o = way(l, .5, Math.max(0, S.t - .03)), a = Math.atan2(d[0] - o[0], d[1] - o[1]), t = V(p[0] + Math.sin(a) * 5, p[1] + Math.cos(a) * 5, 1.2), c = V(p[0] - Math.sin(a - .3) * 7.5, p[1] - Math.cos(a - .3) * 7.5, 3.1);
      S.cam.fov = 58; S.size(); S.fol = null; fly(c, t, () => { ctl.minDistance = 4; ctl.maxDistance = 60; ctl.enablePan = false; ctl.enableZoom = true; ctl.rotateSpeed = .6; ctl.minPolarAngle = .2; ctl.maxPolarAngle = 1.5 });
    } else {
      const P = l.poly.length ? l.poly : l.st.map(q => [q.x, q.y]), mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length, r = Math.max(...P.map(p => Math.hypot(p[0] - mx, p[1] - my))), t = V(mx, my), a = (l.tlak + C.NA) * Math.PI / 180, k = r * (S.cam.aspect < 1 ? 1.62 / Math.max(.55, S.cam.aspect) : 2.08);
      S.cam.fov = 50; S.size(); fly(new THREE.Vector3(t.x + Math.sin(a) * k * .8, t.y + k * .72, t.z - Math.cos(a) * k * .8), t, () => { ctl.minDistance = 60; ctl.maxDistance = 2600; ctl.enablePan = ctl.enableZoom = true; ctl.rotateSpeed = .7; ctl.minPolarAngle = 0; ctl.maxPolarAngle = 1.5 });
    }
    ui();
  }

  // --- honci: cesta lečí, u = místo v řadě 0–1, t = postup 0–1
  const NH = 5, ND = 3;
  function way(l, u, t) {
    const R = l.post.map(([a, b]) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]), M = l.post.map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), L = [0];
    for (let n = 1; n < M.length; n++) L.push(L[n - 1] + Math.hypot(M[n][0] - M[n - 1][0], M[n][1] - M[n - 1][1]));
    const d = t * L[L.length - 1]; let n = 1; while (n < L.length - 1 && d > L[n]) n++; const f = (d - L[n - 1]) / (L[n] - L[n - 1]);
    return [R[n - 1][0] + (R[n][0] - R[n - 1][0]) * f, R[n - 1][1] + (R[n][1] - R[n - 1][1]) * f];
  }
  const M_ = c => new THREE.MeshLambertMaterial({ color: c });
  const part = (g, geo, col, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, M_(col)); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m };
  const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n), bx = (a, b, c) => new THREE.BoxGeometry(a, b, c);
  // postava 1,8 m, dívá se k -z
  function person(typ, col) {
    const g = new THREE.Group(), leg = [], H = typ === 'honec', Z = typ === 'zast', or = '#ff6a13', kab = H ? '#5a5140' : '#86a262';
    for (const sx of [-1, 1]) { const q = new THREE.Group(); q.position.set(sx * .1, .86, 0); part(q, cyl(.085, .07, .8), H ? '#4b4a3c' : '#66754a', 0, -.4, 0); part(q, bx(.13, .12, .27), '#2a211a', 0, -.8, -.05); g.add(q); leg.push(q) }
    const body = cyl(.2, .235, .62, 10); body.scale(1, 1, .68); part(g, body, H || Z ? or : kab, 0, 1.15, 0);
    if (H || Z) { const b = cyl(.226, .23, .06, 10); b.scale(1, 1, .7); part(g, b, '#f4f2c8', 0, 1.06, 0) } else { const b = cyl(.222, .226, .1, 10); b.scale(1, 1, .7); part(g, b, '#5b3a1e', 0, .9, 0) }
    part(g, cyl(.055, .06, .1), '#d9a37e', 0, 1.5, 0); part(g, new THREE.SphereGeometry(.115, 10, 8), '#dfac88', 0, 1.61, 0);
    part(g, cyl(.21, .22, .025, 12), H ? or : '#5d7544', 0, 1.67, 0); part(g, cyl(.1, .135, .13, 10), H ? or : '#5d7544', 0, 1.74, 0); if (!H) part(g, cyl(.14, .15, .08, 10), or, 0, 1.715, 0);
    const arm = (x, z, rx, rz) => { const q = new THREE.Group(); q.position.set(x, 1.4, z); q.rotation.set(rx, 0, rz); part(q, cyl(.06, .05, .52), kab, 0, -.26, 0); part(q, new THREE.SphereGeometry(.055, 6, 5), '#dfac88', 0, -.54, 0); g.add(q) };
    if (H) { arm(-.25, 0, .35, -.15); arm(.25, 0, 1.0, .1); part(g, cyl(.016, .02, 1.35, 5), '#8a6236', .3, .75, -.5, -.08) }
    else if (Z) { arm(-.25, 0, .1, -.18); arm(.25, 0, 2.7, .1); part(g, cyl(.014, .014, .9, 5), '#e8dcc0', .3, 2.2, -.24); part(g, bx(.42, .28, .02), or, .52, 2.5, -.24) }
    else { arm(-.24, 0, .95, .35); arm(.24, 0, .75, -.35); const q = new THREE.Group(); q.position.set(.02, 1.18, -.33); q.rotation.z = .75; part(q, bx(.06, .42, .09), '#6b4423', 0, -.3, 0); part(q, cyl(.015, .017, .78, 6), '#1c1c1e', 0, .28, 0); part(q, cyl(.025, .025, .28, 6), '#1c1c1e', 0, .05, -.07); g.add(q) }
    base_(g, H ? '#ffffff' : col); g.userData.leg = leg; return g;
  }
  const base_ = (g, col, r = .62) => { const m = new THREE.Mesh(new THREE.RingGeometry(r * .74, r, 24), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = .06; m.userData.ring = 1; g.add(m) };
  function dog() {
    const g = new THREE.Group(), leg = [], b = '#241d19', t = '#a5652f';
    const tr = cyl(.13, .11, .62, 8); tr.rotateX(Math.PI / 2); part(g, tr, b, 0, .47, 0); const ve = cyl(.145, .135, .3, 8); ve.rotateX(Math.PI / 2); part(g, ve, '#ff6a13', 0, .475, -.05);
    part(g, cyl(.07, .09, .24), b, 0, .6, -.36, -.8); part(g, new THREE.SphereGeometry(.1, 8, 6), b, 0, .7, -.46); part(g, bx(.08, .075, .16), t, 0, .67, -.57);
    for (const x of [-1, 1]) part(g, bx(.025, .15, .09), '#1a1512', x * .1, .66, -.43, 0, x * .15);
    part(g, cyl(.012, .03, .4, 5), b, 0, .6, .46, .75);
    for (const [x, z] of [[-1, -.22], [1, -.22], [-1, .24], [1, .24]]) { const q = new THREE.Group(); q.position.set(x * .075, .42, z); part(q, cyl(.035, .025, .42, 6), t, 0, -.21, 0); g.add(q); leg.push(q) }
    g.userData.leg = leg; return g;
  }
  // kazatelna, postava nahoře
  function seat(f) {
    const g = new THREE.Group(), legs = new THREE.Group(), up = new THREE.Group(), w = '#7a5a38'; for (const x of [-1, 1]) for (const z of [-1, 1]) part(legs, cyl(.07, .08, 3.8, 6), w, x * .85, 1.9, z * .85); for (let n = 0; n < 9; n++) part(legs, bx(.5, .05, .05), w, 0, .4 + n * .4, 1.0); for (const x of [-.25, .25]) part(legs, bx(.05, 3.8, .05), w, x, 1.9, 1.0);
    part(up, bx(1.9, .08, 1.9), w, 0, 0, 0); for (const [x, z, a, c] of [[0, -.92, 1.9, .06], [.92, 0, .06, 1.9], [-.92, 0, .06, 1.9]]) part(up, bx(a, .75, c), '#8c6a44', x, .42, z); for (const x of [-1, 1]) for (const z of [-1, 1]) part(up, bx(.08, 2.3, .08), w, x * .9, 1.15, z * .9); part(up, bx(2.2, .08, 2.3), '#4a4238', 0, 2.35, 0, .1); up.position.y = 3.8; up.add(f); f.rotation.y = 0; g.add(legs, up); g.userData = { legs, up }; return g;
  }
  // postup leče
  function setT(t) { const o = S.at === '@honci' ? way(S.l, .5, S.t) : null; S.t = Math.max(0, Math.min(1, t)); if (o) { const n = way(S.l, .5, S.t), d = S.V(...n).sub(S.V(...o)); S.cam.position.add(d); S.ctl.target.add(d); const c = S.cam.position, m = S.h(c.x + S.cx, S.cy - c.z) - S.base + .9; if (c.y < m) c.y = m; S.cam.lookAt(S.ctl.target) } S.ask() }
  function play(on) {
    const my = S.my; S.play = on ? 1 : 0; if (on && S.t > .995) setT(0); let last = performance.now(); const D = S.at === '@honci' ? 90 : 32;
    const id = S.pid = (S.pid || 0) + 1, step = now => { if (!S || S.my !== my || !S.play || S.pid !== id) return; const dt = Math.min(.1, (now - last) / 1000); last = now; setT(S.t + dt / D); $('.vp input').value = S.t * 1000; if (S.t >= 1) { S.play = 0; bar(); S.ask() } else requestAnimationFrame(step) };
    bar(); S.ask(); if (on) requestAnimationFrame(step);
  }
  function bar() { const p = $('.vp'); p.hidden = !S.l.post; p.style.display = S.l.post ? '' : 'none'; $('[data-v=hraj]').textContent = S.play ? 'Zastavit' : S.t > .995 ? 'Přehrát znovu' : 'Přehrát leč'; $('.vp input').value = S.t * 1000; const o = $('[data-v=oto]'); o.hidden = !S.l.st.some(q => q.n === S.at); if (!S.back) o.textContent = 'K honcům' }

  // oblouk ve vzdálenosti R metrů, ±30° od směru střelby
  function ring(s, R, dir) {
    const { V, near } = S, a = []; for (let t = -30; t <= 30; t += 3) { const q = dir + t * Math.PI / 180; a.push(V(s.x + Math.sin(q) * R, s.y + Math.cos(q) * R, .3)) }
    const m = new THREE.Line(new THREE.BufferGeometry().setFromPoints(a), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: .9 })); m.renderOrder = 6; near.add(m);
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 72; const c = cv.getContext('2d'); c.font = '700 50px Barlow,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 9; c.strokeStyle = '#1b2a21'; c.strokeText(R + ' m', 96, 38); c.fillStyle = '#fff'; c.fillText(R + ' m', 96, 38);
    const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), sizeAttenuation: false, depthTest: false, transparent: true })); p.scale.set(.15, .056, 1); p.position.copy(a[R < 75 ? 5 : a.length - 6]); p.position.y += R * .03; p.renderOrder = 7; near.add(p);
  }

  function ui() {
    const { l, C, i } = S, s = l.st.find(q => q.n === S.at), e = C.esc, me = C.moje(i);
    const hon = S.at === '@honci', role = s && (S.back ? 'Do leče se nestřílí' : s.s == null ? 'Zástava, nestřílí se' : 'Střelba ' + C.SM[s.s]);
    $('.vt').textContent = s ? `${s.n}: ${s.m}` : hon ? `Honci: ${l.n}` : `${l.zal ? 'Záloha' : i + 1 + '. leč'}: ${l.n}`;
    $('.vi').innerHTML = s ? `<b>${role}</b>${s.o ? `<p class="warnb">${e(s.o)}</p>` : ''}<p>Tažením se rozhlédnete. Oranžový stín je člověk nebo pes za překážkou. Postavy v dálce jsou zvětšené, stromy přibližné, čáry ukazují jen vzdálenost. Výhled a bezpečný směr ověřte na místě.</p>` : hon ? `<p>${e(l.honci)} Počet podle návrhu: ${NH} honců a ${ND} psi.</p>` : `<p>${l.st.filter(q => q.s != null).length} střelců${(z => z > 1 ? `, ${z} zástavy s praporkem` : z ? ', zástava s praporkem' : '')(l.st.filter(q => q.s == null).length)}, ${NH} honců a ${ND} psi. Barevná šipka je směr střelby. Klepnutím na číslo se postavíte na stanoviště.</p>`;
    $('.vs').innerHTML = `<button data-n="" aria-pressed="${!S.at}">Celá leč</button>` + (l.post ? `<button data-n="@honci" aria-pressed="${hon}">Honci</button>` : '') + l.st.map(q => `<button data-n="${e(q.n)}" aria-pressed="${q.n === S.at}">${e(q.n)}${me === q.n ? ' (moje)' : ''}</button>`).join(''); bar();
    $('[data-v=les]').setAttribute('aria-pressed', S.forest.visible); $('[data-v=ort]').setAttribute('aria-pressed', S.ground === 'ort');
    const b = $('.vs [aria-pressed=true]'), g = $('.vs'); g.scrollLeft = b.offsetLeft - g.offsetLeft - 60; box().style.setProperty('--sc', l.c);
  }

  async function act(v) {
    if (v === 'x') return close(); if (!S || !S.tex) return;
    if (v === 'les') S.forest.visible = !S.forest.visible;
    if (v === 'hraj') return play(!S.play);
    if (v === 'oto' && S.eye) { S.back = !S.back; ui(); const [p, d] = S.eye; $('[data-v=oto]').textContent = S.back ? 'Ke střelbě' : 'K honcům'; return fly(p, p.clone().add(S.back ? (S.l.post ? S.V(...way(S.l, .5, S.t), 2).sub(p).normalize() : d.clone().negate()) : d), () => { S.ctl.minDistance = S.ctl.maxDistance = 1; S.ctl.minPolarAngle = .9; S.ctl.maxPolarAngle = 2.1 }) }
    if (v === 'ort') { S.ground = S.ground === 'ort' ? 'por' : 'ort'; ground() }
    ui(); S.ask();
  }
  function close(keep) {
    if (S && S.renderer) { S.ro.disconnect(); S.ctl.dispose(); [S.scene, S.people, S.top].forEach(q => q.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose() } })); S.renderer.dispose(); S.renderer.forceContextLoss(); S.renderer.domElement.remove() }
    S = null; if (!keep) { gen++; box().hidden = true }
  }
  document.addEventListener('click', e => { const t = e.target.closest('#v3 button'); if (!t) return; if (t.dataset.v) act(t.dataset.v); else if ('n' in t.dataset) look(t.dataset.n) });
  document.addEventListener('input', e => { if (S && S.l && e.target.matches('#v3 .vp input')) { S.play = 0; setT(e.target.value / 1000); const v = e.target.value; bar(); e.target.value = v } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !box().hidden) { close(); e.stopPropagation() } }, true);
  return { open, close, get stav() { return S } };
})();
