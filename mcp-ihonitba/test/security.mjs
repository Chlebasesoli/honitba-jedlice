// Bezpečnostní kontroly konektoru proti lokálnímu wrangler dev + test/fake-api.mjs.
import crypto from 'node:crypto';
const base = process.argv[2] || 'http://127.0.0.1:8787';
const fake = 'http://127.0.0.1:8899';
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!ok) failed++; };
const b64 = (b) => Buffer.from(b).toString('base64url');
const register = (redirect) => fetch(`${base}/register`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect], token_endpoint_auth_method: 'none' }) });
async function openForm(clientId, redirect = CLAUDE) {
  const ch = b64(crypto.createHash('sha256').update('v'.repeat(50)).digest());
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: ch, code_challenge_method: 'S256', state: 's', resource: `${base}/mcp` });
  const r = await fetch(`${base}/authorize?${q}`, { redirect: 'manual' });
  const html = await r.text();
  return { r, html, handle: html.match(/name="handle" value="([^"]+)"/)?.[1], cookie: (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ') };
}
const submit = (f, email, password, ip = '1.1.1.1') => fetch(`${base}/authorize`, { method: 'POST', redirect: 'manual',
  headers: { cookie: f.cookie, 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip }, body: new URLSearchParams({ handle: f.handle, decision: 'approve', email, password }) });
const logins = async () => (await (await fetch(`${fake}/__log`)).json()).filter((l) => l.startsWith('POST /user/login')).length;

// 1. Registrace klienta s cizí návratovou adresou
check('registrace klienta s návratem na evil.example je odmítnuta', (await register('https://evil.example/cb')).status === 400);
check('registrace klienta s localhost je odmítnuta', (await register('http://127.0.0.1:9999/cb')).status === 400);
const good = await (await register(CLAUDE)).json();
check('registrace Clauda projde', !!good.client_id);

// 2. Přihlašovací stránka a hlavičky
const f = await openForm(good.client_id);
check('přihlašovací stránka se ukáže', f.r.status === 200 && !!f.handle);
const csp = f.r.headers.get('content-security-policy') || '';
check('stránka má CSP a zákaz vložení do rámu', csp.includes("frame-ancestors 'none'") && f.r.headers.get('x-frame-options') === 'DENY', csp);
check('cizí redirect_uri u registrovaného klienta neprojde', (await openForm(good.client_id, 'https://evil.example/cb')).r.status >= 400);

// 3. Nepovolený e-mail se do iHonitby vůbec nepošle
let before = await logins();
const r3 = await submit(f, 'eva@example.com', 'dobre', '2.2.2.2');
const t3 = await r3.text();
check('nepovolený e-mail neprojde', r3.status === 403 && !r3.headers.get('location'));
check('nepovolený e-mail se neposílá do iHonitby', (await logins()) === before);
check('stejná hláška jako u špatného hesla', t3.includes('nebo tento účet nemá ke konektoru přístup'));

// 4. Omezení zkoušení hesel
let last;
for (let i = 0; i < 6; i++) last = await submit(f, 'nikdo@example.com', `spatne${i}`, '3.3.3.3');
check('po 5 špatných heslech pro e-mail přijde blokace', last.status === 429, `status ${last.status}`);
before = await logins();
await submit(f, 'nikdo@example.com', 'dobre', '4.4.4.4');
check('zablokovaný e-mail už se neposílá do iHonitby ani z jiné IP', (await logins()) === before);

// 5. MCP bez tokenu a s podvrženým tokenem
const mcp = (auth) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
check('MCP bez tokenu vrací 401', (await mcp()).status === 401);
check('MCP s vymyšleným tokenem vrací 401', (await mcp('Bearer abc:def:ghi')).status === 401);

// 6. Úspěšné přihlášení povoleného účtu
const ok = await submit(f, 'jan@example.com', 'dobre', '5.5.5.5');
const loc = ok.headers.get('location') || '';
check('povolený účet se přihlásí a vrátí se do Clauda', ok.status === 302 && loc.startsWith(CLAUDE), loc.slice(0, 60));
const reuse = await submit(f, 'jan@example.com', 'dobre', '5.5.5.5');
check('stejný formulář nejde použít podruhé', reuse.status >= 400 && !reuse.headers.get('location'));

console.log(failed ? `\n${failed} kontrol selhalo` : '\nVšechny kontroly prošly');
process.exit(failed ? 1 : 0);
