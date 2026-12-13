import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createPlantUmlServer } from './server.js';
import { closeRenderer } from './render.js';

const port = Number(process.env.PORT ?? 8787);
const publicUrl = process.env.PUBLIC_ORIGIN && new URL(process.env.PUBLIC_ORIGIN);
if (publicUrl && (publicUrl.protocol !== 'https:' || publicUrl.origin !== process.env.PUBLIC_ORIGIN)) {
  throw new Error('PUBLIC_ORIGIN 应为 HTTPS 来源，例如 https://uml.example.com');
}
const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/playground.js', 'playground.js'],
  ['/viz-global.js', 'viz-global.js'], ['/themes.js', 'themes.js'], ['/renderer.js', 'renderer.js'],
]);
const maxBytes = 160 * 1024;

async function serve(req, res) {
  const local = ['127.0.0.1', 'localhost'].map(host => host + ':' + http.address().port);
  const host = req.headers.host;
  const origin = req.headers.origin;
  const allowed = local.includes(host) || (publicUrl && host === publicUrl.host);
  if (!allowed || (origin && origin !== (local.includes(host) ? 'http://' : 'https://') + host)) {
    return res.writeHead(403).end();
  }
  const path = req.url.split('?')[0];
  if (req.method === 'GET' && files.has(path)) {
    const file = files.get(path);
    const body = await readFile(new URL('../../build/playground/' + file, import.meta.url));
    return res.writeHead(200, { 'Content-Type': (file.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8' }).end(body);
  }
  if (path !== '/mcp') return res.writeHead(404).end();
  if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end();
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return res.writeHead(415).end();
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxBytes) return res.writeHead(413).end();
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return res.writeHead(400).end();
  }
  const server = createPlantUmlServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.once('close', () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}

export const http = createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  serve(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});
export function start() {
  http.listen(port, '127.0.0.1', () => {
    console.log(`PlantUML Auto http://127.0.0.1:${http.address().port}/mcp`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      http.close();
      void closeRenderer();
    });
  }
}
