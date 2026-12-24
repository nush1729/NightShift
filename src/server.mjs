import { createServer } from 'node:http';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readRuns, readWatches, readSupervisor, renderConsole } from './console.mjs';

// Read-only, loopback-only console. Never serve arbitrary paths or raw logs.
export function createConsoleServer(directory) {
  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    const fail = (code, message) => { response.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); response.end(message); };
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host ?? '')) return fail(403, 'Loopback host required');
    if (request.method !== 'GET') return fail(405, 'GET required');
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (path === '/') {
        const [runs, watches, supervisor] = await Promise.all([readRuns(directory), readWatches(directory), readSupervisor(directory)]);
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return response.end(renderConsole(runs, { live: true, watches, supervisor }));
      }
      const match = /^\/([a-zA-Z0-9][a-zA-Z0-9._-]*)\/morning-report\.html$/.exec(path);
      if (!match) return fail(404, 'Report not found');
      // Resolve only names returned by the filesystem, never a request path.
      const entries = await readdir(directory, { withFileTypes: true });
      const entry = entries.find(item => item.isDirectory() && item.name === match[1]);
      if (!entry) return fail(404, 'Report not found');
      const folder = join(directory, entry.name);
      const file = join(folder, 'morning-report.html');
      if (!(await lstat(folder)).isDirectory() || !(await lstat(file)).isFile()) return fail(404, 'Report not found');
      const html = await readFile(file, 'utf8');
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return response.end(html);
    } catch (error) {
      return fail(error.code === 'ENOENT' ? 404 : 500, 'Unable to read report');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.CONSOLE_PORT ?? 8766);
  const server = createConsoleServer(resolve('runs'));
  server.listen(port, '127.0.0.1', () => console.log(`Shift console: http://127.0.0.1:${port}/`));
}
