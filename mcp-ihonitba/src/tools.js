// Nástroje, které konektor nabízí Claudovi.
import { asList, IhonitbaError } from './ihonitba.js';

// ---------- pomocné funkce ----------

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Zkrátí velké objekty, aby odpověď nezahltila konverzaci (dlouhé texty, obří pole, geometrie). */
export function slim(value, depth = 0) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'string' && value.length > 1500) return `${value.slice(0, 1500)}… (zkráceno)`;
    return value;
  }
  if (depth > 5) return Array.isArray(value) ? `[${value.length} položek]` : '{…}';
  if (Array.isArray(value)) {
    const limit = depth === 0 ? 500 : 40;
    const out = value.slice(0, limit).map((v) => slim(v, depth + 1));
    if (value.length > limit) out.push(`… a dalších ${value.length - limit} položek`);
    return out;
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (['geometry', 'geojson', 'polygon', 'boundary', 'boundaries', 'border', 'coordinates'].includes(k) && v && typeof v === 'object') {
      out[k] = '(geometrie vynechána)';
      continue;
    }
    if (k === '__v' || k === 'password') continue;
    out[k] = slim(v, depth + 1);
  }
  return out;
}

let enumsCache = null;
let enumsAt = 0;
export async function getEnums(apiBase) {
  if (enumsCache && Date.now() - enumsAt < 6 * 3600 * 1000) return enumsCache;
  const res = await fetch(`${apiBase}/enums`, { headers: { Accept: 'application/json', 'Accept-Language': 'cs' } });
  if (!res.ok) throw new IhonitbaError(res.status, 'Nepodařilo se načíst číselníky iHonitby.');
  enumsCache = await res.json();
  enumsAt = Date.now();
  return enumsCache;
}

/** Najde položku číselníku podle id nebo textu (bez ohledu na diakritiku). */
async function resolveEnum(ctx, enumName, value, label) {
  if (value === undefined || value === null || value === '') return undefined;
  const list = (await getEnums(ctx.apiBase))[enumName] || [];
  const v = norm(value);
  const hit =
    list.find((e) => norm(e.id) === v) ||
    list.find((e) => norm(e.text) === v) ||
    (() => {
      const partial = list.filter((e) => norm(e.text).includes(v));
      return partial.length === 1 ? partial[0] : null;
    })();
  if (!hit) {
    const options = list
      .filter((e) => !v || norm(e.text).includes(v.slice(0, 3)))
      .slice(0, 40)
      .map((e) => `${e.text} (${e.id})`)
      .join(', ');
    throw new IhonitbaError(
      400,
      `${label} „${value}“ jsem v číselníku ${enumName} nenašel. ${options ? `Možnosti: ${options}` : 'Použij nástroj ciselnik.'}`
    );
  }
  return hit.id;
}

function enumText(enums, enumName, id) {
  const hit = (enums?.[enumName] || []).find((e) => e.id === id);
  return hit ? hit.text : undefined;
}

async function myChases(ctx) {
  if (!ctx._chases) ctx._chases = asList(await ctx.client.get('/chases', { limit: 1000 }));
  return ctx._chases;
}

/** Vybere honitbu: podle id, podle názvu, nebo jedinou, kterou uživatel má. */
async function chaseId(ctx, honitba) {
  const chases = await myChases(ctx);
  if (honitba) {
    const v = norm(honitba);
    const hit =
      chases.find((c) => String(c._id) === String(honitba)) ||
      chases.find((c) => norm(c.name) === v) ||
      chases.find((c) => norm(c.name).includes(v));
    if (hit) return hit._id;
    if (/^[0-9a-f]{24}$/i.test(String(honitba))) return honitba;
    throw new IhonitbaError(404, `Honitbu „${honitba}“ nemáš v iHonitbě. Tvoje honitby: ${chases.map((c) => c.name).join(', ')}`);
  }
  if (ctx.defaultChase) return chaseId(ctx, ctx.defaultChase);
  if (chases.length === 1) return chases[0]._id;
  if (!chases.length) throw new IhonitbaError(404, 'Tvůj účet v iHonitbě nemá žádnou honitbu.');
  throw new IhonitbaError(
    400,
    `Máš víc honiteb, řekni kterou: ${chases.map((c) => `${c.name} (${c._id})`).join(', ')}. Použij parametr honitba.`
  );
}

