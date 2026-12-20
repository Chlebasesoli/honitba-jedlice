// Samostatná verze mapy (mimo Claude): sdílená data ve Firebase (Firestore + přihlášení e-mailem).
// Poskytuje stejné rozhraní jako prostředí Claude: db (Firestore), user (id, can, profiles), assets (upload fotek).
const V = '10.12.5';
const SDK = ['app', 'auth', 'firestore'].map(m => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}-compat.js`);

const loadScript = src => new Promise((ok, err) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => err(new Error('Nepodařilo se načíst ' + src)); document.head.appendChild(s);
});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let fs, auth, me = null, role = null;

export async function connect(cfg) {
  for (const s of SDK) await loadScript(s);
  const fb = window.firebase;
  fb.initializeApp(cfg);
  auth = fb.auth();
  await auth.setPersistence(fb.auth.Auth.Persistence.LOCAL).catch(() => { });
  fs = fb.firestore();
  try { await fs.enablePersistence({ synchronizeTabs: true }); } catch { }   // zařízení se ukážou i bez signálu
  me = await signedIn();
  role = await gate(me);
  const db = fs;
  const user = {
    id: async () => me.uid,
    can: async what => what === 'data.write' ? role === 'edit' || role === 'admin' : true,
    profiles: async ids => {
      const out = {};
      await Promise.all(ids.map(async id => { try { const d = await fs.doc('profily/' + id).get(); if (d.exists) out[id] = d.data(); } catch { } }));
      return out;
    },
  };
  const assets = { upload: async blob => ({ id: (await fs.collection('fotky').add({ d: await toDataUrl(blob), t: Date.now(), autor: me.uid })).id }) };
  return { db, user, assets, role, email: me.email, signOut: () => auth.signOut().then(() => location.reload()) };
}

// fotka uložená v databázi jako data URL (max ~1 MB na dokument, proto zmenšená)
const cache = new Map();
export function photoUrl(id) {
  if (!cache.has(id)) cache.set(id, fs.doc('fotky/' + id).get().then(d => d.exists ? d.data().d : '').catch(() => ''));
  return cache.get(id);
}
async function toDataUrl(blob) {
  const bmp = await createImageBitmap(blob);
  for (const [px, q] of [[1400, 0.8], [1100, 0.74], [800, 0.7]]) {
    const k = Math.min(1, px / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const u = c.toDataURL('image/jpeg', q);
    if (u.length < 900_000) return u;
  }
  throw new Error('Fotka je moc velká.');
}

// ---------- správa členů (jen správce) ----------
export const members = {
  list: () => fs.collection('clenove').get().then(s => s.docs.map(d => ({ email: d.id, ...d.data() }))),
  set: (email, r) => fs.doc('clenove/' + email.trim().toLowerCase()).set({ role: r, pridal: me.email, t: Date.now() }),
  remove: email => fs.doc('clenove/' + email).delete(),
  requests: () => fs.collection('zadosti').get().then(s => s.docs.map(d => ({ email: d.id, ...d.data() })).sort((a, b) => b.t - a.t)),
  approve: async (email, r) => { await members.set(email, r); await fs.doc('zadosti/' + email).delete(); },
  reject: email => fs.doc('zadosti/' + email).delete(),
};

// ---------- přihlášení ----------
function signedIn() {
  return new Promise(ok => {
    const un = auth.onAuthStateChanged(u => { if (u) { un(); ok(u); } else showLogin(); });
  });
}
function screen(html) {
  let el = document.getElementById('login');
  if (!el) { el = document.createElement('div'); el.id = 'login'; document.body.appendChild(el); }
  document.getElementById('loader')?.remove();
  el.innerHTML = `<div class="lbox"><div class="lic"></div><h1>Honitba Jedlice</h1>${html}</div>`;
  return el;
}
function showLogin(mode = 'in', msg = '') {
  const reg = mode === 'reg';
  const el = screen(`<p class="lsub">${reg ? 'Založ si účet. Správce tě pak schválí.' : 'Přihlas se svým účtem člena spolku.'}</p>
   <form id="lf">${reg ? '<input id="lName" type="text" placeholder="Jméno a příjmení" autocomplete="name" required>' : ''}
   <input id="lMail" type="email" placeholder="E-mail" autocomplete="email" required>
   <input id="lPass" type="password" placeholder="Heslo${reg ? ' (aspoň 6 znaků)' : ''}" autocomplete="${reg ? 'new-password' : 'current-password'}" required minlength="6">
   <p class="lerr">${esc(msg)}</p>
   <button class="btn acc big" type="submit">${reg ? 'Založit účet' : 'Přihlásit'}</button></form>
   <div class="lrow"><button class="lnk" id="lSwap">${reg ? 'Už mám účet' : 'Nemám účet – registrovat'}</button>${reg ? '' : '<button class="lnk" id="lForgot">Zapomenuté heslo</button>'}</div>`);
  el.querySelector('#lSwap').onclick = () => showLogin(reg ? 'in' : 'reg');
  el.querySelector('#lForgot')?.addEventListener('click', async () => {
    const m = el.querySelector('#lMail').value.trim(); if (!m) return showLogin('in', 'Napiš nejdřív svůj e-mail.');
    try { await auth.sendPasswordResetEmail(m); showLogin('in', 'Poslali jsme ti e-mail s odkazem na nové heslo.'); } catch (e) { showLogin('in', czErr(e)); }
  });
  el.querySelector('#lf').onsubmit = async e => {
    e.preventDefault();
    const b = el.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Moment…';
    const mail = el.querySelector('#lMail').value.trim(), pass = el.querySelector('#lPass').value;
    try {
      if (reg) { const c = await auth.createUserWithEmailAndPassword(mail, pass); await c.user.updateProfile({ displayName: el.querySelector('#lName').value.trim() }); }
      else await auth.signInWithEmailAndPassword(mail, pass);
    } catch (err) { showLogin(mode, czErr(err)); }
  };
}
async function gate(u) {
  for (; ;) {
    let r = null;
    try { const d = await fs.doc('clenove/' + (u.email || '').toLowerCase()).get(); r = d.exists ? d.data().role || 'read' : null; } catch { r = null; }
    if (r) {
      fs.doc('profily/' + u.uid).set({ name: u.displayName || u.email.split('@')[0], email: u.email }, { merge: true }).catch(() => { });
      document.getElementById('login')?.remove();
      return r;
    }
    const em = (u.email || '').toLowerCase();
    await fs.doc('zadosti/' + em).set({ name: u.displayName || em.split('@')[0], uid: u.uid, t: Date.now() }).catch(() => { });
    await new Promise(ok => {
      const el = screen(`<p class="lsub">Účet <b>${esc(u.email)}</b> čeká na schválení.</p><p class="lsub">Správce mapy dostal tvoji žádost. Až ji schválí, ťukni na „Zkusit znovu“.</p>
        <button class="btn acc big" id="lRetry">Zkusit znovu</button><div class="lrow"><button class="lnk" id="lOut">Odhlásit</button></div>`);
      el.querySelector('#lRetry').onclick = ok;
      el.querySelector('#lOut').onclick = () => auth.signOut().then(() => location.reload());
    });
  }
}
function czErr(e) {
  const c = e?.code || '';
  return c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') ? 'Špatný e-mail nebo heslo.'
    : c.includes('email-already-in-use') ? 'Tenhle e-mail už účet má – přihlas se.'
      : c.includes('invalid-email') ? 'E-mail nevypadá správně.'
        : c.includes('weak-password') ? 'Heslo musí mít aspoň 6 znaků.'
          : c.includes('too-many-requests') ? 'Moc pokusů, zkus to za chvíli.'
            : c.includes('network') ? 'Není připojení k internetu.' : 'Něco se nepovedlo (' + c + ').';
}
