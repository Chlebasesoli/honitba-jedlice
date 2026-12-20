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

/**
 * Klient pro jednoho přihlášeného uživatele. Tokeny drží v KV pod klíčem ih:<userId>,
 * protože iHonitba při obnově vydává nový refresh token a ten se musí uložit.
 */
export class IhonitbaClient {
  constructor({ apiBase, kv, userId, initial }) {
    this.apiBase = apiBase;
    this.kv = kv;
    this.userId = userId;
    this.initial = initial; // {token, refresh} z doby připojení konektoru
    this.tokens = null;
  }

  get kvKey() {
    return `ih:${this.userId}`;
  }

  async loadTokens() {
    if (this.tokens) return this.tokens;
    const stored = this.kv ? await this.kv.get(this.kvKey, 'json') : null;
    this.tokens = stored?.token ? stored : this.initial;
    return this.tokens;
  }

  async saveTokens(t) {
    this.tokens = { token: t.token, refresh: t.refresh || this.tokens?.refresh };
    if (this.kv) await this.kv.put(this.kvKey, JSON.stringify(this.tokens));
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