/** Id záznamu člena honitby, který patří přihlášenému uživateli. */
async function myMemberId(ctx, cid) {
  const members = asList(await ctx.client.get(`/chases/${cid}/members`, { limit: 1000 }));
  const uid = String(ctx.userId);
  const me = members.find((m) => {
    const u = m.user;
    return String(u?._id ?? u ?? m.userId ?? '') === uid || (ctx.email && norm(m.email || u?.email) === norm(ctx.email));
  });
  if (!me) throw new IhonitbaError(404, 'Nenašel jsem tě mezi členy honitby. Zadej člena ručně (nástroj clenove).');
  return me._id;
}

async function resolveMember(ctx, cid, clen) {
  if (!clen || norm(clen) === 'ja' || norm(clen) === 'me') return myMemberId(ctx, cid);
  if (/^[0-9a-f]{24}$/i.test(String(clen))) return clen;
  const members = asList(await ctx.client.get(`/chases/${cid}/members`, { limit: 1000 }));
  const v = norm(clen);
  const name = (m) => norm(m.name || [m.firstName, m.lastName].filter(Boolean).join(' ') || m.user?.name || m.email);
  const hits = members.filter((m) => name(m).includes(v));
  if (hits.length === 1) return hits[0]._id;
  throw new IhonitbaError(
    400,
    hits.length ? `Jménu „${clen}“ odpovídá víc členů, upřesni.` : `Člena „${clen}“ jsem nenašel, podívej se do nástroje clenove.`
  );
}

/** Filtr období ve tvaru, jaký používá web iHonitby. */
function dateRange(field, od, doDate) {
  const q = {};
  const vals = [];
  if (od) vals.push(`date.gte.${od}`);
  if (doDate) vals.push(`date.lte.${doDate}`);
  if (vals.length) q[`filter.${field}`] = vals;
  return q;
}

function yearRange(rok) {
  return rok ? { od: `${rok}-01-01`, do: `${rok}-12-31` } : {};
}

function listResult(resp, map = (x) => x) {
  const items = asList(resp).map(map);
  const out = { pocet: items.length, polozky: slim(items) };
  if (resp && !Array.isArray(resp) && resp.pagination) out.strankovani = resp.pagination;
  return out;
}

const API_HELP = [
  'V cestě lze použít {honitba}, doplní se id honitby. Cesty pod /chases/{honitba}: /catches (úlovky), /events (akce), /reservations, /brigades, /brigades/statistics,',
  '/members, /map/markers (zařízení), /map/shots (výstřely), /hunting-sections (úseky), /tags (plomby), /dogs, /cashlogs (pokladna), /documents, /permissions (povolenky),',
  '/plans/{rok} (plán lovu), /summations/{rok}/{typ} (výkazy), /trophies, /forms/{rok}/{typ}; jednotlivý záznam /<kolekce>/{id}.',
  'Mimo honitbu: /user, /chases, /enums, /messages. Seznamy berou limit, page, sort.<pole>=ascending|descending a filter.<pole>=<typ>.<op>.<hodnota>',
  '(typ string|number|date|boolean|array; op eq, ne, gt, gte, lt, lte, in, nin, regex; víc podmínek na jedno pole jako pole hodnot).',
].join(' ');

