// Vstup do porostní mapy: stejné přihlášení jako 3D mapa. Repozitář je veřejný, proto jsou zařízení, slaniska,
// úlovky, kryty a naháňky jen v databázi (nastaveni/porostni-mapa), kterou pravidla pustí jen členům.
import { FIREBASE } from '../config.js';
import { connect } from '../standalone.js';
const DOC = 'nastaveni/porostni-mapa', KLICE = ['z', 'sn', 'u', 'kry', 'ak'];

export async function data() {
  const [pub, sa] = await Promise.all([fetch('data.json').then(r => r.json()), connect(FIREBASE)]);
  const zapis = sa.role === 'admin' || sa.role === 'edit';
  let s = await sa.db.doc(DOC).get();
  if (zapis && (!s.exists || location.hash === '#nahrat')) { await nahraj(sa, s.exists); s = await sa.db.doc(DOC).get(); }
  const tajne = s.exists ? JSON.parse(s.data().json) : {};
  for (const k of KLICE) pub[k] = Array.isArray(tajne[k]) ? tajne[k] : [];
  return pub;
}

function nahraj(sa, uz) {
  return new Promise(hotovo => {
    const el = document.createElement('div'); el.id = 'login';
    el.innerHTML = `<div class="lbox"><div class="lic"></div><h1>Data porostní mapy</h1>
      <p class="lsub">${uz ? 'Nový soubor nahradí současná data.' : 'V databázi ještě nejsou zařízení, úlovky ani naháňka.'} Vyberte soubor <b>jedlice-data.json</b>. Uvidí je jen schválení členové.</p>
      <label class="btn">Vybrat soubor<input type="file" accept=".json,application/json"></label><p class="lerr" role="alert"></p>
      <div class="lrow"><button class="lnk">Pokračovat bez nahrání</button></div></div>`;
    document.body.appendChild(el);
    const konec = () => { el.remove(); if (location.hash === '#nahrat') history.replaceState(null, '', location.pathname); hotovo(); };
    el.querySelector('.lnk').onclick = konec;
    el.querySelector('input').onchange = async e => {
      const f = e.target.files[0], err = el.querySelector('.lerr'); if (!f) return; err.textContent = 'Nahrávám…';
      try {
        const d = JSON.parse(await f.text()); if (!KLICE.every(k => Array.isArray(d[k]))) throw new Error('jiný soubor');
        await sa.db.doc(DOC).set({ json: JSON.stringify(Object.fromEntries(KLICE.map(k => [k, d[k]]))), t: Date.now(), autor: sa.email }); konec();
      } catch (x) { console.error(x); err.textContent = x.code === 'permission-denied' ? 'Databáze zápis nepovolila. Zkontrolujte pravidla ve Firebase.' : 'Tohle není soubor s daty mapy, nebo se nahrání nepovedlo. Zkuste to znovu.'; }
      e.target.value = '';
    };
  });
}
