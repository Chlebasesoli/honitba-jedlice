// Testovací náhrada API iHonitby. PROXY=1 přeposílá na skutečné api.ihonitba.cz (přes HTTPS_PROXY),
// jinak odpovídá vymyšlenými daty, aby šly vyzkoušet všechny nástroje bez skutečného účtu.
import http from 'node:http';
import { ProxyAgent, fetch as ufetch } from 'undici';
const PORT = Number(process.env.PORT || 8899);
const real = process.env.PROXY === '1';
const agent = process.env.HTTPS_PROXY ? new ProxyAgent(process.env.HTTPS_PROXY) : undefined;
const log = [];
const jwt = (exp) => `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`;
const CH = '64b000000000000000000001', ME = '64b0000000000000000000aa', MEM = '64b0000000000000000000m1'.replace('m', 'a');
const db = {
  [`/chases/${CH}/members`]: { data: [{ _id: MEM, user: { _id: ME, email: 'jan@example.com' }, name: 'Jan Novák' }, { _id: '64b0000000000000000000b2', user: 'x', name: 'Petr Dvořák' }], pagination: { total: 2 } },
  [`/chases/${CH}/catches`]: { data: [{ _id: 'c1', date: '2026-11-02T06:10:00Z', animal: { animal: 'f7m3vp', gender: 'male' }, member: { name: 'Jan Novák' } }], pagination: { total: 1 } },
  [`/chases/${CH}/map/markers`]: [{ _id: 'm1', name: 'Kazatelna U Buku', type: 'x', reservable: true, position: { lat: 48.7, lng: 14.7 } }],
  [`/chases/${CH}/hunting-sections`]: { data: [] },
  [`/chases/${CH}/brigades/activity`]: [{ _id: 'a1', name: 'Oprava zařízení' }],
};
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url, 'http://x');
  log.push(`${req.method} ${url.pathname}${url.search}`);
  if (real || url.pathname === '/enums') {
    const r = await ufetch(`https://api.ihonitba.cz${req.url}`, { method: req.method, headers: { ...req.headers, host: 'api.ihonitba.cz' }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, dispatcher: agent });
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (url.pathname === '/__log') return send(200, log);
  if (url.pathname === '/user/login') {
    const b = JSON.parse(body); if (b.password !== 'dobre') return send(400, { statusCode: 400, message: 'Email nebo heslo je neplatné' });
    return send(200, { token: jwt(Math.floor(Date.now() / 1000) - 10), refresh: 'R1', user: { _id: ME, email: b.email, name: 'Jan Novák' } });
  }
  if (url.pathname === '/user/refresh') return send(200, { token: jwt(Math.floor(Date.now() / 1000) + 3600), refresh: 'R2' });
  if (!String(req.headers.authorization || '').startsWith('Bearer h.')) return send(401, { message: 'Unauthorized', statusCode: 401 });
  if (url.pathname === '/user') return send(200, { _id: ME, email: 'jan@example.com', name: 'Jan Novák' });
  if (url.pathname === '/chases') return send(200, { data: [{ _id: CH, name: 'Jedlice' }] });
  if (req.method === 'POST' && url.pathname.endsWith('/availability')) return send(200, true);
  if (req.method !== 'GET') return send(201, { _id: 'new1', received: req.headers['content-type']?.startsWith('multipart') ? body.toString('latin1').match(/name="[^"]+"/g) : JSON.parse(body.length ? body : 'null') });
  return send(db[url.pathname] ? 200 : 404, db[url.pathname] || { message: 'Not found' });
}).listen(PORT, '127.0.0.1', () => console.log(`fake api on ${PORT} (${real ? 'proxy' : 'mock'})`));