/** Id vkládané do cesty: jen bezpečné znaky. */
function safeId(id) {
  const v = String(id ?? '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(v)) throw new IhonitbaError(400, `Neplatné id: ${v.slice(0, 40)}`);
  return v;
}

async function apiPath(ctx, a) {
  let path = String(a.cesta || '').trim();
  if (!path.startsWith('/')) path = `/${path}`;
  // Jen obyčejná cesta na api.ihonitba.cz: písmena, číslice, -, _, /, tečka a {honitba}; žádné "..", "//", %, ? ani \.
  if (!/^\/[A-Za-z0-9_\-/.{}]*$/.test(path) || path.includes('..') || path.includes('//')) {
    throw new IhonitbaError(400, 'Cesta musí být relativní bez parametrů, např. /chases/{honitba}/catches; parametry patří do query.');
  }
  if (path.includes('{honitba}')) path = path.replaceAll('{honitba}', await chaseId(ctx, a.honitba));
  return path;
}

// ---------- společné části schémat ----------

const honitbaProp = {
  honitba: {
    type: 'string',
    description: 'Název nebo id honitby. Když má uživatel jen jednu honitbu, nevyplňuj.',
  },
};
const pageProps = {
  limit: { type: 'integer', description: 'Kolik záznamů vrátit (výchozí 50).', default: 50 },
  stranka: { type: 'integer', description: 'Číslo stránky od 1.', default: 1 },
  filtry: {
    type: 'object',
    description:
      'Volitelné filtry API iHonitby navíc, např. {"filter.member": "string.eq.<id>"}. Tvar: filter.<pole> = <typ>.<operátor>.<hodnota>.',
    additionalProperties: true,
  },
};
const dateHelp = 'Datum ve tvaru RRRR-MM-DD';
const dateTimeHelp = 'Datum a čas místního času ve tvaru "RRRR-MM-DD HH:mm"';

const RO = { readOnlyHint: true, openWorldHint: true };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };

// ---------- nástroje ----------

