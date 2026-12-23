import { createServer, type IncomingMessage } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { openLedger, Reject } from './ledger.ts';

const html = readFileSync(new URL('index.html', import.meta.url));

async function bodyOf(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new Reject(415, 'Expected JSON');
  let payload = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    payload += chunk;
    if (payload.length > 2048) throw new Reject(413, 'Payload too large');
  }
  try {
    const body = JSON.parse(payload);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* fall through */ }
  throw new Reject(400, 'Expected a JSON object');
}

export async function start(path: string, port = 0) {
  const ledger = openLedger(path);
  const server = createServer(async (req, res) => {
    const route = req.url?.split('?')[0] ?? '';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    try {
      if (req.method === 'GET' && route === '/') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(html);
      }
      if (req.method === 'GET' && route.startsWith('/orders/'))
        return res.end(JSON.stringify(ledger.get(route.slice('/orders/'.length))));
      if (req.method === 'POST' && route === '/orders')
        return res.end(JSON.stringify(ledger.submit(await bodyOf(req))));
      if (req.method === 'POST' && route === '/events')
        return res.end(JSON.stringify(ledger.notify(await bodyOf(req))));
      throw new Reject(404, 'Unknown endpoint');
    } catch (error) {
      res.statusCode = error instanceof Reject ? error.statusCode : 500;
      res.end(JSON.stringify({ error: error instanceof Reject ? error.message : 'Service error' }));
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing TCP port');
  return {
    url: 'http://127.0.0.1:' + address.port,
    async stop() {
      await new Promise<void>(resolve => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      ledger.close();
    }
  };
}

if (import.meta.main) {
  const app = await start('checkout.sqlite', 4173);
  console.log('Open the local checkout at ' + app.url);
}
