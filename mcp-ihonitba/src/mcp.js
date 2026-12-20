// Minimální bezstavový MCP server (Streamable HTTP, odpovědi jako JSON).
// Umí initialize, ping, tools/list a tools/call – víc konektor nepotřebuje.
import { tools, toolsByName } from './tools.js';
import { IhonitbaClient, IhonitbaError } from './ihonitba.js';

const SERVER_INFO = { name: 'ihonitba', title: 'iHonitba', version: '1.0.0' };
const KNOWN_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'];
const LATEST = '2025-11-25';

const INSTRUCTIONS = [
  'Konektor ovládá mysliveckou aplikaci iHonitba (app.ihonitba.cz) za přihlášeného uživatele.',
  'Mluv česky a používej mysliveckou terminologii. Data patří honitbě a jejím členům, nesdílej je mimo konverzaci.',
  'Čtení je bezpečné. Před každým zápisem, změnou nebo smazáním uživateli stručně shrň, co uděláš, a počkej na potvrzení.',
  'Datum a čas posílej v místním čase ve tvaru "RRRR-MM-DD HH:mm"; dnes je podle uživatele, ne podle serveru.',
].join(' ');

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

function json(body, status = 200, extra = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });
}

async function handleMessage(msg, ctx) {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;
  if (!method || msg.jsonrpc !== '2.0') return isNotification ? null : rpcError(id ?? null, -32600, 'Invalid Request');
  if (isNotification) return null; // notifications/initialized apod.

  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion;
      return rpcResult(id, {
        protocolVersion: KNOWN_VERSIONS.includes(requested) ? requested : LATEST,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, {
        tools: tools.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })),
      });
    case 'tools/call': {
      const tool = toolsByName[params?.name];
      if (!tool) return rpcError(id, -32602, `Neznámý nástroj: ${params?.name}`);
      try {
        const out = await tool.run(ctx, params.arguments || {});
        return rpcResult(id, {
          content: [{ type: 'text', text: JSON.stringify(out, null, 1) }],
          isError: false,
        });
      } catch (e) {
        const detail = e instanceof IhonitbaError && e.body && typeof e.body === 'object' ? `\n${JSON.stringify(e.body).slice(0, 2000)}` : '';
        console.error('tool error', params?.name, e?.status, e?.message);
        return rpcResult(id, { content: [{ type: 'text', text: `${e?.message || String(e)}${detail}` }], isError: true });
      }
    }
    case 'resources/list':
      return rpcResult(id, { resources: [] });
    case 'prompts/list':
      return rpcResult(id, { prompts: [] });
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

/** Handler pro /mcp. ctx.props přidává OAuthProvider po ověření tokenu. */
export const McpApiHandler = {
  async fetch(request, env, ctx) {
    if (request.method === 'GET') return json({ error: 'SSE stream není podporován, použij POST.' }, 405, { Allow: 'POST' });
    if (request.method === 'DELETE') return new Response(null, { status: 204 });
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });

    let payload;
    try {
      payload = await request.json();
    } catch {
      return json(rpcError(null, -32700, 'Parse error'), 400);
    }

    const props = ctx.props || {};
    const apiBase = env.IHONITBA_API || 'https://api.ihonitba.cz';
    const toolCtx = {
      apiBase,
      userId: props.userId,
      email: props.email,
      defaultChase: env.DEFAULT_HONITBA || undefined,
      client: new IhonitbaClient({
        apiBase,
        kv: env.OAUTH_KV,
        kvKey: props.tokenSlot,
        encKey: props.tokenKey,
        initial: { token: props.token, refresh: props.refresh },
      }),
    };

    if (!props.userId) return json(rpcError(null, -32001, 'Unauthorized'), 401);
    if (Array.isArray(payload) && payload.length > 20) return json(rpcError(null, -32600, 'Too many requests in batch'), 400);
    if (Array.isArray(payload)) {
      const out = (await Promise.all(payload.map((m) => handleMessage(m, toolCtx)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const out = await handleMessage(payload, toolCtx);
    return out ? json(out) : new Response(null, { status: 202 });
  },
};