export const tools = [
  {
    name: 'moje_honitby',
    title: 'Moje honitby a účet',
    description:
      'Kdo je přihlášený do iHonitby a ke kterým honitbám (v API „chases“) má přístup. Zavolej jako první, když nevíš id honitby.',
    inputSchema: { type: 'object', properties: {} },
    annotations: RO,
    async run(ctx) {
      const [user, chases] = await Promise.all([ctx.client.get('/user'), myChases(ctx)]);
      const u = user?.user || user;
      return {
        uzivatel: slim({ _id: u?._id, name: u?.name, firstName: u?.firstName, lastName: u?.lastName, email: u?.email }),
        honitby: chases.map((c) => slim({ _id: c._id, name: c.name, code: c.code, number: c.number, scopeCity: c.scopeCity, isPreview: c.isPreview })),
      };
    },
  },
  {
    name: 'ciselnik',
    title: 'Číselníky iHonitby',
    description:
      'Číselníky iHonitby: druhy zvěře (animals), pohlaví (genders), věkové kategorie (ageCategories), typy akcí (eventTypes), způsoby využití úlovku (catchUsages), typy zařízení (mapMarkers) a další. Bez parametru vypíše jejich názvy.',
    inputSchema: {
      type: 'object',
      properties: {
        nazev: { type: 'string', description: 'Název číselníku, např. animals.' },
        hledat: { type: 'string', description: 'Text, podle kterého položky vyfiltrovat, např. "srnec".' },
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const enums = await getEnums(ctx.apiBase);
      if (!a.nazev) return { ciselniky: Object.fromEntries(Object.entries(enums).map(([k, v]) => [k, Array.isArray(v) ? v.length : typeof v])) };
      const list = enums[a.nazev];
      if (!list) throw new IhonitbaError(404, `Číselník ${a.nazev} neexistuje. Dostupné: ${Object.keys(enums).join(', ')}`);
      const v = norm(a.hledat);
      return { nazev: a.nazev, polozky: Array.isArray(list) ? list.filter((e) => !v || norm(e.text).includes(v) || norm(e.id) === v) : list };
    },
  },
  {
    name: 'clenove',
    title: 'Členové honitby',
    description: 'Seznam členů honitby (lovci, hosté) s jejich id, která potřebují zápisy úlovků, rezervací a brigád.',
    inputSchema: { type: 'object', properties: { ...honitbaProp, hledat: { type: 'string', description: 'Část jména.' } } },
    annotations: RO,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const members = asList(await ctx.client.get(`/chases/${cid}/members`, { limit: 1000 }));
      const v = norm(a.hledat);
      const filtered = members.filter((m) => !v || norm(JSON.stringify([m.name, m.firstName, m.lastName, m.user?.name, m.email])).includes(v));
      return {
        pocet: filtered.length,
        clenove: filtered.map((m) =>
          slim({
            _id: m._id,
            name: m.name || [m.firstName, m.lastName].filter(Boolean).join(' ') || m.user?.name,
            email: m.email || m.user?.email,
            role: m.role ?? m.roles,
            phone: m.phone,
            user: m.user?._id ?? m.user,
            isAdmin: m.isAdmin,
          })
        ),
      };
    },
  },
  {
    name: 'ulovky',
    title: 'Úlovky',
    description: 'Seznam úlovků v honitbě (kniha úlovků) za zvolené období nebo rok.',
    inputSchema: {
      type: 'object',
      properties: {
        ...honitbaProp,
        rok: { type: 'integer', description: 'Myslivecký/kalendářní rok, např. 2026.' },
        od: { type: 'string', description: dateHelp },
        do: { type: 'string', description: dateHelp },
        ...pageProps,
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const r = { ...yearRange(a.rok), ...(a.od ? { od: a.od } : {}), ...(a.do ? { do: a.do } : {}) };
      const enums = await getEnums(ctx.apiBase).catch(() => null);
      const resp = await ctx.client.get(`/chases/${cid}/catches`, {
        ...dateRange('date', r.od, r.do),
        'sort.date': 'descending',
        limit: a.limit ?? 50,
        page: a.stranka ?? 1,
        ...(a.filtry || {}),
      });
      return listResult(resp, (c) => ({
        ...c,
        druh: enumText(enums, 'animals', c?.animal?.animal),
        pohlavi: enumText(enums, 'genders', c?.animal?.gender),
      }));
    },
  },
  {
    name: 'zapsat_ulovek',
    title: 'Zapsat úlovek',
    description:
      'Zapíše nový úlovek do iHonitby. Před zápisem shrň uživateli, co přesně zapíšeš, a nech si to potvrdit. Druh, pohlaví a věkovou kategorii stačí napsat česky (např. "Srnec obecný", "samec"), převedou se podle číselníku.',
    inputSchema: {
      type: 'object',
      required: ['druh', 'datum'],
      properties: {
        ...honitbaProp,
        druh: { type: 'string', description: 'Druh zvěře, název nebo id z číselníku animals.' },
        datum: { type: 'string', description: dateTimeHelp },
        pohlavi: { type: 'string', description: 'Pohlaví (číselník genders).' },
        vekova_kategorie: { type: 'string', description: 'Věková kategorie (číselník ageCategories).' },
        vek: { type: 'number', description: 'Věk v letech.' },
        hmotnost: { type: 'number', description: 'Hmotnost v kg.' },
        body: { type: 'number', description: 'Trofejní body (CIC).' },
        pocet: { type: 'integer', description: 'Počet kusů (u drobné zvěře), výchozí 1.' },
        clen: { type: 'string', description: 'Kdo ulovil: id nebo jméno člena. Výchozí je přihlášený uživatel.' },
        znacka: { type: 'string', description: 'Id plomby/značky (tags), pokud se zadává.' },
        vyuziti: { type: 'string', description: 'Využití úlovku (číselník catchUsages).' },
        typ: { type: 'string', description: 'Typ lovu (číselník catchTypes), výchozí "individual".' },
        poznamka: { type: 'string' },
        poloha: {
          type: 'object',
          description: 'Místo ulovení, souřadnice WGS84.',
          properties: { lat: { type: 'number' }, lng: { type: 'number' } },
        },
        dalsi_pole: { type: 'object', description: 'Další pole úlovku přesně podle API (pokročilé).', additionalProperties: true },
      },
    },
    annotations: WRITE,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const body = {
        date: a.datum,
        type: a.typ ? await resolveEnum(ctx, 'catchTypes', a.typ, 'Typ lovu') : 'individual',
        member: await resolveMember(ctx, cid, a.clen),
        animal: {
          animal: await resolveEnum(ctx, 'animals', a.druh, 'Druh'),
          gender: (await resolveEnum(ctx, 'genders', a.pohlavi, 'Pohlaví')) ?? '',
          ageCategory: (await resolveEnum(ctx, 'ageCategories', a.vekova_kategorie, 'Věková kategorie')) ?? null,
          age: a.vek ?? null,
          weight: a.hmotnost ?? null,
          points: a.body ?? null,
          tag: a.znacka ?? null,
          count: a.pocet ?? 1,
        },
        usage: (await resolveEnum(ctx, 'catchUsages', a.vyuziti, 'Využití')) ?? '',
        note: a.poznamka ?? '',
        position: a.poloha ?? null,
        ...(a.dalsi_pole || {}),
      };
      const res = await ctx.client.request('POST', `/chases/${cid}/catches`, { body, multipart: true });
      return { zapsano: true, ulovek: slim(res) };
    },
  },
  {
    name: 'akce',
    title: 'Akce a události',
    description: 'Akce v honitbě (společné lovy, schůze, brigády, jiné události) v zadaném období. Bez data vrátí nadcházející.',
    inputSchema: {
      type: 'object',
      properties: {
        ...honitbaProp,
        od: { type: 'string', description: `${dateHelp}. Výchozí dnešek.` },
        do: { type: 'string', description: dateHelp },
        ...pageProps,
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const od = a.od || new Date().toISOString().slice(0, 10);
      const q = { 'filter.date.to': `date.gte.${od}`, limit: a.limit ?? 50, page: a.stranka ?? 1, ...(a.filtry || {}) };
      if (a.do) q['filter.date.from'] = `date.lte.${a.do}`;
      return listResult(await ctx.client.get(`/chases/${cid}/events`, q));
    },
  },
  {
    name: 'vytvorit_akci',
    title: 'Vytvořit akci',
    description:
      'Založí v honitbě novou akci/událost (např. schůzi, společný lov). Před vytvořením shrň uživateli detaily a nech si je potvrdit; s poslat_email=true dostanou členové e-mail.',
    inputSchema: {
      type: 'object',
      required: ['nazev', 'od', 'do'],
      properties: {
        ...honitbaProp,
        nazev: { type: 'string' },
        typ: { type: 'string', description: 'Typ akce (číselník eventTypes), výchozí "other".' },
        od: { type: 'string', description: dateTimeHelp },
        do: { type: 'string', description: dateTimeHelp },
        adresa: { type: 'string', description: 'Místo konání.' },
        poznamka: { type: 'string' },
        ucastnici: { type: 'array', items: { type: 'string' }, description: 'Id členů, kteří jsou pozvaní.' },
        poslat_email: { type: 'boolean', default: false },
        poloha: { type: 'object', properties: { lat: { type: 'number' }, lng: { type: 'number' } } },
        dalsi_pole: { type: 'object', additionalProperties: true },
      },
    },
    annotations: WRITE,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const body = {
        type: a.typ ? await resolveEnum(ctx, 'eventTypes', a.typ, 'Typ akce') : 'other',
        name: a.nazev,
        date: { from: a.od, to: a.do },
        address: a.adresa ?? '',
        position: a.poloha ?? null,
        note: a.poznamka ?? '',
        members: a.ucastnici ?? [],
        sendEmail: !!a.poslat_email,
        ...(a.dalsi_pole || {}),
      };
      const res = await ctx.client.request('POST', `/chases/${cid}/events`, { body });
      return { vytvoreno: true, akce: slim(res) };
    },
  },
  {
    name: 'zarizeni',
    title: 'Myslivecká zařízení a úseky',
    description: 'Myslivecká zařízení na mapě honitby (posedy, kazatelny, krmelce, fotopasti…) a lovecké úseky, s id pro rezervace.',
    inputSchema: {
      type: 'object',
      properties: {
        ...honitbaProp,
        hledat: { type: 'string', description: 'Část názvu zařízení.' },
        jen_rezervovatelne: { type: 'boolean', description: 'Jen zařízení, která jde rezervovat.' },
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const [markers, sections, enums] = await Promise.all([
        ctx.client.get(`/chases/${cid}/map/markers`),
        ctx.client.get(`/chases/${cid}/hunting-sections`, { limit: 1000 }).catch(() => []),
        getEnums(ctx.apiBase).catch(() => null),
      ]);
      const v = norm(a.hledat);
      const list = asList(markers)
        .filter((m) => !v || norm(m.name).includes(v))
        .filter((m) => !a.jen_rezervovatelne || m.reservable)
        .map((m) => ({
          _id: m._id,
          name: m.name,
          typ: enumText(enums, 'mapMarkers', m.type) ?? m.type,
          reservable: m.reservable,
          position: m.position,
          note: m.note || m.description,
          huntingSection: m.huntingSection?._id ?? m.huntingSection,
        }));
      return {
        zarizeni: slim(list),
        lovecke_useky: slim(asList(sections).map((s) => ({ _id: s._id, name: s.name, reservable: s.reservable }))),
      };
    },
  },
  {
    name: 'rezervace',
    title: 'Rezervace (kniha návštěv)',
    description: 'Rezervace zařízení a loveckých úseků – kdo kdy kde loví. Bez data vrátí rezervace od dneška.',
    inputSchema: {
      type: 'object',
      properties: {
        ...honitbaProp,
        zarizeni_id: { type: 'string', description: 'Jen rezervace tohoto zařízení.' },
        usek_id: { type: 'string', description: 'Jen rezervace tohoto loveckého úseku.' },
        od: { type: 'string', description: `${dateHelp}. Výchozí dnešek.` },
        do: { type: 'string', description: dateHelp },
        ...pageProps,
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const od = a.od || new Date().toISOString().slice(0, 10);
      const q = { 'filter.date.to': `date.gte.${od}`, limit: a.limit ?? 50, page: a.stranka ?? 1, ...(a.filtry || {}) };
      if (a.do) q['filter.date.from'] = `date.lte.${a.do}`;
      if (a.zarizeni_id) q['filter.marker.id'] = `string.eq.${a.zarizeni_id}`;
      if (a.usek_id) q['filter.huntingSection.id'] = `string.eq.${a.usek_id}`;
      return listResult(await ctx.client.get(`/chases/${cid}/reservations`, q));
    },
  },
  {
    name: 'zarezervovat',
    title: 'Zarezervovat zařízení nebo úsek',
    description:
      'Vytvoří rezervaci (zápis do knihy návštěv) zařízení nebo loveckého úseku. Nejdřív ověří, jestli je volno; když není, nic nezapíše a vrátí, kdo tam je. Před zápisem shrň uživateli, co zarezervuješ.',
    inputSchema: {
      type: 'object',
      required: ['od', 'do'],
      properties: {
        ...honitbaProp,
        zarizeni_id: { type: 'string', description: 'Id zařízení (nástroj zarizeni). Zadej buď zařízení, nebo úsek.' },
        usek_id: { type: 'string', description: 'Id loveckého úseku.' },
        od: { type: 'string', description: dateTimeHelp },
        do: { type: 'string', description: dateTimeHelp },
        clen: { type: 'string', description: 'Pro koho; id nebo jméno člena. Výchozí přihlášený uživatel.' },
        poznamka: { type: 'string' },
        i_kdyz_obsazeno: { type: 'boolean', description: 'Zapsat i přes jinou rezervaci ve stejném čase.', default: false },
      },
    },
    annotations: WRITE,
    async run(ctx, a) {
      if (!a.zarizeni_id && !a.usek_id) throw new IhonitbaError(400, 'Zadej zarizeni_id nebo usek_id.');
      const cid = await chaseId(ctx, a.honitba);
      const where = a.usek_id ? { huntingSection: a.usek_id } : { marker: a.zarizeni_id };
      const date = { from: a.od, to: a.do };
      if (!a.i_kdyz_obsazeno && a.zarizeni_id) {
        const avail = await ctx.client
          .request('POST', `/chases/${cid}/reservations/availability`, { body: { date, ...where } })
          .catch(() => null);
        const free = avail === true || avail?.available === true || avail?.isAvailable === true;
        const busy = avail === false || avail?.available === false || avail?.isAvailable === false;
        if (busy || (!free && avail && typeof avail === 'object' && asList(avail).length)) {
          return { zapsano: false, duvod: 'V tomto čase už je zařízení rezervované.', detail: slim(avail) };
        }
      }
      const body = { date, member: await resolveMember(ctx, cid, a.clen), note: a.poznamka ?? '', ...where };
      const res = await ctx.client.request('POST', `/chases/${cid}/reservations`, { body });
      return { zapsano: true, rezervace: slim(res) };
    },
  },
  {
    name: 'zrusit_rezervaci',
    title: 'Zrušit rezervaci',
    description: 'Smaže rezervaci podle id. Před smazáním si nech od uživatele potvrdit, kterou rezervaci ruší.',
    inputSchema: {
      type: 'object',
      required: ['rezervace_id'],
      properties: { ...honitbaProp, rezervace_id: { type: 'string' } },
    },
    annotations: DESTRUCTIVE,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      await ctx.client.request('DELETE', `/chases/${cid}/reservations/${safeId(a.rezervace_id)}`);
      return { smazano: true };
    },
  },
  {
    name: 'brigady',
    title: 'Brigády',
    description: 'Odpracované brigádnické hodiny v honitbě za období a seznam činností, které lze zapsat.',
    inputSchema: {
      type: 'object',
      properties: {
        ...honitbaProp,
        rok: { type: 'integer' },
        od: { type: 'string', description: dateHelp },
        do: { type: 'string', description: dateHelp },
        ...pageProps,
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const r = { ...yearRange(a.rok), ...(a.od ? { od: a.od } : {}), ...(a.do ? { do: a.do } : {}) };
      const [list, activities] = await Promise.all([
        ctx.client.get(`/chases/${cid}/brigades`, {
          ...dateRange('date', r.od, r.do),
          'sort.date': 'descending',
          limit: a.limit ?? 50,
          page: a.stranka ?? 1,
          ...(a.filtry || {}),
        }),
        ctx.client.get(`/chases/${cid}/brigades/activity`).catch(() => []),
      ]);
      return { ...listResult(list), cinnosti: slim(asList(activities)) };
    },
  },
  {
    name: 'zapsat_brigadu',
    title: 'Zapsat brigádu',
    description: 'Zapíše odpracovanou brigádu (datum, kdo, činnost, počet hodin). Před zápisem shrň uživateli, co zapíšeš.',
    inputSchema: {
      type: 'object',
      required: ['datum', 'hodiny', 'cinnost'],
      properties: {
        ...honitbaProp,
        datum: { type: 'string', description: dateHelp },
        hodiny: { type: 'number' },
        cinnost: { type: 'array', items: { type: 'string' }, description: 'Názvy nebo id činností (nástroj brigady vrací seznam).' },
        clenove: { type: 'array', items: { type: 'string' }, description: 'Id nebo jména členů. Výchozí přihlášený uživatel.' },
        poznamka: { type: 'string' },
      },
    },
    annotations: WRITE,
    async run(ctx, a) {
      const cid = await chaseId(ctx, a.honitba);
      const acts = asList(await ctx.client.get(`/chases/${cid}/brigades/activity`).catch(() => []));
      const activity = (a.cinnost || []).map((c) => {
        const v = norm(c);
        const hit = acts.find((x) => String(x._id) === String(c)) || acts.find((x) => norm(x.name || x.text) === v) || acts.find((x) => norm(x.name || x.text).includes(v));
        if (!hit) {
          if (/^[0-9a-f]{24}$/i.test(String(c))) return c;
          throw new IhonitbaError(400, `Činnost „${c}“ neznám. Možnosti: ${acts.map((x) => x.name || x.text).join(', ')}`);
        }
        return hit._id;
      });
      const members = [];
      for (const m of a.clenove?.length ? a.clenove : ['ja']) members.push(await resolveMember(ctx, cid, m));
      const body = { date: a.datum, member: members, activity, hours: a.hodiny, note: a.poznamka ?? '' };
      const res = await ctx.client.request('POST', `/chases/${cid}/brigades`, { body, multipart: true });
      return { zapsano: true, brigada: slim(res) };
    },
  },
  {
    name: 'ihonitba_cist',
    title: 'Načíst cokoli z iHonitby',
    description: [
      'Libovolné čtení (GET) z REST API iHonitby, pro vše, co ostatní nástroje neumí: plán lovu, pokladna, psi, plomby, dokumenty, povolenky, výkazy, zprávy, statistiky.',
      API_HELP,
    ].join(' '),
    inputSchema: {
      type: 'object',
      required: ['cesta'],
      properties: {
        ...honitbaProp,
        cesta: { type: 'string', description: 'Např. /chases/{honitba}/tags' },
        query: { type: 'object', additionalProperties: true, description: 'Parametry v URL (limit, page, sort.*, filter.*).' },
      },
    },
    annotations: RO,
    async run(ctx, a) {
      const path = await apiPath(ctx, a);
      return slim(await ctx.client.request('GET', path, { query: a.query }));
    },
  },
  {
    name: 'ihonitba_zmenit',
    title: 'Zapsat, upravit nebo smazat cokoli v iHonitbě',
    description: [
      'Libovolný zápis do REST API iHonitby (POST zakládá, PATCH mění, DELETE maže), když na to není specializovaný nástroj.',
      'Než něco změníš nebo smažeš, načti si existující záznam stejného typu nástrojem ihonitba_cist, ať znáš tvar dat, a změnu si nech od uživatele výslovně potvrdit.',
      'Úlovky, brigády, zařízení na mapě a psi se posílají s multipart=true.',
      API_HELP,
    ].join(' '),
    inputSchema: {
      type: 'object',
      required: ['metoda', 'cesta'],
      properties: {
        ...honitbaProp,
        metoda: { type: 'string', enum: ['POST', 'PATCH', 'PUT', 'DELETE'] },
        cesta: { type: 'string', description: 'Např. /chases/{honitba}/events/<id>' },
        query: { type: 'object', additionalProperties: true },
        telo: { type: 'object', additionalProperties: true, description: 'Tělo požadavku (JSON objekt).' },
        multipart: { type: 'boolean', default: false },
      },
    },
    annotations: DESTRUCTIVE,
    async run(ctx, a) {
      const path = await apiPath(ctx, a);
      return slim(await ctx.client.request(a.metoda, path, { query: a.query, body: a.telo, multipart: !!a.multipart }));
    },
  },
];

export const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));
