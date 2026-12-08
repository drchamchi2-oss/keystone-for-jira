import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

/**
 * Demo harness: serves the built Custom UI bundle and answers `invoke` calls with the
 * same handler layer the Forge function runs, over the seeded Payments dataset.
 *
 *   npm run build:ui && node scripts/build-demo.mjs && node demo/server.mjs
 *   open http://127.0.0.1:4100/?view=issue&issue=PAY-412
 */
const PORT = Number(process.env.PORT ?? 4100);
const ROOT = new URL('../static/keystone/build/', import.meta.url).pathname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

const { handle } = await import('../demo/bundle.mjs');

const BRIDGE = `<script>
  (function () {
    const params = new URLSearchParams(location.search);
    const view = params.get('view') === 'map' ? 'keystone-knowledge-map' : 'keystone-issue-panel';
    window.__KEYSTONE_DEMO__ = {
      context: {
        moduleKey: view,
        issueKey: params.get('issue') || 'PAY-412',
        projectKey: 'PAY',
      },
      invoke: async function (name, payload) {
        const res = await fetch('/api/invoke', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: name, payload: payload || {} }),
        });
        const body = await res.json();
        if (body.error) throw new Error(body.error);
        return body.result;
      },
    };
  })();
</script>`;

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/invoke') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      try {
        const result = await handle(body.name, body.payload ?? {});
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ result }));
      } catch (error) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
      }
      return;
    }

    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const filePath = join(ROOT, normalize(pathname).replace(/^(\.\.[/\\])+/, ''));

    if (pathname === '/index.html') {
      const html = await readFile(filePath, 'utf8');
      const withBridge = html.replace('<head>', `<head>${BRIDGE}`);
      res.writeHead(200, { 'content-type': MIME['.html'] });
      res.end(withBridge);
      return;
    }

    const data = await readFile(filePath);
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' });
    res.end(data);
  } catch (error) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end(`Not found: ${error instanceof Error ? error.message : ''}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Keystone demo on http://127.0.0.1:${PORT}/?view=issue&issue=PAY-412`);
  console.log(`Knowledge map on http://127.0.0.1:${PORT}/?view=map`);
});
