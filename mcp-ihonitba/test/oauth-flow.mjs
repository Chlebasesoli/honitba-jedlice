// Projde celé připojení jako Claude: registrace klienta, PKCE, přihlašovací stránka, token, MCP.
// Použití: node test/oauth-flow.mjs <base> <email> <heslo>
import crypto from 'node:crypto';
const [base = 'http://127.0.0.1:8787', email = 'nikdo@example.com', password = 'spatne'] = process.argv.slice(2);
const b64 = (b) => Buffer.from(b).toString('base64url');
const redirect = 'https://claude.ai/api/mcp/auth_callback';

const reg = await (await fetch(`${base}/register`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) })).json();
console.log('registrace:', reg.client_id ? 'OK' : reg);
const verifier = b64(crypto.randomBytes(32));
const challenge = b64(crypto.createHash('sha256').update(verifier).digest());
const q = new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', scope: 'ihonitba', resource: `${base}/mcp` });
const g = await fetch(`${base}/authorize?${q}`, { redirect: 'manual' });
const html = await g.text();
const cookie = (g.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
const handle = html.match(/name="handle" value="([^"]+)"/)?.[1];
console.log('stránka:', g.status, handle ? 'formulář OK' : html.slice(0, 300));
const post = (fields) => fetch(`${base}/authorize`, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ handle, ...fields }) });
const r = await post({ decision: 'approve', email, password });
const loc = r.headers.get('location');
if (!loc) { const t = await r.text(); console.log('přihlášení:', r.status, (t.match(/class="err">([^<]+)/) || [])[1] || t.slice(0, 200)); process.exit(0); }
const code = new URL(loc).searchParams.get('code');
console.log('přesměrování:', new URL(loc).origin, code ? 'kód OK' : loc);
const tok = await (await fetch(`${base}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: reg.client_id, code_verifier: verifier, resource: `${base}/mcp` }) })).json();
console.log('token:', tok.access_token ? 'OK' : tok);
const rpc = async (method, params, id = 1) => (await fetch(`${base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) })).json();
const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
console.log('initialize:', init.result?.serverInfo, init.result?.protocolVersion);
const list = await rpc('tools/list', {});
console.log('nástroje:', list.result.tools.map((t) => t.name).join(', '));
for (const [name, args] of JSON.parse(process.env.CALLS || '[["moje_honitby",{}]]')) {
  const res = await rpc('tools/call', { name, arguments: args });
  console.log(`\n--- ${name} ${JSON.stringify(args)} ${res.result?.isError ? '(CHYBA)' : ''}\n${(res.result?.content?.[0]?.text || JSON.stringify(res)).slice(0, Number(process.env.MAXOUT || 1500))}`);
}
