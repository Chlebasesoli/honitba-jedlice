// Klient REST API iHonitby (https://api.ihonitba.cz).
// Popis API vychází z toho, jak ho volá webová aplikace app.ihonitba.cz:
//   POST /user/login {email, password, client}  -> {token, refresh, user}
//   POST /user/refresh {refresh}                -> {token, refresh, user}
//   hlavička Authorization: Bearer <token>
//   filtry v query: filter.<pole>=<typ>.<operátor>.<hodnota>, např. filter.date=date.gte.2026-01-01
//   stránkování: limit, page; řazení: sort.<pole>=ascending|descending
//   úlovky, brigády a zařízení se posílají jako multipart/form-data (objekt -> pole[klic])

export class IhonitbaError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_TIMEOUT = 30000;

/** Vrátí čas vypršení JWT v ms, nebo null, když token exp nemá. */
export function jwtExpiry(token) {
  try {
    const raw = String(token || '').replace(/^Bearer\s+/i, '').trim();
    const part = raw.split('.')[1];
    if (!part) return 0;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return json.exp == null ? null : json.exp * 1000;
  } catch {
    return 0;
  }
}

function isExpired(token, skewMs = 60000) {
  const exp = jwtExpiry(token);
  if (exp === null) return false;
  return Date.now() + skewMs >= exp;
}

/** Převod objektu na FormData stejně jako knihovna object-to-formdata, kterou používá web iHonitby. */
export function toFormData(obj, fd = new FormData(), prefix) {
  if (obj === undefined) return fd;
  if (obj === null) {
    if (prefix) fd.append(prefix, '');
    return fd;
  }
  if (typeof obj === 'boolean') {
    fd.append(prefix, obj ? 'true' : 'false');
  } else if (obj instanceof Date) {
    fd.append(prefix, obj.toISOString());
  } else if (typeof Blob !== 'undefined' && obj instanceof Blob) {
    fd.append(prefix, obj);
  } else if (Array.isArray(obj)) {
    for (const v of obj) toFormData(v, fd, `${prefix}[]`);
  } else if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      toFormData(v, fd, prefix ? `${prefix}[${k}]` : k);
    }
  } else {
    fd.append(prefix, String(obj));
  }
  return fd;
}

function buildQuery(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, String(x)));
    else qs.append(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export async function login(apiBase, email, password) {
  const res = await fetch(`${apiBase}/user/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': 'cs' },
    body: JSON.stringify({ email, password, client: 'mobile' }),
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.token) {
    throw new IhonitbaError(res.status, body?.message || 'Přihlášení do iHonitby se nepodařilo.', body);
  }
  return body; // {token, refresh, user}
}

async function refreshTokens(apiBase, refresh) {
  const res = await fetch(`${apiBase}/user/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refresh }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.token) return null;
  return body;
}

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(encKey) {
  return crypto.subtle.importKey('raw', unb64(encKey), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(encKey, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(encKey), new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(new Uint8Array(ct)) });
}
async function open_(encKey, text) {
  const { iv, ct } = JSON.parse(text);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(encKey), unb64(ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

/**
 * Klient pro jedno připojení konektoru. Aktuální tokeny iHonitby drží v KV (kvKey),
 * zašifrované AES-GCM klíčem encKey, který je jen v zašifrovaných props OAuth grantu.
 * iHonitba při obnově vydává nový refresh token, proto se musí ukládat.
 */
export class IhonitbaClient {
  constructor({ apiBase, kv, kvKey, encKey, initial }) {
    this.apiBase = apiBase;
    this.kv = kv;
    this.kvKey = kvKey;
    this.encKey = encKey;
    this.initial = initial; // {token, refresh} z doby připojení konektoru
    this.tokens = null;
  }

  async loadTokens() {
    if (this.tokens) return this.tokens;
    let stored = null;
    if (this.kv && this.kvKey && this.encKey) {
      const raw = await this.kv.get(this.kvKey);
      if (raw) stored = await open_(this.encKey, raw).catch(() => null);
    }
    this.tokens = stored?.token ? stored : this.initial;
    return this.tokens;
  }

  async saveTokens(t) {
    this.tokens = { token: t.token, refresh: t.refresh || this.tokens?.refresh };
    if (this.kv && this.kvKey && this.encKey) {
      await this.kv.put(this.kvKey, await seal(this.encKey, this.tokens), { expirationTtl: 200 * 24 * 3600 });
    }
  }

  refresh() {
    // Souběžné dotazy sdílí jednu obnovu tokenu.
    if (!this._refreshing) this._refreshing = this._doRefresh().finally(() => (this._refreshing = null));
    return this._refreshing;
  }

  async _doRefresh() {
    const cur = await this.loadTokens();
    if (!cur?.refresh) return false;
    const fresh = await refreshTokens(this.apiBase, cur.refresh);
    if (!fresh) return false;
    await this.saveTokens(fresh);
    return true;
  }

  async authHeader() {
    if (this._refreshing) await this._refreshing;
    let t = await this.loadTokens();
    if (!t?.token) throw new IhonitbaError(401, 'Konektor nemá přihlášení do iHonitby.');
    if (isExpired(t.token)) {
      await this.refresh();
      t = this.tokens;
    }
    const tok = String(t.token);
    return /^Bearer /i.test(tok) ? tok : `Bearer ${tok}`;
  }

  /**
   * Obecné volání API. path začíná lomítkem, query je objekt (hodnota může být pole),
   * body je objekt; multipart=true ho pošle jako multipart/form-data.
   */
  async request(method, path, { query, body, multipart = false, retried = false } = {}) {
    if (!path.startsWith('/')) path = `/${path}`;
    const url = `${this.apiBase}${path}${buildQuery(query)}`;
    // Pojistka: požadavek s tokenem uživatele smí jít jen na API iHonitby a nikam jinam.
    const target = new URL(url);
    if (target.origin !== new URL(this.apiBase).origin || /(^|\/)\.\.?(\/|$)/.test(path)) {
      throw new IhonitbaError(400, 'Neplatná cesta požadavku.');
    }
    const headers = { Accept: 'application/json', 'Accept-Language': 'cs', Authorization: await this.authHeader() };
    let payload;
    if (body !== undefined && method !== 'GET' && method !== 'DELETE') {
      if (multipart) payload = toFormData(body);
      else {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
    } else if (body !== undefined && method === 'DELETE') {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(url, { method, headers, body: payload, signal: AbortSignal.timeout(DEFAULT_TIMEOUT) });
    if (res.status === 401 && !retried) {
      if (await this.refresh()) return this.request(method, path, { query, body, multipart, retried: true });
      throw new IhonitbaError(
        401,
        'Přihlášení do iHonitby vypršelo. V Claudovi konektor iHonitba odpoj a znovu připoj (Nastavení → Konektory).'
      );
    }
    const text = await res.text();
    let data = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* odpověď není JSON */
    }
    if (!res.ok) {
      const msg =
        (data && typeof data === 'object' && (Array.isArray(data.message) ? data.message.join('; ') : data.message)) ||
        `HTTP ${res.status}`;
      throw new IhonitbaError(res.status, `iHonitba odpověděla chybou ${res.status}: ${msg}`, data);
    }
    return data;
  }

  get(path, query) {
    return this.request('GET', path, { query });
  }
}

/** Seznam z odpovědi API: buď přímo pole, nebo {data: [...]} se stránkováním. */
export function asList(resp) {
  if (Array.isArray(resp)) return resp;
  if (resp && Array.isArray(resp.data)) return resp.data;
  return [];
}
