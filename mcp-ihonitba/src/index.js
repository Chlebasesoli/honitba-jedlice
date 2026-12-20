// Vstupní bod Workeru: OAuth server (přihlášení účtem iHonitby) + MCP endpoint /mcp.
import { OAuthProvider, AuthorizationError, CimdFetchError } from '@cloudflare/workers-oauth-provider';
import { McpApiHandler } from './mcp.js';
import { login, IhonitbaError, IhonitbaClient } from './ihonitba.js';

const SCOPE = 'ihonitba';

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(title, inner, headers = new Headers(), status = 200) {
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Frame-Options', 'DENY');
  // form-action musí pustit i přesměrování zpět do Clauda po odeslání formuláře.
  const formTargets = [...new Set(allRedirects(envRef).map((u) => new URL(u).origin))].join(' ');
  headers.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${formTargets}; frame-ancestors 'none'; base-uri 'none'`);
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');
  const html = `<!doctype html>
<html lang="cs"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
  :root { color-scheme: light dark; --g:#3d6b35; }
  body { font: 16px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; display: grid; place-items: center; min-height: 100vh; background: Canvas; }
  main { width: min(420px, 92vw); padding: 28px; border-radius: 14px; border: 1px solid color-mix(in srgb, CanvasText 15%, transparent); }
  h1 { font-size: 1.3rem; margin: 0 0 6px; }
  p { margin: 8px 0; }
  .muted { opacity: .75; font-size: .92rem; }
  label { display: block; margin-top: 14px; font-weight: 600; }
  input[type=email], input[type=password] { width: 100%; box-sizing: border-box; font: inherit; padding: 10px 12px; margin-top: 4px; border-radius: 8px; border: 1px solid color-mix(in srgb, CanvasText 30%, transparent); background: Canvas; color: CanvasText; }
  .row { display: flex; gap: 10px; margin-top: 20px; }
  button { flex: 1; font: inherit; font-weight: 600; padding: 11px; border-radius: 8px; border: 0; cursor: pointer; }
  .ok { background: var(--g); color: #fff; } .no { background: color-mix(in srgb, CanvasText 12%, transparent); color: CanvasText; }
  .err { background: #b3261e1a; color: #b3261e; padding: 8px 12px; border-radius: 8px; }
  .warn { background: #b2700018; padding: 8px 12px; border-radius: 8px; }
</style></head><body><main>${inner}</main></body></html>`;
  return new Response(html, { status, headers });
}

function consentForm(details, handle, { error, email } = {}) {
  const client = escape(details.clientName);
  const origin = details.clientDomain
    ? `Aplikace <strong>${escape(details.clientDomain)}</strong>`
    : 'Aplikace (její název není ověřený)';
  return `
<h1>Připojit iHonitbu</h1>
<p><strong>${client}</strong> chce pracovat s tvým účtem v iHonitbě: číst a zapisovat úlovky, akce, rezervace a další údaje tvých honiteb.</p>
<p class="muted">${origin}. Přístup se pošle na <strong>${escape(details.redirectHost)}</strong>.</p>
${details.redirectIsLoopback ? '<p class="warn">Přístup dostane program na tvém počítači. Pokračuj, jen pokud jsi připojení právě sám spustil.</p>' : ''}
${error ? `<p class="err">${escape(error)}</p>` : ''}
<form method="post" autocomplete="on">
  <input type="hidden" name="handle" value="${escape(handle)}">
  <label>E-mail do iHonitby<input type="email" name="email" value="${escape(email || '')}" autocomplete="username" required></label>
  <label>Heslo<input type="password" name="password" autocomplete="current-password"></label>
  <p class="muted">Heslo se použije jen teď k přihlášení a neukládá se. Konektor si drží jen přihlašovací token iHonitby.</p>
  <div class="row">
    <button class="no" name="decision" value="deny" formnovalidate>Zrušit</button>
    <button class="ok" name="decision" value="approve">Přihlásit a povolit</button>
  </div>
</form>`;
}

// Kdo se smí připojit. Prázdné = nikdo (konektor je zavřený), "*" = kdokoli s účtem v iHonitbě.
function allowed(env, email) {
  const list = String(env.ALLOWED_EMAILS || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes('*')) return true;
  return list.includes(String(email).trim().toLowerCase());
}

// Kam smí jít přihlašovací kód: jen zpět do Clauda. Jinak by šlo podvrhnout
// odkaz na přihlášení, po kterém by přístup k iHonitbě dostal útočník.
const DEFAULT_REDIRECTS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];
function allRedirects(env) {
  const extra = String(env?.ALLOWED_REDIRECTS || '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^https:\/\/[^/]+\//.test(s));
  return [...DEFAULT_REDIRECTS, ...extra];
}
function redirectAllowed(env, uri) {
  return allRedirects(env).includes(String(uri));
}

// Omezení počtu neúspěšných přihlášení (proti zkoušení hesel přes tuto stránku).
const RL_WINDOW = 15 * 60;
const RL_PER_EMAIL = 5;
const RL_PER_IP = 20;
async function rateKeys(request, email) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return [`rl:ip:${await sha(ip)}`, `rl:em:${await sha(String(email).toLowerCase())}`];
}
async function isLimited(env, request, email) {
  const [ipKey, emKey] = await rateKeys(request, email);
  const [ip, em] = await Promise.all([env.OAUTH_KV.get(ipKey), env.OAUTH_KV.get(emKey)]);
  return Number(ip || 0) >= RL_PER_IP || Number(em || 0) >= RL_PER_EMAIL;
}
async function recordFailure(env, request, email) {
  for (const key of await rateKeys(request, email)) {
    const n = Number((await env.OAUTH_KV.get(key)) || 0) + 1;
    await env.OAUTH_KV.put(key, String(n), { expirationTtl: RL_WINDOW });
  }
}

function randomKey() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
}

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function authorize(request, env) {
  const oauth = env.OAUTH_PROVIDER;
  try {
    if (request.method === 'GET') {
      const authReq = await oauth.parseAuthRequest(request);
      const details = await oauth.describeConsent(authReq);
      if (!redirectAllowed(env, details.redirectUri)) {
        console.warn('rejected redirect', details.redirectHost);
        return page('Nepovoleno', '<h1>Tuto aplikaci nelze připojit</h1><p>Konektor iHonitba lze připojit jen z Clauda (claude.ai).</p>', new Headers(), 403);
      }
      const consent = await oauth.beginConsent(authReq);
      // Pro případ špatného hesla si poznamenáme, co stránka ukazuje (handle se tím nespotřebuje).
      await env.OAUTH_KV.put(`consentview:${await sha(consent.handle)}`, JSON.stringify(details), { expirationTtl: 900 });
      return page('Připojit iHonitbu', consentForm(details, consent.handle), consent.headers);
    }

    if (request.method === 'POST') {
      const form = await request.formData();
      const handle = String(form.get('handle') || '');
      if (form.get('decision') !== 'approve') {
        const denied = await oauth.denyConsent(request, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const email = String(form.get('email') || '').trim();
      const password = String(form.get('password') || '');
      const details = await env.OAUTH_KV.get(`consentview:${await sha(handle)}`, 'json');
      const again = (error, status = 400) =>
        details
          ? page('Připojit iHonitbu', consentForm(details, handle, { error, email }), new Headers(), status)
          : page('Vypršelo', '<h1>Stránka vypršela</h1><p>Spusť připojení konektoru v Claudovi znovu.</p>', new Headers(), 400);

      if (!email || !password) return again('Vyplň e-mail i heslo.');
      if (email.length > 254 || password.length > 256) return again('E-mail nebo heslo nesedí, nebo tento účet nemá ke konektoru přístup.');
      if (await isLimited(env, request, email)) {
        return again('Příliš mnoho neúspěšných pokusů. Zkus to znovu za 15 minut.', 429);
      }
      // Nepovolený e-mail dostane stejnou odpověď jako špatné heslo a do iHonitby se vůbec neposílá.
      const BAD = 'E-mail nebo heslo nesedí, nebo tento účet nemá ke konektoru přístup.';
      if (!allowed(env, email)) {
        await recordFailure(env, request, email);
        return again(BAD, 403);
      }

      let auth;
      try {
        auth = await login(env.IHONITBA_API || 'https://api.ihonitba.cz', email, password);
      } catch (e) {
        if (e instanceof IhonitbaError && (e.status === 400 || e.status === 401 || e.status === 403)) {
          await recordFailure(env, request, email);
          return again(BAD);
        }
        console.error('login failed', e?.status, e?.message);
        return again('iHonitba teď nepřihlásila, zkus to za chvíli znovu.', 502);
      }

      const user = auth.user || {};
      const userId = String(user._id || user.id || email.toLowerCase());
      const approved = await oauth.approveConsent(request, handle, { scope: [SCOPE] });
      await env.OAUTH_KV.delete(`consentview:${await sha(handle)}`);
      if (!redirectAllowed(env, approved.request.redirectUri)) {
        return page('Nepovoleno', '<h1>Tuto aplikaci nelze připojit</h1>', new Headers(), 403);
      }
      // Tokeny iHonitby se při obnově mění, proto leží v KV. Jsou zašifrované klíčem,
      // který je jen v zašifrovaných props tohoto připojení: bez platného tokenu Clauda je nikdo nepřečte.
      const tokenSlot = `ih:${userId}:${crypto.randomUUID()}`;
      const tokenKey = randomKey();
      await new IhonitbaClient({ kv: env.OAUTH_KV, kvKey: tokenSlot, encKey: tokenKey }).saveTokens(auth);

      const { redirectTo } = await oauth.completeAuthorization({
        request: approved.request,
        userId,
        metadata: { email, label: user.name || email },
        scope: approved.request.scope?.length ? approved.request.scope : [SCOPE],
        props: { userId, email, tokenSlot, tokenKey, token: auth.token, refresh: auth.refresh },
      });
      approved.headers.set('Location', redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    }
    return new Response('Method not allowed', { status: 405 });
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302);
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      const msg = error instanceof AuthorizationError ? error.description : 'Aplikaci, která se připojuje, se nepodařilo ověřit.';
      return page('Chyba', `<h1>Připojení se nepovedlo</h1><p>${escape(msg)}</p><p class="muted">Spusť připojení konektoru v Claudovi znovu.</p>`, new Headers(), 400);
    }
    throw error;
  }
}

const defaultHandler = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/authorize') return authorize(request, env);
    if (url.pathname === '/' || url.pathname === '') {
      return page(
        'iHonitba pro Clauda',
        `<h1>iHonitba pro Clauda</h1><p>MCP konektor pro aplikaci iHonitba.</p>
<p>V Claudovi přidej vlastní konektor s adresou:</p><p><code>${escape(url.origin)}/mcp</code></p>`
      );
    }
    return new Response('Not found', { status: 404 });
  },
};

// Adresa konektoru se zjistí z požadavku (nebo z proměnné PUBLIC_URL), proto se provider tvoří až tady.
const providers = new Map();
function providerFor(origin) {
  if (!providers.has(origin)) {
    providers.set(
      origin,
      new OAuthProvider({
        apiRoute: '/mcp',
        apiHandler: McpApiHandler,
        defaultHandler,
        authorizeEndpoint: '/authorize',
        tokenEndpoint: '/token',
        clientRegistrationEndpoint: '/register',
        scopesSupported: [SCOPE],
        clientIdMetadataDocumentEnabled: true,
        clientRegistrationCallback: ({ clientMetadata }) => {
          const uris = Array.isArray(clientMetadata.redirect_uris) ? clientMetadata.redirect_uris : [];
          if (!uris.length || !uris.every((u) => redirectAllowed(envRef, u))) {
            return { code: 'invalid_redirect_uri', description: 'Only Claude redirect URIs are allowed.', status: 400 };
          }
        },
        resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin], resource_name: 'iHonitba' },
        accessTokenTTL: 3600,
        refreshTokenTTL: 180 * 24 * 3600,
        refreshTokenIdleTTL: 60 * 24 * 3600,
      })
    );
  }
  return providers.get(origin);
}

let envRef = {};
export default {
  fetch(request, env, ctx) {
    envRef = env;
    const origin = (env.PUBLIC_URL || new URL(request.url).origin).replace(/\/+$/, '');
    return providerFor(origin).fetch(request, env, ctx);
  },
};
